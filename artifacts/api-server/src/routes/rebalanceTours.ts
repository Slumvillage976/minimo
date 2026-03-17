import { Router } from "express";
import { anthropic } from "@workspace/integrations-anthropic-ai";

const router = Router();

// ── Types ─────────────────────────────────────────────────────────────────────
interface Stop {
  name: string;
  postalCode: string;
  lat: number;
  lng: number;
  order: number;
}

interface Depot { name: string; lat: number; lng: number; }

interface TourInput {
  id: number;
  name: string;
  stops: Stop[];
  depot?: Depot | null;
}

// ── Geometry helpers ──────────────────────────────────────────────────────────
function haversine(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const R = 6371;
  const dLat = ((bLat - aLat) * Math.PI) / 180;
  const dLng = ((bLng - aLng) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((aLat * Math.PI) / 180) *
      Math.cos((bLat * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.asin(Math.sqrt(a));
}

function totalDistance(stops: Stop[]): number {
  let d = 0;
  for (let i = 1; i < stops.length; i++) {
    d += haversine(stops[i - 1].lat, stops[i - 1].lng, stops[i].lat, stops[i].lng);
  }
  return Math.round(d * 10) / 10;
}

function centroid(stops: Stop[]): { lat: number; lng: number } | null {
  if (stops.length === 0) return null;
  return {
    lat: stops.reduce((s, x) => s + x.lat, 0) / stops.length,
    lng: stops.reduce((s, x) => s + x.lng, 0) / stops.length,
  };
}

// ── Nearest-neighbor TSP ──────────────────────────────────────────────────────
function nearestNeighbor(stops: Stop[]): Stop[] {
  if (stops.length <= 1) return stops;
  const remaining = stops.slice(1);
  const result = [stops[0]];
  let current = stops[0];
  while (remaining.length > 0) {
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < remaining.length; i++) {
      const d = haversine(current.lat, current.lng, remaining[i].lat, remaining[i].lng);
      if (d < bestDist) { bestDist = d; bestIdx = i; }
    }
    current = remaining.splice(bestIdx, 1)[0];
    result.push(current);
  }
  return result;
}

// ── 2-opt improvement ─────────────────────────────────────────────────────────
function twoOpt(stops: Stop[]): Stop[] {
  if (stops.length < 4) return stops;
  let best = [...stops];
  let improved = true;
  while (improved) {
    improved = false;
    for (let i = 1; i < best.length - 1; i++) {
      for (let j = i + 1; j < best.length; j++) {
        const before =
          haversine(best[i - 1].lat, best[i - 1].lng, best[i].lat, best[i].lng) +
          haversine(best[j].lat, best[j].lng, (best[j + 1] ?? best[0]).lat, (best[j + 1] ?? best[0]).lng);
        const after =
          haversine(best[i - 1].lat, best[i - 1].lng, best[j].lat, best[j].lng) +
          haversine(best[i].lat, best[i].lng, (best[j + 1] ?? best[0]).lat, (best[j + 1] ?? best[0]).lng);
        if (after < before - 0.01) {
          const reversed = best.slice(i, j + 1).reverse();
          best = [...best.slice(0, i), ...reversed, ...best.slice(j + 1)];
          improved = true;
        }
      }
    }
  }
  return best;
}

// ── POST /api/tours/optimize ──────────────────────────────────────────────────
router.post("/tours/optimize", async (req, res) => {
  const { stops, name } = req.body as { stops: Stop[]; name: string };
  if (!Array.isArray(stops) || stops.length < 2) {
    res.status(400).json({ error: "invalid_params", message: "Au moins 2 arrêts requis." });
    return;
  }

  const origDist = totalDistance(stops);
  const nnRoute = nearestNeighbor(stops);
  const departure = nnRoute[0];
  const optimisable = twoOpt(nnRoute);
  const depIdx = optimisable.findIndex(s => s.name === departure.name);
  const finalRoute = depIdx > 0
    ? [...optimisable.slice(depIdx), ...optimisable.slice(0, depIdx)]
    : optimisable;

  const newDist = totalDistance(finalRoute);
  const improvement = Math.round((origDist - newDist) * 10) / 10;
  const ordered = finalRoute.map((s, i) => ({ ...s, order: i + 1 }));

  let raisonnement = "";
  try {
    const stopList = ordered.map((s, i) => `${i + 1}. ${s.name}`).join(", ");
    const msg = await anthropic.messages.create({
      model: "claude-haiku-4-5",
      max_tokens: 256,
      messages: [{
        role: "user",
        content: `Tu es un expert en logistique de tournées françaises.
La tournée "${name}" a été optimisée par algorithme nearest-neighbor + 2-opt.
Résultat : ${ordered.length} arrêts, ${newDist} km (${improvement > 0 ? `-${improvement} km gagné` : 'déjà optimal'}).
Nouvel ordre : ${stopList}.
Donne UNE phrase courte (max 20 mots) expliquant l'optimisation géographique obtenue. Commence directement sans "La tournée" ni "L'optimisation". Réponse en français uniquement.`,
      }],
    });
    const tb = msg.content.find(b => b.type === "text");
    if (tb?.type === "text") raisonnement = tb.text.trim().replace(/^["']|["']$/g, '');
  } catch { /* ignore */ }

  res.json({ stops: ordered, totalDistance: newDist, origDistance: origDist, improvement, raisonnement });
});

// ═══════════════════════════════════════════════════════════════════════════════
// MULTI-TOUR REBALANCING (up to 10 tournées)
// ═══════════════════════════════════════════════════════════════════════════════

const CORRIDOR_LOCK_THRESHOLD = 1.5;
const MAX_TOURS = 10;

export interface MultiCorridorTag {
  name: string;
  distributable: boolean;
  loyaltyRatio: number;    // dist_to_nearest_other / dist_to_own (>1 = anchored in own tour)
  isHub: boolean;
  ownTourIdx: number;
  nearestOtherIdx: number; // index of the closest OTHER tour centroid
}

// Compute corridor tags for N tours
function computeMultiCorridorTags(tours: Stop[][]): Map<string, MultiCorridorTag> {
  const tags = new Map<string, MultiCorridorTag>();
  const norm = (s: string) => s.toLowerCase().trim();

  const centroids = tours.map(centroid);

  // Hub of each tour = stop closest to its own centroid
  const hubs = tours.map((tour, ti) => {
    const c = centroids[ti];
    if (!c || tour.length === 0) return null;
    return tour.reduce((best, s) => {
      const d = haversine(s.lat, s.lng, c.lat, c.lng);
      return d < best.dist ? { stop: s, dist: d } : best;
    }, { stop: tour[0], dist: Infinity }).stop;
  });

  for (let ti = 0; ti < tours.length; ti++) {
    const ownCent = centroids[ti];
    const hub = hubs[ti];
    if (!ownCent) continue;

    for (const s of tours[ti]) {
      const distOwn = haversine(s.lat, s.lng, ownCent.lat, ownCent.lng);

      // Find nearest OTHER tour centroid
      let nearestOtherDist = Infinity;
      let nearestOtherIdx = -1;
      for (let oi = 0; oi < tours.length; oi++) {
        if (oi === ti) continue;
        const oc = centroids[oi];
        if (!oc) continue;
        const d = haversine(s.lat, s.lng, oc.lat, oc.lng);
        if (d < nearestOtherDist) { nearestOtherDist = d; nearestOtherIdx = oi; }
      }

      const loyaltyRatio = distOwn < 0.01 ? 999 : nearestOtherDist / distOwn;
      const isHub = !!hub && norm(s.name) === norm(hub.name);
      const distributable = !isHub && loyaltyRatio <= CORRIDOR_LOCK_THRESHOLD;

      tags.set(norm(s.name), {
        name: s.name,
        distributable,
        loyaltyRatio: Math.round(loyaltyRatio * 100) / 100,
        isHub,
        ownTourIdx: ti,
        nearestOtherIdx,
      });
    }
  }

  return tags;
}

// ── Proportional balance enforcement for N tours ──────────────────────────────
// Moves stops from over-full tours to under-full tours, one at a time,
// always choosing the distributable stop nearest to the receiving tour's centroid.
// Guarantees: after each move, no tour drops below hardMin.
function enforceMultiBalance(
  tourStops: Stop[][],
  tags: Map<string, MultiCorridorTag>,
  hardMin: number,
  tolerance: number
): Stop[][] {
  const norm = (s: string) => s.toLowerCase().trim();
  const n = tourStops.length;
  const total = tourStops.reduce((s, t) => s + t.length, 0);
  const target = total / n;

  let maxIter = n * total; // generous upper bound
  while (maxIter-- > 0) {
    const sizes = tourStops.map(t => t.length);
    const maxSize = Math.max(...sizes);
    const minSize = Math.min(...sizes);

    // Stop if within tolerance on all sides
    if (maxSize - minSize <= tolerance) break;

    const fromIdx = sizes.findIndex(s => s === maxSize);
    const toIdx = sizes.findIndex(s => s === minSize);
    if (fromIdx === toIdx) break;

    // Receiving centroid
    const recv = centroid(tourStops[toIdx]);
    if (!recv) break;

    // Candidates from the over-full tour (skip index 0 = departure)
    const candidates = tourStops[fromIdx]
      .map((s, i) => ({ s, i, tag: tags.get(norm(s.name)) }))
      .filter(({ i, s: stop }) => i > 0 && stop.name.length > 0);

    // Prefer distributable; fall back to all if none available
    // Never move a hub
    const distributable = candidates.filter(c => c.tag?.distributable);
    const nonHub = candidates.filter(c => !c.tag?.isHub);
    const pool = distributable.length > 0 ? distributable : nonHub.length > 0 ? nonHub : candidates;

    if (pool.length === 0) break;

    // Pick stop that is geographically closest to the receiving centroid
    let bestIdx = pool[0].i;
    let bestDist = Infinity;
    for (const { i, s } of pool) {
      const d = haversine(s.lat, s.lng, recv.lat, recv.lng);
      if (d < bestDist) { bestDist = d; bestIdx = i; }
    }

    // Safety: the donor must not drop below hardMin
    if (tourStops[fromIdx].length - 1 < hardMin) break;

    const [moved] = tourStops[fromIdx].splice(bestIdx, 1);
    tourStops[toIdx].push(moved);
  }

  return tourStops;
}

// Reorder each tour: keep original departure first, then nearest-neighbor
function reorderTour(stops: Stop[], originalFirstStop: Stop | undefined): Stop[] {
  if (stops.length === 0) return [];
  const norm = (s: string) => s.toLowerCase().trim();
  const departure = originalFirstStop
    ? (stops.find(s => norm(s.name) === norm(originalFirstStop.name)) ?? stops[0])
    : stops[0];
  const rest = stops.filter(s => norm(s.name) !== norm(departure.name));
  return nearestNeighbor([departure, ...rest]).map((s, i) => ({ ...s, order: i + 1 }));
}

// ── POST /api/tours/rebalance-multi ──────────────────────────────────────────
router.post("/tours/rebalance-multi", async (req, res) => {
  const { tours } = req.body as { tours: TourInput[] };

  if (!Array.isArray(tours) || tours.length < 2 || tours.length > MAX_TOURS) {
    res.status(400).json({
      error: "invalid_params",
      message: `Entre 2 et ${MAX_TOURS} tournées requises.`,
    });
    return;
  }

  for (const t of tours) {
    if (!Array.isArray(t.stops) || t.stops.length === 0) {
      res.status(400).json({ error: "invalid_params", message: `Tournée "${t.name}" sans arrêts.` });
      return;
    }
  }

  const n = tours.length;
  const total = tours.reduce((s, t) => s + t.stops.length, 0);
  const target = total / n;
  const tolerance = Math.max(2, Math.ceil(total * 0.15));
  const minPerTour = Math.max(1, Math.floor(target - tolerance));
  const maxPerTour = Math.ceil(target + tolerance);
  const hardMin = Math.max(1, Math.floor(target * 0.4)); // absolute floor = 40% of target

  const norm = (s: string) => s.toLowerCase().trim();

  // ── Step 1: Compute multi-corridor tags ────────────────────────────────────
  const corridorTags = computeMultiCorridorTags(tours.map(t => t.stops));

  // Build a flat list of all stops with their tour origin
  const allStops = tours.flatMap((t, ti) =>
    t.stops.map((s, si) => ({ ...s, _tourIdx: ti, _posInTour: si }))
  );

  // ── Step 2: Build Claude prompt ────────────────────────────────────────────
  const toursSection = tours.map((t, ti) => {
    const stopLines = t.stops.map((s, si) => {
      const tag = corridorTags.get(norm(s.name));
      const status = tag
        ? tag.isHub
          ? `🔒HUB`
          : tag.distributable
            ? `✅DISTRIBUABLE(ratio=${tag.loyaltyRatio.toFixed(2)})`
            : `🔒VERROUILLÉ(ratio=${tag.loyaltyRatio.toFixed(2)})`
        : `✅DISTRIBUABLE`;
      return `  ${si + 1}. ${s.name} (${s.postalCode}) [${status}]`;
    }).join("\n");

    return `TOURNÉE ${ti + 1} — "${t.name}" (id=${t.id}, actuellement ${t.stops.length} arrêts${t.depot ? `, dépôt: ${t.depot.name}` : ''}):
${stopLines}`;
  }).join("\n\n");

  let aiTours: Array<{ id: number; stops: string[] }> | null = null;
  let aiReasoning = "";

  try {
    const msg = await anthropic.messages.create({
      model: "claude-haiku-4-5",
      max_tokens: 8096,
      messages: [
        {
          role: "user",
          content: `Tu es un expert en logistique de livraison française (GLS / La Poste). Tu dois redistribuer des villages entre ${n} tournées selon une règle de SUBSTITUTION PROPORTIONNELLE STRICTE.

═══ RÈGLE DE PROPORTIONNALITÉ (absolue, non négociable) ═══

Total villages : ${total}
Cible par tournée : ${target.toFixed(1)} villages
Plage autorisée : ${minPerTour}–${maxPerTour} villages par tournée
Plancher absolu : ${hardMin} villages minimum (aucune tournée ne peut tomber sous ce seuil)

SUBSTITUTION PROPORTIONNELLE : si une tournée perd X villages, elle doit en recevoir au moins autant en échange.
Aucune tournée ne peut être vidée progressivement au profit des autres.

═══ LOI D'APPARTENANCE CORRIDOR ═══

🔒 VERROUILLÉ — village profondément ancré dans son corridor. NE PAS déplacer sauf nécessité absolue.
🔒 HUB — centre structurant de la tournée. JAMAIS déplacer.
✅ DISTRIBUABLE — village en zone frontière. Peut migrer si les règles le justifient.

Ratio d'appartenance = dist_corridor_voisin / dist_corridor_propre.
Plus le ratio est élevé, plus le village est ancré dans sa tournée.

═══ TOURNÉES ET ARRÊTS ═══

${toursSection}

═══ RÈGLES DE REDISTRIBUTION (par ordre de priorité) ═══

0. PROPORTIONNALITÉ — chaque tournée reste entre ${minPerTour} et ${maxPerTour} arrêts.
1. CORRIDORS — ne déplacer que les arrêts ✅DISTRIBUABLE sauf si l'équilibre l'exige absolument.
2. COHÉRENCE ROUTIÈRE — un village appartient au corridor qui suit naturellement le même axe.
3. PROXIMITÉ — un village va vers la tournée dont le centroïde géographique est le plus proche.
4. ANTI-ZIGZAG — éviter les retours arrière, les branches isolées, les cassures de séquence.
5. STABILITÉ — ne déplacer un village QUE si le gain géographique ou de corridor est réel (> 5 km).

═══ FORMAT DE RÉPONSE ═══

Renvoie UNIQUEMENT ce JSON valide (tous les villages doivent être présents, chacun dans une seule tournée) :
{
  "raisonnement": "2-3 phrases : corridors identifiés, échanges effectués, équilibre obtenu",
  "tours": [
    { "id": ${tours[0].id}, "stops": ["NomCommune1", "NomCommune2"] },
    { "id": ${tours[1].id}, "stops": ["NomCommune3"] }${n > 2 ? ',\n    ...' : ''}
  ]
}

Les noms doivent être EXACTEMENT ceux fournis ci-dessus. JSON uniquement :`,
        },
      ],
    });

    const tb = msg.content.find(b => b.type === "text");
    if (!tb || tb.type !== "text") throw new Error("No text");
    const match = tb.text.match(/\{[\s\S]*\}/);
    if (!match) throw new Error("No JSON");
    const parsed = JSON.parse(match[0]);
    if (Array.isArray(parsed.tours)) {
      aiTours = parsed.tours;
    }
    if (typeof parsed.raisonnement === "string") aiReasoning = parsed.raisonnement;
  } catch {
    res.status(500).json({ error: "ai_error", message: "Erreur lors de l'analyse IA multi-tournées." });
    return;
  }

  if (!aiTours) {
    res.status(500).json({ error: "ai_error", message: "Réponse IA invalide." });
    return;
  }

  // ── Step 3: Map AI names back to stop objects ──────────────────────────────
  const allByName = new Map<string, typeof allStops[0]>();
  for (const s of allStops) allByName.set(norm(s.name), s);

  // Build per-tour stop lists from AI response
  const tourById = new Map<number, TourInput>(tours.map(t => [t.id, t]));

  let newTourStops: Stop[][] = tours.map(() => [] as Stop[]);

  for (const aiTour of aiTours) {
    const tourIdx = tours.findIndex(t => t.id === aiTour.id);
    if (tourIdx < 0) continue;
    for (const name of aiTour.stops) {
      const found = allByName.get(norm(name));
      if (found) {
        newTourStops[tourIdx].push({
          name: found.name,
          postalCode: found.postalCode,
          lat: found.lat,
          lng: found.lng,
          order: 0,
        });
        allByName.delete(norm(name)); // mark as assigned
      }
    }
  }

  // ── Step 4: Recover stops the AI may have dropped ─────────────────────────
  // Corridor-locked stops return to their original tour
  // Distributable stops go to the nearest-centroid tour
  const tmpCentroids = newTourStops.map(centroid);

  for (const [, s] of allByName) {
    const stop: Stop = { name: s.name, postalCode: s.postalCode, lat: s.lat, lng: s.lng, order: 0 };
    const tag = corridorTags.get(norm(s.name));

    if (tag && !tag.distributable) {
      // Respect corridor lock: return to original tour
      newTourStops[s._tourIdx].push(stop);
    } else {
      // Find nearest centroid among current new tour centroids
      let nearestIdx = s._tourIdx;
      let nearestDist = Infinity;
      for (let ti = 0; ti < newTourStops.length; ti++) {
        const c = tmpCentroids[ti];
        if (!c) continue;
        const d = haversine(s.lat, s.lng, c.lat, c.lng);
        if (d < nearestDist) { nearestDist = d; nearestIdx = ti; }
      }
      newTourStops[nearestIdx].push(stop);
    }
  }

  // ── Step 5: Enforce proportional balance ──────────────────────────────────
  // Ensure no tour is over-full or under-full beyond the tolerance
  newTourStops = enforceMultiBalance(newTourStops, corridorTags, hardMin, tolerance);

  // Hard floor: if any tour is below hardMin, pull from the largest
  for (let ti = 0; ti < newTourStops.length; ti++) {
    while (newTourStops[ti].length < hardMin) {
      const largestIdx = newTourStops.reduce((best, t, i) =>
        t.length > newTourStops[best].length && i !== ti ? i : best, 0);
      if (newTourStops[largestIdx].length <= 1) break;
      newTourStops[ti].push(newTourStops[largestIdx].splice(1, 1)[0]);
    }
  }

  // ── Step 6: Reorder each tour (keep original departure, then nearest-neighbor) ──
  const orderedTours = newTourStops.map((stops, ti) => {
    const origFirst = tours[ti].stops[0];
    return reorderTour(stops, origFirst);
  });

  // ── Step 7: Build response ─────────────────────────────────────────────────
  res.json({
    raisonnement: aiReasoning,
    tours: tours.map((t, ti) => ({
      id: t.id,
      stops: orderedTours[ti],
      totalDistance: totalDistance(orderedTours[ti]),
    })),
  });
});

// ── Legacy 2-tour endpoint (kept for backward compatibility) ──────────────────
export interface CorridorTag {
  name: string;
  distributable: boolean;
  loyaltyRatio: number;
  isHub: boolean;
}

function computeCorridorTags(stopsA: Stop[], stopsB: Stop[]): Map<string, CorridorTag> {
  const tags = new Map<string, CorridorTag>();
  const normName = (s: string) => s.toLowerCase().trim();
  const centA = centroid(stopsA);
  const centB = centroid(stopsB);
  if (!centA || !centB) return tags;

  const hubA = stopsA.reduce((best, s) => {
    const d = haversine(s.lat, s.lng, centA.lat, centA.lng);
    return d < best.dist ? { stop: s, dist: d } : best;
  }, { stop: stopsA[0], dist: Infinity }).stop;

  const hubB = stopsB.reduce((best, s) => {
    const d = haversine(s.lat, s.lng, centB.lat, centB.lng);
    return d < best.dist ? { stop: s, dist: d } : best;
  }, { stop: stopsB[0], dist: Infinity }).stop;

  const tagStop = (s: Stop, ownCent: { lat: number; lng: number }, otherCent: { lat: number; lng: number }, hub: Stop) => {
    const distOwn = haversine(s.lat, s.lng, ownCent.lat, ownCent.lng);
    const distOther = haversine(s.lat, s.lng, otherCent.lat, otherCent.lng);
    const loyaltyRatio = distOwn < 0.01 ? 999 : distOther / distOwn;
    const isHub = normName(s.name) === normName(hub.name);
    const distributable = !isHub && loyaltyRatio <= CORRIDOR_LOCK_THRESHOLD;
    tags.set(normName(s.name), { name: s.name, distributable, loyaltyRatio, isHub });
  };

  for (const s of stopsA) tagStop(s, centA, centB, hubA);
  for (const s of stopsB) tagStop(s, centB, centA, hubB);
  return tags;
}

function enforceBalance(
  larger: Stop[], smaller: Stop[], maxDiffRatio: number, corridorTags: Map<string, CorridorTag>
): { larger: Stop[]; smaller: Stop[] } {
  const total = larger.length + smaller.length;
  const maxDiff = Math.ceil(total * maxDiffRatio);
  let diff = larger.length - smaller.length;
  const normName = (s: string) => s.toLowerCase().trim();

  while (diff > maxDiff && larger.length > 1) {
    const cent = centroid(smaller);
    if (!cent) break;
    const candidateIndices = larger
      .map((s, i) => ({ i, s, distributable: corridorTags.get(normName(s.name))?.distributable ?? true }))
      .filter(({ i }) => i > 0);
    const pool = candidateIndices.filter(c => c.distributable).length > 0
      ? candidateIndices.filter(c => c.distributable)
      : candidateIndices;
    let bestIdx = pool[0].i;
    let bestDist = Infinity;
    for (const { i, s } of pool) {
      const d = haversine(s.lat, s.lng, cent.lat, cent.lng);
      if (d < bestDist) { bestDist = d; bestIdx = i; }
    }
    const [moved] = larger.splice(bestIdx, 1);
    smaller.push(moved);
    diff = larger.length - smaller.length;
  }
  return { larger, smaller };
}

router.post("/tours/rebalance", async (req, res) => {
  const { stopsA, stopsB, nameA, nameB, depotA, depotB } = req.body as {
    stopsA: Stop[]; stopsB: Stop[]; nameA: string; nameB: string;
    depotA?: Depot | null; depotB?: Depot | null;
  };

  if (!Array.isArray(stopsA) || !Array.isArray(stopsB)) {
    res.status(400).json({ error: "invalid_params", message: "stopsA et stopsB sont requis." });
    return;
  }

  const total = stopsA.length + stopsB.length;
  const targetEach = Math.round(total / 2);
  const tolerance = Math.max(3, Math.round(total * 0.15));
  const minA = Math.max(1, targetEach - tolerance);
  const maxA = Math.min(total - 1, targetEach + tolerance);
  const minB = total - maxA;
  const maxB = total - minA;
  const normalize = (s: string) => s.toLowerCase().trim();

  const corridorTags = computeCorridorTags(stopsA, stopsB);
  const allStops = [
    ...stopsA.map((s, i) => ({ ...s, _origin: "A" as const, _idx: i })),
    ...stopsB.map((s, i) => ({ ...s, _origin: "B" as const, _idx: i })),
  ];

  const stopList = allStops.map((s, i) => {
    const tag = corridorTags.get(normalize(s.name));
    const status = tag
      ? (tag.isHub ? `🔒HUB`
          : tag.distributable
            ? `✅DISTRIBUABLE(ratio=${tag.loyaltyRatio.toFixed(2)})`
            : `🔒VERROUILLÉ(ratio=${tag.loyaltyRatio.toFixed(2)})`)
      : `✅DISTRIBUABLE`;
    return `${i + 1}. [${s._origin}] ${s.name} (${s.postalCode}) — ${status}`;
  }).join("\n");

  let aiAssignment: { tourA: string[]; tourB: string[] } | null = null;
  let aiReasoning = "";

  try {
    const msg = await anthropic.messages.create({
      model: "claude-haiku-4-5",
      max_tokens: 4096,
      messages: [{
        role: "user",
        content: `Tu es un expert en logistique de livraison française (GLS / La Poste). Tu dois redistribuer des villages entre deux tournées selon les règles de Minimo.

TOURNÉES :
- "${nameA}" (A) : actuellement ${stopsA.length} arrêts${depotA ? ` — Dépôt : ${depotA.name}` : ''}
- "${nameB}" (B) : actuellement ${stopsB.length} arrêts${depotB ? ` — Dépôt : ${depotB.name}` : ''}
- Total : ${total} arrêts

ARRÊTS :
${stopList}

CONTRAINTES :
- Tournée A : entre ${minA} et ${maxA} arrêts
- Tournée B : entre ${minB} et ${maxB} arrêts
- Ne déplacer que les ✅DISTRIBUABLE sauf nécessité absolue
- Ne jamais déplacer les 🔒HUB

Renvoie UNIQUEMENT ce JSON :
{
  "raisonnement": "2-3 phrases",
  "tourA": ["NomCommune1", ...],
  "tourB": ["NomCommune2", ...]
}`,
      }],
    });

    const tb = msg.content.find(b => b.type === "text");
    if (!tb || tb.type !== "text") throw new Error("No text");
    const match = tb.text.match(/\{[\s\S]*\}/);
    if (!match) throw new Error("No JSON");
    const parsed = JSON.parse(match[0]);
    if (Array.isArray(parsed.tourA) && Array.isArray(parsed.tourB)) {
      aiAssignment = { tourA: parsed.tourA, tourB: parsed.tourB };
      aiReasoning = typeof parsed.raisonnement === "string" ? parsed.raisonnement : "";
    }
  } catch {
    res.status(500).json({ error: "ai_error", message: "Erreur lors de l'analyse IA." });
    return;
  }

  if (!aiAssignment) {
    res.status(500).json({ error: "ai_error", message: "Réponse IA invalide." });
    return;
  }

  const allByName = new Map<string, typeof allStops[0]>();
  for (const s of allStops) allByName.set(normalize(s.name), s);

  const resolveGroup = (names: string[]): Stop[] =>
    names.map(n => {
      const found = allByName.get(normalize(n));
      if (!found) return null;
      return { name: found.name, postalCode: found.postalCode, lat: found.lat, lng: found.lng, order: 0 };
    }).filter((s): s is Stop => s !== null);

  let newA = resolveGroup(aiAssignment.tourA);
  let newB = resolveGroup(aiAssignment.tourB);

  const coveredNames = new Set([...newA, ...newB].map(s => normalize(s.name)));
  for (const s of allStops) {
    if (!coveredNames.has(normalize(s.name))) {
      const stop: Stop = { name: s.name, postalCode: s.postalCode, lat: s.lat, lng: s.lng, order: 0 };
      const tag = corridorTags.get(normalize(s.name));
      if (tag && !tag.distributable) {
        if (s._origin === "A") newA.push(stop); else newB.push(stop);
      } else {
        const cA = centroid(newA); const cB = centroid(newB);
        const distA = cA ? haversine(s.lat, s.lng, cA.lat, cA.lng) : Infinity;
        const distB = cB ? haversine(s.lat, s.lng, cB.lat, cB.lng) : Infinity;
        if (distA <= distB) newA.push(stop); else newB.push(stop);
      }
    }
  }

  if (newA.length > newB.length) {
    const r = enforceBalance(newA, newB, 0.20, corridorTags); newA = r.larger; newB = r.smaller;
  } else if (newB.length > newA.length) {
    const r = enforceBalance(newB, newA, 0.20, corridorTags); newB = r.larger; newA = r.smaller;
  }

  if (newA.length === 0 && newB.length > 1) newA.push(newB.splice(1, 1)[0]);
  if (newB.length === 0 && newA.length > 1) newB.push(newA.splice(1, 1)[0]);

  const firstA = stopsA[0] ? (newA.find(s => normalize(s.name) === normalize(stopsA[0].name)) ?? newA[0]) : newA[0];
  const firstB = stopsB[0] ? (newB.find(s => normalize(s.name) === normalize(stopsB[0].name)) ?? newB[0]) : newB[0];

  const reorderFrom = (stops: Stop[], departure: Stop): Stop[] => {
    const rest = stops.filter(s => normalize(s.name) !== normalize(departure.name));
    return nearestNeighbor([departure, ...rest]);
  };

  const orderedA = newA.length > 0 ? reorderFrom(newA, firstA).map((s, i) => ({ ...s, order: i + 1 })) : [];
  const orderedB = newB.length > 0 ? reorderFrom(newB, firstB).map((s, i) => ({ ...s, order: i + 1 })) : [];

  res.json({
    raisonnement: aiReasoning,
    tourA: { stops: orderedA, totalDistance: totalDistance(orderedA) },
    tourB: { stops: orderedB, totalDistance: totalDistance(orderedB) },
  });
});

export default router;
