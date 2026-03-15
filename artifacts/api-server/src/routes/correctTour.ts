import { Router, type IRouter } from "express";
import { db, communesTable } from "@workspace/db";
import { sql } from "drizzle-orm";
import { anthropic } from "@workspace/integrations-anthropic-ai";

const router: IRouter = Router();

interface ResolvedStop {
  nom: string;
  name: string;
  postalCode: string;
  lat: number;
  lng: number;
  status: "matched" | "fuzzy" | "unmatched";
  originalInput: string;
}

interface Candidate {
  nom: string;
  postalCode: string;
  lat: number;
  lng: number;
  score: number;
  status: "matched" | "fuzzy";
}

// Nearest-neighbour reorder — optional fixed departure stop
function reorderStops(stops: ResolvedStop[], departureStop?: ResolvedStop): ResolvedStop[] {
  if (stops.length <= 1) return departureStop ? [departureStop, ...stops] : stops;
  const remaining = [...stops];
  const ordered: ResolvedStop[] = [departureStop ?? remaining.shift()!];
  while (remaining.length > 0) {
    const last = ordered[ordered.length - 1];
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < remaining.length; i++) {
      const dx = remaining[i].lat - last.lat;
      const dy = remaining[i].lng - last.lng;
      const d = dx * dx + dy * dy;
      if (d < bestDist) { bestDist = d; bestIdx = i; }
    }
    ordered.push(remaining.splice(bestIdx, 1)[0]);
  }
  return ordered;
}

