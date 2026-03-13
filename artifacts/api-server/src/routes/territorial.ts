import { Router, type IRouter } from "express";
import { db, communesTable } from "@workspace/db";
import { eq, sql } from "drizzle-orm";
import {
  GetRegionsResponse,
  GetDepartementsQueryParams,
  GetDepartementsResponse,
  GetCommunesQueryParams,
  GetCommunesResponse,
} from "@workspace/api-zod";

const router: IRouter = Router();

router.get("/regions", async (_req, res): Promise<void> => {
  const rows = await db
    .selectDistinct({ nom: communesTable.regionNom, code: communesTable.region })
    .from(communesTable)
    .orderBy(communesTable.regionNom);

  const data = GetRegionsResponse.parse({ regions: rows });
  res.json(data);
});

router.get("/departements", async (req, res): Promise<void> => {
  const query = GetDepartementsQueryParams.safeParse(req.query);
  if (!query.success) {
    res.status(400).json({ error: "invalid_params", message: query.error.message });
    return;
  }

  const rows = await db
    .selectDistinct({
      nom: communesTable.departementNom,
      code: communesTable.departement,
      region: communesTable.region,
    })
    .from(communesTable)
    .where(eq(communesTable.region, query.data.region))
    .orderBy(communesTable.departementNom);

  const data = GetDepartementsResponse.parse({ departements: rows });
  res.json(data);
});

router.get("/communes", async (req, res): Promise<void> => {
  const query = GetCommunesQueryParams.safeParse(req.query);
  if (!query.success) {
    res.status(400).json({ error: "invalid_params", message: query.error.message });
    return;
  }

  const rows = await db
    .select({
      nom: communesTable.nom,
      codePostal: communesTable.codePostal,
      departement: communesTable.departement,
      lat: communesTable.lat,
      lng: communesTable.lng,
    })
    .from(communesTable)
    .where(eq(communesTable.departement, query.data.departement))
    .orderBy(communesTable.nom);

  const data = GetCommunesResponse.parse({ communes: rows });
  res.json(data);
});

export default router;
