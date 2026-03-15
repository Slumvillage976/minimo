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

function haversine(a: ResolvedStop, b: ResolvedStop): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((a.lat * Math.PI) / 180) *
      Math.cos((b.lat * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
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
          content: `Tu es un assistant expert en géographie française.

Voici un texte brut contenant une liste de tournée (communes, villages, villes françaises).
Le texte peut contenir des fautes de frappe, des abréviations, des codes postaux, des numéros de ligne, des adresses partielles ou d'autres informations non pertinentes.

Extrait uniquement les noms de communes/villages/villes françaises de ce texte.
Corrige les fautes d'orthographe évidentes.
Ignore les doublons.
Renvoie UNIQUEMENT un objet JSON valide avec un champ "communes" contenant un tableau de chaînes de caractères.
Ne renvoie rien d'autre que le JSON.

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

    // Extract JSON from response (sometimes wrapped in markdown)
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

  // ── Helper: geocode a single commune name ────────────────────────────────
  async function geocodeOne(name: string): Promise<ResolvedStop | null> {
    const sel = { nom: communesTable.nom, codePostal: communesTable.codePostal, lat: communesTable.lat, lng: communesTable.lng };

    // 1. Exact match (accent-insensitive)
    const exact = await db.select(sel).from(communesTable)
      .where(sql`LOWER(unaccent(${communesTable.nom})) = LOWER(unaccent(${name}))`).limit(1);
    if (exact.length > 0) {
      const r = exact[0];
      return { nom: r.nom, name: r.nom, postalCode: r.codePostal, lat: r.lat, lng: r.lng, status: "matched", originalInput: name };
    }

    // 2. Starts-with match: commune name starts with input (after accent normalization)
    //    e.g. "Essigny" → "Essigny-le-Grand" ✓
    //         "Urvilliers" → "Survilliers" ✗ (Survilliers doesn't START with Urvilliers)
    const startsWith = await db.select(sel).from(communesTable)
      .where(sql`unaccent(lower(${communesTable.nom})) LIKE unaccent(lower(${name})) || '%'`)
      .orderBy(sql`length(${communesTable.nom}) ASC`)
      .limit(1);
    if (startsWith.length > 0) {
      const r = startsWith[0];
      return { nom: r.nom, name: r.nom, postalCode: r.codePostal, lat: r.lat, lng: r.lng, status: "fuzzy", originalInput: name };
    }

    // 3. Trigram similarity — high threshold (0.75) as last resort for genuine typos
    //    Truncations (Marseill, Bordeau…) are already caught by starts-with above
    const trgm = await db.select({
      ...sel,
      score: sql<number>`similarity(unaccent(lower(${communesTable.nom})), unaccent(lower(${name})))`,
    })
      .from(communesTable)
      .where(sql`similarity(unaccent(lower(${communesTable.nom})), unaccent(lower(${name}))) > 0.75`)
      .orderBy(sql`similarity(unaccent(lower(${communesTable.nom})), unaccent(lower(${name}))) DESC`)
      .limit(1);

    if (trgm.length > 0) {
      const r = trgm[0];
      return { nom: r.nom, name: r.nom, postalCode: r.codePostal, lat: r.lat, lng: r.lng, status: "fuzzy", originalInput: name };
    }

    return null;
  }

  // ── Step 2a: Geocode departure city (if provided) ─────────────────────────
  let departureStop: ResolvedStop | undefined;
  const departureCityUnmatched: string[] = [];
  if (departureCity && departureCity.trim()) {
    const dep = await geocodeOne(departureCity.trim());
    if (dep) {
      departureStop = dep;
    } else {
      departureCityUnmatched.push(departureCity.trim());
    }
  }

  // ── Step 2b: Geocode each commune from the parsed list ────────────────────
  const resolved: ResolvedStop[] = [];
  const unmatched: string[] = [];

  // Normalize departure city name to exclude it from the stop list (avoid duplicates)
  const departureNorm = departureStop ? normalize(departureStop.nom) : null;

  for (const name of parsedNames) {
    if (departureNorm && normalize(name) === departureNorm) continue;
    const result = await geocodeOne(name);
    if (result) {
      resolved.push(result);
    } else {
      unmatched.push(name);
    }
  }

  if (resolved.length === 0 && !departureStop) {
    res.status(400).json({
      error: "no_matches",
      message: "Aucune commune n'a pu être trouvée dans notre base de données.",
    });
    return;
  }

  // ── Step 3: Optimize order (departure city is fixed first stop) ───────────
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