function haversineCoords(latA: number, lngA: number, latB: number, lngB: number): number {
  const R = 6371;
  const dLat = ((latB - latA) * Math.PI) / 180;
  const dLng = ((lngB - lngA) * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((latA * Math.PI) / 180) *
      Math.cos((latB * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function haversine(a: ResolvedStop, b: ResolvedStop): number {
  return haversineCoords(a.lat, a.lng, b.lat, b.lng);
}

function totalDistance(stops: ResolvedStop[]): number {
  let d = 0;
  for (let i = 0; i < stops.length - 1; i++) {
    d += haversine(stops[i], stops[i + 1]);
  }
  return Math.round(d * 10) / 10;
}

// Normalize accents for fuzzy matching
function normalize(s: string) {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

// Returns up to `limit` candidates for a given name, with similarity scores.
// Exact match → score 1.0, starts-with → 0.85 + length penalty, trigram → raw score.
// Nominatim fallback — only called when DB returns 0 results.
// Handles communes déléguées, quartiers, lieux-dits, etc. unknown to our table.
async function nominatimFallback(name: string): Promise<Candidate[]> {
  try {
    const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(name + ', France')}&format=json&addressdetails=1&limit=3&countrycodes=fr`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Minimo/1.0 (logistique-territoriale)' },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return [];
    const data: Array<{ lat: string; lon: string; name: string; address?: Record<string, string> }> = await res.json();
    const candidates: Candidate[] = [];
    for (const item of data) {
      const addr = item.address ?? {};
      if (addr.country_code && addr.country_code !== 'fr') continue;
      const lat = parseFloat(item.lat);
      const lng = parseFloat(item.lon);
      if (isNaN(lat) || isNaN(lng)) continue;
      candidates.push({
        nom: item.name ?? name,
        postalCode: addr.postcode ?? '',
        lat,
        lng,
        score: 0.72,
        status: 'fuzzy',
      });
    }
    return candidates;
  } catch {
    return [];
  }
}

async function geocodeCandidates(name: string, limit = 5): Promise<Candidate[]> {
  const sel = { nom: communesTable.nom, codePostal: communesTable.codePostal, lat: communesTable.lat, lng: communesTable.lng };

  // 1. Exact match (accent-insensitive) — definitive, return immediately
  const exact = await db.select(sel).from(communesTable)
    .where(sql`LOWER(unaccent(${communesTable.nom})) = LOWER(unaccent(${name}))`).limit(1);
  if (exact.length > 0) {
    const r = exact[0];
    return [{ nom: r.nom, postalCode: r.codePostal, lat: r.lat, lng: r.lng, score: 1.0, status: "matched" }];
  }

  const results: Candidate[] = [];

  // 2. Starts-with: commune name begins with input (e.g. "Essigny" → "Essigny-le-Grand")
  //    Returns multiple candidates ordered by length (shortest = most specific first)
  const sw = await db.select(sel).from(communesTable)
    .where(sql`unaccent(lower(${communesTable.nom})) LIKE unaccent(lower(${name})) || '%'`)
    .orderBy(sql`length(${communesTable.nom}) ASC`)
    .limit(limit);
  for (const r of sw) {
    // Score = 0.85 penalized by how much longer the commune name is vs the input
    const penalty = Math.max(0, r.nom.length - name.length) * 0.01;
    results.push({ nom: r.nom, postalCode: r.codePostal, lat: r.lat, lng: r.lng, score: 0.85 - penalty, status: "fuzzy" });
  }

  // 3. Trigram similarity — threshold 0.5, returns multiple candidates
  //    Now affordable because proximity will disambiguate false positives
  const trgm = await db.select({
    ...sel,
    score: sql<number>`similarity(unaccent(lower(${communesTable.nom})), unaccent(lower(${name})))`,
  })
    .from(communesTable)
    .where(sql`similarity(unaccent(lower(${communesTable.nom})), unaccent(lower(${name}))) > 0.5`)
    .orderBy(sql`similarity(unaccent(lower(${communesTable.nom})), unaccent(lower(${name}))) DESC`)
    .limit(limit);

  for (const r of trgm) {
    // Avoid duplicates already added from starts-with
    if (!results.find(c => normalize(c.nom) === normalize(r.nom))) {
      results.push({ nom: r.nom, postalCode: r.codePostal, lat: r.lat, lng: r.lng, score: r.score, status: "fuzzy" });
    }
  }

  // 4. Nominatim fallback — only when DB found nothing at all
  //    Handles communes déléguées, fusions récentes, lieux-dits…
  if (results.length === 0) {
    const nominatim = await nominatimFallback(name);
    return nominatim;
  }

  return results;
}

// Pick the best candidate using geographic proximity to anchor points (neighbors in the list).
// If no anchors available, pick by highest score.
function pickBestCandidate(candidates: Candidate[], anchors: Array<{ lat: number; lng: number }>): Candidate {
  if (candidates.length === 1) return candidates[0];
  if (anchors.length === 0) return candidates[0]; // fallback: highest score

  // Score = similarity_score / avg_distance_to_anchors  (prefer close + good match)
  let best = candidates[0];
  let bestValue = -Infinity;

  for (const c of candidates) {
    const avgDist = anchors.reduce((sum, a) => sum + haversineCoords(c.lat, c.lng, a.lat, a.lng), 0) / anchors.length;
    // Avoid division by zero for exact location matches
    const value = c.score / Math.max(avgDist, 0.1);
    if (value > bestValue) {
      bestValue = value;
      best = c;
    }
  }

  return best;
}

router.post("/correct-tour", async (req, res): Promise<void> => {
  const { rawText, departureCity } = req.body as { rawText?: string; departureCity?: string };

  if (!rawText || rawText.trim().length < 3) {
    res.status(400).json({ error: "invalid_params", message: "Le texte fourni est trop court." });
    return;
  }

  // ── Step 1: Ask Claude to extract commune names ───────────────────────────
  let parsedNames: string[] = [];
  try {
    const message = await anthropic.messages.create({
      model: "claude-haiku-4-5",
      max_tokens: 8192,
      messages: [
        {
          role: "user",
          content: `Tu es un assistant expert en géographie française, spécialisé dans les noms de communes.

Voici un texte brut contenant une liste de tournée (communes, villages, villes françaises).
Le texte peut contenir des fautes de frappe, des abréviations, des codes postaux, des numéros de ligne ou d'autres informations non pertinentes.

Ta mission :
1. Extrais tous les noms de communes/villages/villes françaises.
2. Corrige ACTIVEMENT les fautes d'orthographe, même légères (1-2 lettres), en t'appuyant sur :
   - La cohérence géographique : les communes d'une même tournée sont souvent proches. Si tu identifies la région probable (ex: Aisne, Haute-Savoie…), corrige les noms vers des communes réelles de cette région.
   - Les terminaisons françaises courantes : -ers, -iers, -ais, -eau, -ville, -court, -mont, etc.
   - Exemple : si la liste contient "Vendeuil", "Essigny-le-Grand" (Aisne) et "Urvilliers", tu dois corriger "Urvilliers" → "Urvillers" (commune de l'Aisne, 02690), et non laisser une orthographe douteuse.
3. Ne garde que les noms de communes (supprime codes postaux, numéros, rues, adresses).
4. Ignore les doublons.
5. Renvoie UNIQUEMENT un objet JSON valide : {"communes": ["Nom1", "Nom2", ...]}

Texte à analyser:
---
${rawText.slice(0, 4000)}
---

Réponse (JSON uniquement):`,
        },
      ],
    });

    const textBlock = message.content.find((b) => b.type === "text");
    if (!textBlock || textBlock.type !== "text") throw new Error("No text response");

    const jsonMatch = textBlock.text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw new Error("No JSON found");

    const parsed = JSON.parse(jsonMatch[0]);
    parsedNames = Array.isArray(parsed.communes)
      ? parsed.communes.filter((n: unknown) => typeof n === "string" && n.trim().length > 0)
      : [];
  } catch (err) {
    res.status(500).json({ error: "ai_error", message: "Erreur lors de l'analyse IA du texte." });
    return;
  }

  if (parsedNames.length === 0) {
    res.status(400).json({ error: "no_communes", message: "Aucune commune détectée dans le texte fourni." });
    return;
  }

  // ── Step 2a: Geocode departure city ──────────────────────────────────────
  let departureStop: ResolvedStop | undefined;
  const departureCityUnmatched: string[] = [];
  if (departureCity && departureCity.trim()) {
    const depCandidates = await geocodeCandidates(departureCity.trim(), 1);
    if (depCandidates.length > 0) {
      const c = depCandidates[0];
      departureStop = { nom: c.nom, name: c.nom, postalCode: c.postalCode, lat: c.lat, lng: c.lng, status: c.status, originalInput: departureCity.trim() };
    } else {
      departureCityUnmatched.push(departureCity.trim());
    }
  }

  // ── Step 2b: Fetch candidates for each commune (maintain original order) ─
  const departureNorm = departureStop ? normalize(departureStop.nom) : null;

  // Filter out departure city from the list
  const filteredNames = parsedNames.filter(n => !departureNorm || normalize(n) !== departureNorm);

  // Fetch all candidates in parallel
  const allCandidates = await Promise.all(
    filteredNames.map(name => geocodeCandidates(name, 5))
  );

  // ── Step 2c: Proximity-aware candidate selection ──────────────────────────
  // For each stop, use resolved neighbors (previous + next already-resolved stops)
  // as geographic anchors to pick the best candidate.
  const resolved: ResolvedStop[] = [];
  const unmatched: string[] = [];

  // We do two passes: forward (prev anchors) + backward (next anchors) to gather anchors
  // Simple approach: build resolved list in order, using previously resolved stops as anchors.
  // Then do a backward pass to refine any ambiguous choices.

  // Forward pass: collect resolved stops with previous neighbor as anchor
  const resolvedOrNull: (ResolvedStop | null)[] = new Array(filteredNames.length).fill(null);
  
  for (let i = 0; i < filteredNames.length; i++) {
    const candidates = allCandidates[i];
    if (candidates.length === 0) {
      unmatched.push(filteredNames[i]);
      continue;
    }

    // Gather anchors: previous resolved stop + departure
    const anchors: Array<{ lat: number; lng: number }> = [];
    if (departureStop && i === 0) anchors.push({ lat: departureStop.lat, lng: departureStop.lng });
    // Look backwards for the last resolved stop
    for (let j = i - 1; j >= 0; j--) {
      if (resolvedOrNull[j]) { anchors.push({ lat: resolvedOrNull[j]!.lat, lng: resolvedOrNull[j]!.lng }); break; }
    }
    // Look forward in allCandidates for the next stop with an exact match (score 1.0) as anchor
    for (let j = i + 1; j < filteredNames.length; j++) {
      const nextCands = allCandidates[j];
      if (nextCands.length > 0 && nextCands[0].score === 1.0) {
        anchors.push({ lat: nextCands[0].lat, lng: nextCands[0].lng });
        break;
      }
    }

    const best = pickBestCandidate(candidates, anchors);
    resolvedOrNull[i] = {
      nom: best.nom,
      name: best.nom,
      postalCode: best.postalCode,
      lat: best.lat,
      lng: best.lng,
      status: best.status,
      originalInput: filteredNames[i],
    };
  }

  for (let i = 0; i < filteredNames.length; i++) {
    if (resolvedOrNull[i]) resolved.push(resolvedOrNull[i]!);
  }

  if (resolved.length === 0 && !departureStop) {
    res.status(400).json({
      error: "no_matches",
      message: "Aucune commune n'a pu être trouvée dans notre base de données.",
    });
    return;
  }

  // ── Step 3: Optimize order ────────────────────────────────────────────────
  const optimized = reorderStops(resolved, departureStop);
  const dist = totalDistance(optimized);

  const stops = optimized.map((s, i) => ({
    name: s.name,
    postalCode: s.postalCode,
    lat: s.lat,
    lng: s.lng,
    order: i + 1,
    status: s.status,
    originalInput: s.originalInput,
  }));

  res.json({
    stops,
    totalDistance: dist,
    unmatched: [...departureCityUnmatched, ...unmatched],
    parsedCount: parsedNames.length + (departureCity?.trim() ? 1 : 0),
    matchedCount: resolved.length + (departureStop ? 1 : 0),
  });
});

export default router;
