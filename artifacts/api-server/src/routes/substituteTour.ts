import { Router } from "express";
import { db, communesTable } from "@workspace/db";
import { sql } from "drizzle-orm";
import { anthropic } from "@workspace/integrations-anthropic-ai";

const router = Router();

// ── Types ─────────────────────────────────────────────────────────────────────
interface Stop {
  name: string;
  postalCode: string;
  lat: number;
  lng: number;
  order: number;
  status?: string;
  originalInput?: string;
}

interface SubCandidate {
  name: string;
  postalCode: string;
  lat: number;
  lng: number;
  improvement_km: number;
  dist_from_center: number;
}

interface DetectedIssue {
  index: number;
  stop: Stop;
  prev: Stop;
  next: Stop;
  detour_km: number;
  stop_cost: number;
  direct_cost: number;
  ratio: number;
}

// ── Utilities ─────────────────────────────────────────────────────────────────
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

function stopDist(a: Stop, b: Stop): number {
  return haversine(a.lat, a.lng, b.lat, b.lng);
}

function totalDist(stops: Stop[]): number {
  let d = 0;
  for (let i = 1; i < stops.length; i++) d += stopDist(stops[i - 1], stops[i]);
  return Math.round(d * 10) / 10;
}

// ── Step 1: Detect problematic segments ──────────────────────────────────────
// A stop is an anomaly when it creates a large detour vs going direct.
// Thresholds (tuned for French territory):
//   - detour > 15 km AND ratio > 1.7 (moderate absolute + relative)
//   - OR detour > 35 km regardless of ratio (very large absolute)
function detectAnomalies(stops: Stop[]): DetectedIssue[] {
  const issues: DetectedIssue[] = [];
  for (let i = 1; i < stops.length - 1; i++) {
    const prev = stops[i - 1];
    const curr = stops[i];
    const next = stops[i + 1];
    const direct_cost = stopDist(prev, next);
    const stop_cost = stopDist(prev, curr) + stopDist(curr, next);
    const detour = stop_cost - direct_cost;
    const ratio = stop_cost / Math.max(direct_cost, 1);
    if ((detour > 15 && ratio > 1.7) || detour > 35) {
      issues.push({
        index: i,
        stop: curr,
        prev,
        next,
        detour_km: Math.round(detour * 10) / 10,
        stop_cost: Math.round(stop_cost * 10) / 10,
        direct_cost: Math.round(direct_cost * 10) / 10,
        ratio: Math.round(ratio * 100) / 100,
      });
    }
  }
  return issues;
}

// ── Step 2: Query DB for nearby substitutes ───────────────────────────────────
// Uses bounding-box pre-filter then haversine sort in JS.
// Radius = 20 km from the centroid of (prev, next).
async function findSubstitutes(
  issue: DetectedIssue,
  excludeNames: Set<string>
): Promise<SubCandidate[]> {
  const centerLat = (issue.prev.lat + issue.next.lat) / 2;
  const centerLng = (issue.prev.lng + issue.next.lng) / 2;
  const latDelta = 0.22;  // ~24 km
  const lngDelta = 0.30;  // ~22 km at 47°N

  const rows = await db
    .select({
      nom: communesTable.nom,
      codePostal: communesTable.codePostal,
      lat: communesTable.lat,
      lng: communesTable.lng,
    })
    .from(communesTable)
    .where(
      sql`${communesTable.lat} BETWEEN ${centerLat - latDelta} AND ${centerLat + latDelta}
          AND ${communesTable.lng} BETWEEN ${centerLng - lngDelta} AND ${centerLng + lngDelta}`
    )
    .limit(50);

  return rows
    .filter((c) => !excludeNames.has(c.nom.toLowerCase()))
    .map((c) => {
      const dist_from_center = haversine(c.lat, c.lng, centerLat, centerLng);
      const new_cost =
        haversine(issue.prev.lat, issue.prev.lng, c.lat, c.lng) +
        haversine(c.lat, c.lng, issue.next.lat, issue.next.lng);
      return {
        name: c.nom,
        postalCode: c.codePostal,
        lat: c.lat,
        lng: c.lng,
        improvement_km: Math.round((issue.stop_cost - new_cost) * 10) / 10,
        dist_from_center: Math.round(dist_from_center * 10) / 10,
      };
    })
    .filter((c) => c.improvement_km > 5 && c.dist_from_center <= 22)
    .sort((a, b) => b.improvement_km - a.improvement_km)
    .slice(0, 5);
}

