import { Router, type IRouter } from "express";
import { db, communesTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { GenerateRouteBody, GenerateRouteResponse } from "@workspace/api-zod";
import { enrichMairies } from "../lib/maireEnrichment.js";
import {
  generateLogicalRoute,
  generateRandomRoute,
  generateCorridorRoute,
  optimizeForDepotReturn,
  detectHub,
  calculateTotalDistance,
  type Village,
} from "../lib/routeGenerator.js";

const router: IRouter = Router();

router.post("/generate-route", async (req, res): Promise<void> => {
  const body = GenerateRouteBody.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: "invalid_params", message: body.error.message });
    return;
  }

  const { startCommune, departement, villageCount, mode, depotLat, depotLng } = body.data;

  const allCommunes = await db
    .select({
      nom: communesTable.nom,
      codePostal: communesTable.codePostal,
      lat: communesTable.lat,
      lng: communesTable.lng,
    })
    .from(communesTable)
    .where(eq(communesTable.departement, departement));

  if (allCommunes.length === 0) {
    res.status(400).json({ error: "no_communes", message: "Aucune commune trouvée pour ce département." });
    return;
  }

  const startVillage = allCommunes.find(
    (c) => c.nom.toLowerCase() === startCommune.toLowerCase()
  );

  if (!startVillage) {
    res.status(400).json({ error: "start_not_found", message: `Commune de départ "${startCommune}" introuvable.` });
    return;
  }

  const startVillageFormatted: Village = {
    name: startVillage.nom,
    postalCode: startVillage.codePostal,
    lat: startVillage.lat,
    lng: startVillage.lng,
  };

  const candidates: Village[] = allCommunes.map((c) => ({
    name: c.nom,
    postalCode: c.codePostal,
    lat: c.lat,
    lng: c.lng,
  }));

  const actualCount = Math.min(villageCount, allCommunes.length);

  let route: Village[];
  if (mode === "corridor") {
    // Corridor mode: hub-aware, geographically clustered (Minimo spec §4.4, §5, §6)
    route = generateCorridorRoute(startVillageFormatted, candidates, actualCount);
  } else if (mode === "logical") {
    route = generateLogicalRoute(startVillageFormatted, candidates, actualCount);
  } else {
    route = generateRandomRoute(startVillageFormatted, candidates, actualCount);
  }

  // If depot coordinates are provided, optimize the tour end-point so the last
  // stop is the one geographically closest to the depot — minimising the return leg.
  if (depotLat !== undefined && depotLng !== undefined) {
    const depot: Village = {
      name: 'depot',
      postalCode: '',
      lat: depotLat,
      lng: depotLng,
    };
    route = optimizeForDepotReturn(route, depot);
  }

  const totalDistance = calculateTotalDistance(route);

  // Detect and expose the zone hub (distinct from depot per Minimo spec §2, §4.1)
  const hubVillage = mode === "corridor"
    ? (route.length > 1 ? detectHub(route.slice(1)) : route[0])
    : null;

  const villages = route.map((v, i) => ({
    name: v.name,
    postalCode: v.postalCode,
    lat: v.lat,
    lng: v.lng,
    order: i + 1,
  }));

  const response = GenerateRouteResponse.parse({
    villages,
    totalDistance,
    departement,
    mode,
  });

  res.json(response);

  // Background enrichment: fetch mairie coordinates for all stops via Nominatim
  // (rate-limited, non-blocking — results stored in DB for subsequent requests)
  enrichMairies(villages.map(v => ({ nom: v.name, codePostal: v.postalCode })))
    .catch(e => console.error("[mairie-enrich]", e));
});

export default router;
