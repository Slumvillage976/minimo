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

router.post("/tours/rebalance", async (req, res) => {
  const { stopsA, stopsB, nameA, nameB } = req.body as {
    stopsA: Stop[];
    stopsB: Stop[];
    nameA: string;
    nameB: string;
  };

  if (!Array.isArray(stopsA) || !Array.isArray(stopsB)) {
    res.status(400).json({ error: "invalid_params", message: "stopsA et stopsB sont requis." });
    return;
  }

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
          content: `Tu es un expert en logistique et optimisation de tournées françaises.

Tu as deux tournées de livraison : "${nameA}" (A) et "${nameB}" (B).
Voici tous leurs arrêts avec leurs coordonnées géographiques :

${stopList}

Objectif : redistribuer TOUS ces arrêts entre les deux tournées de façon à maximiser la cohérence géographique de chaque tournée.
- Chaque tournée doit rester géographiquement compacte (arrêts proches entre eux).
- Évite de mélanger des arrêts géographiquement éloignés dans la même tournée.
- Chaque arrêt doit figurer dans exactement UNE des deux tournées.
- Les deux tournées doivent avoir au minimum 1 arrêt chacune.
- Tu peux conserver un arrêt dans sa tournée d'origine si c'est logique, ou le déplacer vers l'autre si c'est plus cohérent géographiquement.

Renvoie UNIQUEMENT un objet JSON valide avec ce format exact :
{
  "raisonnement": "Brève explication (2-3 phrases max) de ta logique de redistribution",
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

  // Map AI names back to stop objects (case-insensitive, fallback to original tour)
  const normalize = (s: string) => s.toLowerCase().trim();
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
  const coveredNames = new Set([...newA, ...newB].map((s) => normalize(s.name)));
  for (const s of allStops) {
    if (!coveredNames.has(normalize(s.name))) {
      // Assign to the tour whose centroid is closest
      const centA = newA.length > 0
        ? { lat: newA.reduce((sum, x) => sum + x.lat, 0) / newA.length, lng: newA.reduce((sum, x) => sum + x.lng, 0) / newA.length }
        : null;
      const centB = newB.length > 0
        ? { lat: newB.reduce((sum, x) => sum + x.lat, 0) / newB.length, lng: newB.reduce((sum, x) => sum + x.lng, 0) / newB.length }
        : null;
      const distA = centA ? haversine(s.lat, s.lng, centA.lat, centA.lng) : Infinity;
      const distB = centB ? haversine(s.lat, s.lng, centB.lat, centB.lng) : Infinity;
      const stop: Stop = { name: s.name, postalCode: s.postalCode, lat: s.lat, lng: s.lng, order: 0 };
      if (distA <= distB) newA.push(stop); else newB.push(stop);
    }
  }

  // Ensure at least 1 stop per tour
  if (newA.length === 0 && newB.length > 1) { newA.push(newB.shift()!); }
  if (newB.length === 0 && newA.length > 1) { newB.push(newA.shift()!); }

  // Preserve original departure (first stop) if present, then nearest-neighbor reorder
  const firstA = stopsA[0] ? newA.find(s => normalize(s.name) === normalize(stopsA[0].name)) ?? newA[0] : newA[0];
  const firstB = stopsB[0] ? newB.find(s => normalize(s.name) === normalize(stopsB[0].name)) ?? newB[0] : newB[0];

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