// ── POST /api/tours/substitute ────────────────────────────────────────────────
router.post("/tours/substitute", async (req, res): Promise<void> => {
  const { stops } = req.body as { stops: Stop[] };

  if (!Array.isArray(stops) || stops.length < 3) {
    res.status(400).json({ error: "invalid_params", message: "Au moins 3 arrêts requis." });
    return;
  }

  const origDist = totalDist(stops);

  // Step 1 — detect anomalies
  const issues = detectAnomalies(stops);
  if (issues.length === 0) {
    res.json({
      substitutions: [],
      stops,
      totalDistance: origDist,
      origDistance: origDist,
      improvement: 0,
      message: "La tournée est déjà géographiquement cohérente. Aucun village isolé détecté.",
    });
    return;
  }

  // Step 2 — find DB candidates for each anomaly
  const excludeNames = new Set(stops.map((s) => s.name.toLowerCase()));
  const enriched: Array<{
    issue: DetectedIssue;
    candidates: SubCandidate[];
  }> = [];

  for (const issue of issues) {
    const candidates = await findSubstitutes(issue, excludeNames);
    if (candidates.length > 0) enriched.push({ issue, candidates });
  }

  if (enriched.length === 0) {
    res.json({
      substitutions: [],
      stops,
      totalDistance: origDist,
      origDistance: origDist,
      improvement: 0,
      message: "Villages isolés détectés mais aucune commune de remplacement améliorante trouvée dans la zone.",
    });
    return;
  }

  // Step 3 — Claude validates, selects best candidate, justifies
  const tourSummary = stops.map((s, i) => `${i + 1}. ${s.name}`).join(", ");
  const issueSummary = enriched
    .map(
      ({ issue, candidates }, idx) =>
        `[${idx}] Arrêt "${issue.stop.name}" (pos. ${issue.index + 1}) — détour actuel +${issue.detour_km} km, ratio ${issue.ratio}x.\n` +
        `    Candidats: ${candidates.map((c) => `"${c.name}" (économie ${c.improvement_km} km)`).join(" | ")}`
    )
    .join("\n");

  const aiDecisions: Array<{
    index: number;
    confirmer: boolean;
    raison: string;
    meilleur_choix?: string;
  }> = [];

  try {
    const msg = await anthropic.messages.create({
      model: "claude-haiku-4-5",
      max_tokens: 800,
      messages: [
        {
          role: "user",
          content: `Tu es un expert en logistique de livraison française (GLS / La Poste). Tu valides des substitutions de villages dans une tournée selon les règles officielles.

TOURNÉE ACTUELLE (${stops.length} arrêts, ${origDist} km) :
${tourSummary}

VILLAGES MAL PLACÉS DÉTECTÉS (détour algorithmique confirmé) :
${issueSummary}

═══ RÈGLES DE SUBSTITUTION À APPLIQUER (hiérarchie officielle) ═══

1. COHÉRENCE ROUTIÈRE [priorité 1] : un village appartient à la tournée qui suit son axe routier naturel (corridor Saint-Quentin, axe La Fère, axe Oise, forêt Saint-Gobain, etc.). Si le village est sur l'axe naturel de la tournée malgré le détour apparent, NE PAS substituer.

2. PROXIMITÉ GÉOGRAPHIQUE [priorité 2] : confirme la substitution si le candidat est géographiquement plus proche des voisins du village retiré (entre prev et next). Le gain doit être > 5 km (déjà filtré algorithmiquement).

3. ANTI-ZIGZAG [priorité 3] : si le village crée un retour arrière ou une branche isolée dans la séquence, la substitution est justifiée même si le gain semble modeste.

4. STABILITÉ : si le gain réel est ≤ 5 km ou si le village est un point obligatoire (cul-de-sac, zone industrielle isolée), mettre "confirmer": false.

5. COHÉRENCE TERRITORIALE : préfère le candidat qui s'inscrit dans le même axe ou couloir géographique que les arrêts prev/next.

Pour chaque cas [0], [1], etc., applique cette hiérarchie et choisis le meilleur candidat parmi ceux listés.

Réponds UNIQUEMENT en JSON :
{
  "evaluations": [
    {
      "index": 0,
      "confirmer": true,
      "meilleur_choix": "Nom exact du meilleur candidat de remplacement (parmi les candidats listés uniquement)",
      "raison": "Justification courte (max 20 mots) mentionnant la règle appliquée"
    }
  ]
}`,
        },
      ],
    });

    const tb = msg.content.find((b) => b.type === "text");
    if (tb?.type === "text") {
      const m = tb.text.match(/\{[\s\S]*\}/);
      if (m) {
        const parsed = JSON.parse(m[0]);
        if (Array.isArray(parsed.evaluations)) {
          for (const ev of parsed.evaluations) {
            aiDecisions.push({
              index: typeof ev.index === "number" ? ev.index : 0,
              confirmer: ev.confirmer !== false,
              raison: typeof ev.raison === "string" ? ev.raison : "",
              meilleur_choix: ev.meilleur_choix,
            });
          }
        }
      }
    }
  } catch {
    // Claude unavailable — fall back to algorithmic best candidates
    enriched.forEach((_, idx) => {
      aiDecisions.push({ index: idx, confirmer: true, raison: "Optimisation géométrique automatique.", meilleur_choix: undefined });
    });
  }

  // Step 4 — Build substitution list
  const finalSubstitutions: Array<{
    stopIndex: number;
    original: { name: string; postalCode: string; lat: number; lng: number };
    replacement: { name: string; postalCode: string; lat: number; lng: number };
    alternatives: Array<{ name: string; postalCode: string; improvement_km: number }>;
    detour_km: number;
    improvement_km: number;
    raison: string;
  }> = [];

  for (let idx = 0; idx < enriched.length; idx++) {
    const { issue, candidates } = enriched[idx];
    const decision = aiDecisions.find((d) => d.index === idx) ?? {
      confirmer: true,
      raison: "",
      meilleur_choix: undefined,
    };

    if (!decision.confirmer) continue;

    // Pick Claude's preferred candidate, fallback to algorithmic best
    let best = candidates[0];
    if (decision.meilleur_choix) {
      const found = candidates.find(
        (c) =>
          c.name.toLowerCase().includes(decision.meilleur_choix!.toLowerCase()) ||
          decision.meilleur_choix!.toLowerCase().includes(c.name.toLowerCase())
      );
      if (found) best = found;
    }

    finalSubstitutions.push({
      stopIndex: issue.index,
      original: { name: issue.stop.name, postalCode: issue.stop.postalCode, lat: issue.stop.lat, lng: issue.stop.lng },
      replacement: { name: best.name, postalCode: best.postalCode, lat: best.lat, lng: best.lng },
      alternatives: candidates
        .filter((c) => c.name !== best.name)
        .map((c) => ({ name: c.name, postalCode: c.postalCode, improvement_km: c.improvement_km })),
      detour_km: issue.detour_km,
      improvement_km: best.improvement_km,
      raison: decision.raison || "Meilleure cohérence géographique avec les arrêts voisins.",
    });
  }

  // Step 5 — Apply all confirmed substitutions to build corrected stop list
  const correctedStops = stops.map((s, i) => {
    const sub = finalSubstitutions.find((sub) => sub.stopIndex === i);
    if (sub) {
      return {
        ...s,
        name: sub.replacement.name,
        postalCode: sub.replacement.postalCode,
        lat: sub.replacement.lat,
        lng: sub.replacement.lng,
        status: "substituted" as const,
        originalInput: s.name,
      };
    }
    return s;
  });

  const newDist = totalDist(correctedStops);

  res.json({
    substitutions: finalSubstitutions,
    stops: correctedStops,
    totalDistance: newDist,
    origDistance: origDist,
    improvement: Math.round((origDist - newDist) * 10) / 10,
  });
});

export default router;
