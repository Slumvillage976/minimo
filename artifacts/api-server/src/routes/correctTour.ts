import { Router, type IRouter } from "express";
import { db, communesTable } from "@workspace/db";
import { ilike, or, sql } from "drizzle-orm";
import { anthropic } from "@workspace/integrations-anthropic-ai";

const router: IRouter = Router();

interface ResolvedStop {
  name: string;
  postalCode: string;
  lat: number;
  lng: number;
  status: "matched" | "fuzzy" | "unmatched";
  originalInput: string;
}

// Nearest-neighbour reorder across arbitrary coordinates
function reorderStops(stops: ResolvedStop[]): ResolvedStop[] {
  if (stops.length <= 1) return stops;
  const remaining = [...stops];
  const ordered: ResolvedStop[] = [remaining.shift()!];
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
  const { rawText } = req.body as { rawText?: string };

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

  // ── Step 2: Geocode each commune from our DB ──────────────────────────────
  const resolved: ResolvedStop[] = [];
  const unmatched: string[] = [];

  for (const name of parsedNames) {
    const norm = normalize(name);

    // Try exact match first
    const exact = await db
      .select({
        nom: communesTable.nom,
        codePostal: communesTable.codePostal,
        lat: communesTable.lat,
        lng: communesTable.lng,
      })
      .from(communesTable)
      .where(sql`LOWER(unaccent(${communesTable.nom})) = LOWER(unaccent(${name}))`)
      .limit(1);

    if (exact.length > 0) {
      resolved.push({ ...exact[0], status: "matched", originalInput: name });
      continue;
    }

    // Fuzzy: ilike with % (handles partial / slight mismatches)
    const fuzzy = await db
      .select({
        nom: communesTable.nom,
        codePostal: communesTable.codePostal,
        lat: communesTable.lat,
        lng: communesTable.lng,
      })
      .from(communesTable)
      .where(
        or(
          ilike(communesTable.nom, `%${name}%`),
          ilike(communesTable.nom, `${name.split(" ")[0]}%`)
        )
      )
      .limit(1);

    if (fuzzy.length > 0) {
      resolved.push({ ...fuzzy[0], status: "fuzzy", originalInput: name });
    } else {
      unmatched.push(name);
    }
  }

  if (resolved.length === 0) {
    res.status(400).json({
      error: "no_matches",
      message: "Aucune commune n'a pu être trouvée dans notre base de données.",
    });
    return;
  }

  // ── Step 3: Optimize order ────────────────────────────────────────────────
  const optimized = reorderStops(resolved);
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
    unmatched,
    parsedCount: parsedNames.length,
    matchedCount: resolved.length,
  });
});

export default router;
