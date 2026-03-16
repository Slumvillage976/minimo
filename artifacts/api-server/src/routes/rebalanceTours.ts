import { Router } from "express";
import { anthropic } from "@workspace/integrations-anthropic-ai";

const router = Router();

interface Stop {
  name: string;
  postalCode: string;
  lat: number;
  lng: number;
  order: number;
}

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

// Nearest-neighbor TSP starting from a fixed departure (first stop)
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

// ── 2-opt improvement pass ─────────────────────────────────────────────────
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
          // Reverse the segment [i..j]
          const reversed = best.slice(i, j + 1).reverse();
          best = [...best.slice(0, i), ...reversed, ...best.slice(j + 1)];
          improved = true;
        }
      }
    }
  }
  return best;
}

// ── POST /api/tours/optimize ─────────────────────────────────────────────────
router.post("/tours/optimize", async (req, res) => {
  const { stops, name } = req.body as { stops: Stop[]; name: string };
  if (!Array.isArray(stops) || stops.length < 2) {
    res.status(400).json({ error: "invalid_params", message: "Au moins 2 arrêts requis." });
    return;
  }

  const origDist = totalDistance(stops);

  // Step 1: nearest-neighbor from original departure
  const nnRoute = nearestNeighbor(stops);

  // Step 2: 2-opt improvement (keeps departure fixed, optimises the rest)
  const departure = nnRoute[0];
  const optimisable = twoOpt(nnRoute);

  // Ensure departure stays first
  const depIdx = optimisable.findIndex(s => s.name === departure.name);
  const finalRoute = depIdx > 0
    ? [...optimisable.slice(depIdx), ...optimisable.slice(0, depIdx)]
    : optimisable;

  const newDist = totalDistance(finalRoute);
  const improvement = Math.round((origDist - newDist) * 10) / 10;
  const ordered = finalRoute.map((s, i) => ({ ...s, order: i + 1 }));

  // Step 3: Claude provides a short explanation (non-blocking; fallback gracefully)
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

// ── Centroid of a list of stops ───────────────────────────────────────────────
function centroid(stops: Stop[]): { lat: number; lng: number } | null {
  if (stops.length === 0) return null;
  return {
    lat: stops.reduce((s, x) => s + x.lat, 0) / stops.length,
    lng: stops.reduce((s, x) => s + x.lng, 0) / stops.length,
  };
}

// ── Loi d'appartenance corridor ───────────────────────────────────────────────
//
// Pour chaque arrêt, on calcule son score de fidélité à son propre corridor
// ("loyaltyRatio" = distanceAutreCorr / distancePropCorr).
//
// Règles :
//   loyaltyRatio > LOCK_THRESHOLD  → arrêt VERROUILLÉ  (ancré dans son corridor)
//   loyaltyRatio ≤ LOCK_THRESHOLD  → arrêt DISTRIBUABLE (zone frontière, peut migrer)
//   Hub de corridor (plus proche du centroïde de sa tournée) → toujours VERROUILLÉ
//
// LOCK_THRESHOLD = 1.5 : un village doit être 50 % plus proche de l'autre centroïde
// que du sien pour pouvoir migrer. En deçà, il est considéré trop ancré.
const CORRIDOR_LOCK_THRESHOLD = 1.5;

export interface CorridorTag {
  name: string;
  distributable: boolean;
  loyaltyRatio: number;   // distToOther / distToOwn (higher = more locked)
  isHub: boolean;         // true if closest stop to its tour's centroid
}

function computeCorridorTags(
  stopsA: Stop[],
  stopsB: Stop[]
): Map<string, CorridorTag> {
  const tags = new Map<string, CorridorTag>();
  const normName = (s: string) => s.toLowerCase().trim();

  const centA = centroid(stopsA);
  const centB = centroid(stopsB);
  if (!centA || !centB) return tags;

  // Identify the hub of each tour (stop closest to its centroid)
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

// ── Force count balance — corridor-aware ─────────────────────────────────────
// Only moves stops that are distributable (not corridor-locked).
// Falls back to moving locked stops if no distributable candidates remain.
function enforceBalance(
  larger: Stop[],
  smaller: Stop[],
  maxDiffRatio: number,
  corridorTags: Map<string, CorridorTag>
): { larger: Stop[]; smaller: Stop[] } {
  const total = larger.length + smaller.length;
  const maxDiff = Math.ceil(total * maxDiffRatio);
  let diff = larger.length - smaller.length;
  const normName = (s: string) => s.toLowerCase().trim();

  while (diff > maxDiff && larger.length > 1) {
    const cent = centroid(smaller);
    if (!cent) break;

    // Prefer distributable candidates (skip index 0 = departure)
    const candidateIndices = larger
      .map((s, i) => ({ i, s, distributable: corridorTags.get(normName(s.name))?.distributable ?? true }))
      .filter(({ i }) => i > 0);

    // First try distributable only; fall back to all if none available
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

interface Depot { name: string; lat: number; lng: number; }

router.post("/tours/rebalance", async (req, res) => {
  const { stopsA, stopsB, nameA, nameB, depotA, depotB } = req.body as {
    stopsA: Stop[];
    stopsB: Stop[];
    nameA: string;
    nameB: string;
    depotA?: Depot | null;
    depotB?: Depot | null;
  };

  if (!Array.isArray(stopsA) || !Array.isArray(stopsB)) {
    res.status(400).json({ error: "invalid_params", message: "stopsA et stopsB sont requis." });
    return;
  }

  const total = stopsA.length + stopsB.length;
  // Target: each tour gets ≈ half; allow ±3 stops or 15% whichever is larger
  const targetEach = Math.round(total / 2);
  const tolerance = Math.max(3, Math.round(total * 0.15));
  const minA = Math.max(1, targetEach - tolerance);
  const maxA = Math.min(total - 1, targetEach + tolerance);
  const minB = total - maxA;
  const maxB = total - minA;

  const normalize = (s: string) => s.toLowerCase().trim();

  // ── Loi d'appartenance corridor ───────────────────────────────────────────
  // Calcule pour chaque arrêt s'il est VERROUILLÉ (trop ancré dans son corridor)
  // ou DISTRIBUABLE (en zone frontière, peut migrer vers l'autre tournée).
  const corridorTags = computeCorridorTags(stopsA, stopsB);

  const allStops = [
    ...stopsA.map((s, i) => ({ ...s, _origin: "A" as const, _idx: i })),
    ...stopsB.map((s, i) => ({ ...s, _origin: "B" as const, _idx: i })),
  ];

  // Affiche pour chaque arrêt son statut corridor dans le prompt
  const stopList = allStops.map((s, i) => {
    const tag = corridorTags.get(normalize(s.name));
    const status = tag
      ? (tag.isHub
          ? `🔒HUB`
          : tag.distributable
            ? `✅DISTRIBUABLE(ratio=${tag.loyaltyRatio.toFixed(2)})`
            : `🔒VERROUILLÉ(ratio=${tag.loyaltyRatio.toFixed(2)})`)
      : `✅DISTRIBUABLE`;
    return `${i + 1}. [${s._origin}] ${s.name} (${s.postalCode}) lat=${s.lat.toFixed(4)}, lng=${s.lng.toFixed(4)} — ${status}`;
  }).join("\n");

  let aiAssignment: { tourA: string[]; tourB: string[] } | null = null;
  let aiReasoning = "";

  try {
    const msg = await anthropic.messages.create({
      model: "claude-haiku-4-5",
      max_tokens: 4096,
      messages: [
        {
          role: "user",
          content: `Tu es un expert en logistique de livraison française (GLS / La Poste). Tu dois redistribuer des villages entre deux tournées selon les règles de Minimo.

═══ DÉFINITIONS CLÉS (ne pas confondre) ═══

DÉPÔT : point réel de départ du chauffeur (peut être hors de la zone desservie).
HUB : premier pôle logistique structurant À L'INTÉRIEUR de la zone de tournée (centroïde local, organise les villages du secteur).
CORRIDOR : axe logistique regroupant des communes selon leur continuité routière et spatiale.
Un dépôt n'est jamais un hub. Le hub structure la logique territoriale.

TOURNÉES :
- "${nameA}" (A) : actuellement ${stopsA.length} arrêts${depotA ? ` — Dépôt : ${depotA.name} (lat=${depotA.lat.toFixed(4)}, lng=${depotA.lng.toFixed(4)}) — Hub estimé : commune la plus centrale de A` : ''}
- "${nameB}" (B) : actuellement ${stopsB.length} arrêts${depotB ? ` — Dépôt : ${depotB.name} (lat=${depotB.lat.toFixed(4)}, lng=${depotB.lng.toFixed(4)}) — Hub estimé : commune la plus centrale de B` : ''}
- Total à redistribuer : ${total} arrêts

ARRÊTS (avec origine et coordonnées GPS) :
${stopList}

═══ LOI D'APPARTENANCE CORRIDOR (pré-traitement algorithmique) ═══

Chaque arrêt a été analysé automatiquement et porte un statut :

🔒 VERROUILLÉ  — ce village est profondément ancré dans son corridor d'origine.
   Son ratio d'appartenance (distanceAutreCorr / distancePropCorr) dépasse ${CORRIDOR_LOCK_THRESHOLD}.
   Tu NE DOIS PAS le déplacer sauf si c'est absolument impossible d'équilibrer autrement.

🔒 HUB — hub central de sa tournée. Toujours verrouillé. Ne jamais déplacer.

✅ DISTRIBUABLE — village en zone frontière entre les deux corridors.
   Son ratio d'appartenance est ≤ ${CORRIDOR_LOCK_THRESHOLD}.
   Il peut être transféré si les règles de substitution le justifient.

IMPORTANT : ne déplace QUE les arrêts ✅DISTRIBUABLE sauf nécessité absolue.

═══ RÈGLES DE SUBSTITUTION (par ordre de priorité) ═══

0. LOI D'APPARTENANCE CORRIDOR [priorité 0 — absolue]
   Ne jamais déplacer un arrêt 🔒VERROUILLÉ ou 🔒HUB sauf si l'équilibre est impossible sans eux.

1. COHÉRENCE ROUTIÈRE / CORRIDOR [priorité 1]
   Un village appartient au corridor qui suit naturellement le même axe routier.
   Identifie les corridors principaux (axes structurants) et secondaires (branches de desserte) pour chaque tournée.
   Rattache chaque village à la tournée dont le corridor le prolonge naturellement.
   Les villages d'un même corridor ne doivent jamais être scindés sans raison impérative.

2. PROXIMITÉ GÉOGRAPHIQUE [priorité 2]
   Transfère un village vers l'autre tournée seulement si le gain est STRICTEMENT > 5 km.
   En dessous de 5 km, conserve le village dans sa tournée d'origine (règle de stabilité).

3. POINT RELAIS [priorité 3]
   Un village à ≤ 10 km d'un point relais d'une autre tournée peut y être rattaché s'il est plus proche de ce relais que du sien.

4. HUB [priorité 4]
   Un village nettement plus proche du hub interne d'une autre tournée peut être transféré.
   Rappel : le hub est la commune centrale de la zone (pas le dépôt du chauffeur).

5. ANTI-ZIGZAG [priorité 5]
   Un village créant un retour arrière, une branche isolée ou une cassure de séquence doit être transféré à la tournée qui prolonge son axe naturellement.

═══ CONTRAINTES OBLIGATOIRES ═══

ÉQUILIBRE DE CHARGE (non négociable) :
- Tournée A : entre ${minA} et ${maxA} arrêts
- Tournée B : entre ${minB} et ${maxB} arrêts
- Les deux livreurs doivent avoir des volumes comparables. Ne vide pas une tournée au profit de l'autre.

NON-CHEVAUCHEMENT : chaque village figure dans exactement UNE tournée.
STABILITÉ : ne déplace un village que si le gain géographique ou de corridor est réel et justifié.

═══ FORMAT DE RÉPONSE ═══

Renvoie UNIQUEMENT ce JSON valide :
{
  "raisonnement": "2-3 phrases : corridors identifiés pour chaque tournée, transferts effectués, équilibre obtenu (ex: X arrêts chacune)",
  "tourA": ["NomCommune1", "NomCommune2", ...],
  "tourB": ["NomCommune3", "NomCommune4", ...]
}

Les noms doivent être exactement ceux fournis ci-dessus. Réponse JSON uniquement :`,
        },
      ],
    });

    const textBlock = msg.content.find((b) => b.type === "text");
    if (!textBlock || textBlock.type !== "text") throw new Error("No text");
    const match = textBlock.text.match(/\{[\s\S]*\}/);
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

  // Map AI names back to stop objects
  const allByName = new Map<string, (typeof allStops)[0]>();
  for (const s of allStops) allByName.set(normalize(s.name), s);

  const resolveGroup = (names: string[]): Stop[] =>
    names
      .map((n) => {
        const found = allByName.get(normalize(n));
        if (!found) return null;
        return { name: found.name, postalCode: found.postalCode, lat: found.lat, lng: found.lng, order: 0 };
      })
      .filter((s): s is Stop => s !== null);

  let newA = resolveGroup(aiAssignment.tourA);
  let newB = resolveGroup(aiAssignment.tourB);

  // Recover any stops the AI may have dropped
  // Corridor-locked stops go back to their origin tour; others go to nearest centroid
  const coveredNames = new Set([...newA, ...newB].map((s) => normalize(s.name)));
  for (const s of allStops) {
    if (!coveredNames.has(normalize(s.name))) {
      const stop: Stop = { name: s.name, postalCode: s.postalCode, lat: s.lat, lng: s.lng, order: 0 };
      const tag = corridorTags.get(normalize(s.name));
      // Respect corridor lock: return the stop to its original tour if locked
      if (tag && !tag.distributable) {
        if (s._origin === "A") newA.push(stop); else newB.push(stop);
      } else {
        const cA = centroid(newA);
        const cB = centroid(newB);
        const distA = cA ? haversine(s.lat, s.lng, cA.lat, cA.lng) : Infinity;
        const distB = cB ? haversine(s.lat, s.lng, cB.lat, cB.lng) : Infinity;
        if (distA <= distB) newA.push(stop); else newB.push(stop);
      }
    }
  }

  // ── Safety: enforce count balance if AI ignored the constraint ─────────────
  // Corridor-aware: only migrate distributable stops; fall back to locked if needed.
  if (newA.length > newB.length) {
    const result = enforceBalance(newA, newB, 0.20, corridorTags);
    newA = result.larger; newB = result.smaller;
  } else if (newB.length > newA.length) {
    const result = enforceBalance(newB, newA, 0.20, corridorTags);
    newB = result.larger; newA = result.smaller;
  }

  // Absolute minimum: at least 1 stop per tour
  if (newA.length === 0 && newB.length > 1) { newA.push(newB.splice(1, 1)[0]); }
  if (newB.length === 0 && newA.length > 1) { newB.push(newA.splice(1, 1)[0]); }

  // Preserve original departure if still present, then reorder with nearest-neighbor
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
