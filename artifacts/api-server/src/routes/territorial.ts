import { Router, type IRouter } from "express";
import { db, communesTable } from "@workspace/db";
import { eq, sql, ilike, or } from "drizzle-orm";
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

router.get("/search-communes", async (req, res): Promise<void> => {
  const q = req.query.q as string | undefined;
  if (!q || q.trim().length < 2) {
    res.status(400).json({ error: "invalid_params", message: "Query must be at least 2 characters" });
    return;
  }

  const term = q.trim();
  const rows = await db
    .select({
      nom: communesTable.nom,
      codePostal: communesTable.codePostal,
      departement: communesTable.departement,
      region: communesTable.region,
      lat: communesTable.lat,
      lng: communesTable.lng,
    })
    .from(communesTable)
    .where(
      or(
        ilike(communesTable.nom, `%${term}%`),
        ilike(communesTable.codePostal, `${term}%`)
      )
    )
    .orderBy(communesTable.nom)
    .limit(Math.min(Number(req.query.limit) || 20, 50));

  res.json({ communes: rows });
});

export default router;
