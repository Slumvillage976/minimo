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

// ── Force count balance: move stops from the larger tour to the smaller ───────
// Keeps at least minEach stops in each tour. Transfers up to (diff/2) stops
// from larger to smaller, choosing the stops in the larger tour that are
// geographically closest to the smaller tour's centroid.
function enforceBalance(
  larger: Stop[],
  smaller: Stop[],
  maxDiffRatio: number   // e.g. 0.20 = allow 20% difference max
): { larger: Stop[]; smaller: Stop[] } {
  const total = larger.length + smaller.length;
  const maxDiff = Math.ceil(total * maxDiffRatio);
  let diff = larger.length - smaller.length;

  // Move stops while imbalance exceeds threshold AND larger has enough to give
  while (diff > maxDiff && larger.length > 1) {
    const cent = centroid(smaller);
    if (!cent) break;

    // Skip index 0 (departure) — find best candidate among the rest
    let bestIdx = 1;
    let bestDist = Infinity;
    for (let i = 1; i < larger.length; i++) {
      const d = haversine(larger[i].lat, larger[i].lng, cent.lat, cent.lng);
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

  const allStops = [
    ...stopsA.map((s, i) => ({ ...s, _origin: "A" as const, _idx: i })),
    ...stopsB.map((s, i) => ({ ...s, _origin: "B" as const, _idx: i })),
  ];

  const stopList = allStops.map((s, i) =>
    `${i + 1}. [${s._origin}] ${s.name} (${s.postalCode}) lat=${s.lat.toFixed(4)}, lng=${s.lng.toFixed(4)}`
  ).join("\n");

  let aiAssignment: { tourA: string[]; tourB: string[] } | null = null;
  let aiReasoning = "";

  try {
    const msg = await anthropic.messages.create({
      model: "claude-haiku-4-5",
      max_tokens: 4096,
      messages: [
        {
          role: "user",
          content: `Tu es un expert en logistique de livraison française (GLS / La Poste). Tu dois redistribuer des villages entre deux tournées selon les règles officielles de substitution.

TOURNÉES :
- "${nameA}" (A) : actuellement ${stopsA.length} arrêts${depotA ? ` — Dépôt : ${depotA.name} (lat=${depotA.lat.toFixed(4)}, lng=${depotA.lng.toFixed(4)})` : ''}
- "${nameB}" (B) : actuellement ${stopsB.length} arrêts${depotB ? ` — Dépôt : ${depotB.name} (lat=${depotB.lat.toFixed(4)}, lng=${depotB.lng.toFixed(4)})` : ''}
- Total à redistribuer : ${total} arrêts

ARRÊTS (avec origine et coordonnées GPS) :
${stopList}

═══ RÈGLES DE SUBSTITUTION (par ordre de priorité) ═══

1. COHÉRENCE ROUTIÈRE [priorité 1]
   Un village appartient à la tournée qui suit naturellement le même axe routier.
   Identifie les corridors naturels (ex : axe Saint-Quentin, corridor La Fère, axe Oise, forêt Saint-Gobain) et rattache chaque village à la tournée de son corridor.

2. PROXIMITÉ GÉOGRAPHIQUE [priorité 2]
   Un village doit être transféré vers la tournée B si :
   distance(village → tournée B) < distance(village → tournée A)
   Le gain doit être STRICTEMENT > 5 km (règle de stabilité) pour justifier un changement.
   Si le gain ≤ 5 km, conserve le village dans sa tournée d'origine.

3. POINT RELAIS [priorité 3]
   Si un village est à ≤ 10 km d'un point relais d'une autre tournée (plus proche que son point relais actuel), il peut y être rattaché.

4. HUB CHAUFFEUR [priorité 4]
   Si un village est nettement plus proche du hub de départ d'un autre chauffeur, il peut être transféré.

5. ANTI-ZIGZAG [priorité 5]
   Si un village crée un retour arrière, une branche isolée ou une cassure dans la séquence, il doit être transféré à la tournée dont il prolonge naturellement le trajet.

═══ CONTRAINTES OBLIGATOIRES ═══

ÉQUILIBRE DE CHARGE (non négociable) :
- Tournée A : entre ${minA} et ${maxA} arrêts
- Tournée B : entre ${minB} et ${maxB} arrêts
- Les livreurs doivent avoir des volumes comparables. Ne vide pas une tournée au profit de l'autre.

NON-CHEVAUCHEMENT : chaque village figure dans exactement UNE tournée.

STABILITÉ : ne déplace un village que si le gain géographique est réel et > 5 km. Les petits écarts ne justifient pas de changement.

═══ FORMAT DE RÉPONSE ═══

Renvoie UNIQUEMENT ce JSON valide :
{
  "raisonnement": "2-3 phrases expliquant les corridors identifiés, les transferts effectués et l'équilibre obtenu (ex: X arrêts chacune)",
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

  // Recover any stops the AI may have dropped → assign to nearest-centroid tour
  const coveredNames = new Set([...newA, ...newB].map((s) => normalize(s.name)));
  for (const s of allStops) {
    if (!coveredNames.has(normalize(s.name))) {
      const cA = centroid(newA);
      const cB = centroid(newB);
      const distA = cA ? haversine(s.lat, s.lng, cA.lat, cA.lng) : Infinity;
      const distB = cB ? haversine(s.lat, s.lng, cB.lat, cB.lng) : Infinity;
      const stop: Stop = { name: s.name, postalCode: s.postalCode, lat: s.lat, lng: s.lng, order: 0 };
      if (distA <= distB) newA.push(stop); else newB.push(stop);
    }
  }

  // ── Safety: enforce count balance if AI ignored the constraint ─────────────
  // Allow up to 20% difference; if exceeded, migrate stops geographically
  if (newA.length > newB.length) {
    const result = enforceBalance(newA, newB, 0.20);
    newA = result.larger; newB = result.smaller;
  } else if (newB.length > newA.length) {
    const result = enforceBalance(newB, newA, 0.20);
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
