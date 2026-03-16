import { Router, type IRouter } from "express";
import { getMaireCoords, enrichMairies } from "../lib/maireEnrichment.js";

const router: IRouter = Router();

// POST /api/communes/mairie-coords
// Body: [{nom, codePostal}]
// Returns: { coords: { [key: string]: { maireLat, maireLng } | null } }
// Key format: `${codePostal}:${nom}`
// Triggers background enrichment for missing coords (non-blocking).
router.post("/communes/mairie-coords", async (req, res): Promise<void> => {
  const raw = req.body;
  if (!Array.isArray(raw)) {
    res.status(400).json({ error: "invalid_params", message: "Body must be an array" });
    return;
  }
  const communes: { nom: string; codePostal: string }[] = raw
    .filter((c: unknown) => c && typeof c === 'object' && typeof (c as { nom?: unknown }).nom === 'string' && typeof (c as { codePostal?: unknown }).codePostal === 'string')
    .map((c: unknown) => ({ nom: (c as { nom: string }).nom, codePostal: (c as { codePostal: string }).codePostal }));

  if (!communes.length) {
    res.json({ coords: {} });
    return;
  }
  const coordsMap = await getMaireCoords(communes);

  // Return what we have right now
  const coords: Record<string, { maireLat: number; maireLng: number } | null> = {};
  for (const c of communes) {
    const key = `${c.codePostal}:${c.nom}`;
    coords[key] = coordsMap.get(key) ?? null;
  }

  res.json({ coords });

  // Trigger background enrichment for any that are missing (fire-and-forget)
  const missing = communes.filter(c => !coordsMap.has(`${c.codePostal}:${c.nom}`));
  if (missing.length > 0) {
    enrichMairies(missing).catch(err => console.error("[mairie-enrich]", err));
  }
});

export default router;
