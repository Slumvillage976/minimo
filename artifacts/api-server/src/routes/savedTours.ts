import { Router, type IRouter } from "express";
import { db, savedToursTable } from "@workspace/db";
import { eq, desc, asc, sql } from "drizzle-orm";

const router: IRouter = Router();

// GET /api/tours — list all saved tours (sorted by created_at desc by default)
router.get("/tours", async (req, res): Promise<void> => {
  const { sort = "date_desc" } = req.query as { sort?: string };

  const orderBy =
    sort === "name_asc" ? asc(savedToursTable.name) :
    sort === "name_desc" ? desc(savedToursTable.name) :
    sort === "distance_asc" ? asc(savedToursTable.totalDistance) :
    sort === "distance_desc" ? desc(savedToursTable.totalDistance) :
    sort === "stops_asc" ? asc(savedToursTable.stopCount) :
    sort === "stops_desc" ? desc(savedToursTable.stopCount) :
    sort === "date_asc" ? asc(savedToursTable.createdAt) :
    desc(savedToursTable.createdAt);

  const tours = await db.select().from(savedToursTable).orderBy(orderBy);
  res.json(tours);
});

// POST /api/tours — save a new tour
router.post("/tours", async (req, res): Promise<void> => {
  const { name, mode, stops, totalDistance, stopCount, region, department, depot, endPoint } = req.body;

  if (!name?.trim() || !mode || !Array.isArray(stops)) {
    res.status(400).json({ error: "invalid_params", message: "Paramètres manquants." });
    return;
  }

  const [tour] = await db.insert(savedToursTable).values({
    name: name.trim(),
    mode,
    stops,
    totalDistance: totalDistance ?? 0,
    stopCount: stopCount ?? stops.length,
    region: region ?? null,
    department: department ?? null,
    depot: depot ?? null,
    endPoint: endPoint ?? null,
  }).returning();

  res.status(201).json(tour);
});

// PUT /api/tours/:id — rename or full update (stops + distance)
router.put("/tours/:id", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id, 10);
  const { name, stops, totalDistance, stopCount, depot, endPoint } = req.body;

  if (!name?.trim()) {
    res.status(400).json({ error: "invalid_params", message: "Nom manquant." });
    return;
  }

  const [tour] = await db
    .update(savedToursTable)
    .set(
      Array.isArray(stops)
        ? { name: name.trim(), stops, totalDistance: totalDistance ?? 0, stopCount: stopCount ?? stops.length, depot: depot ?? null, endPoint: endPoint ?? null, updatedAt: sql`NOW()` }
        : endPoint !== undefined
          ? { name: name.trim(), endPoint: endPoint ?? null, updatedAt: sql`NOW()` }
          : { name: name.trim(), updatedAt: sql`NOW()` }
    )
    .where(eq(savedToursTable.id, id))
    .returning();

  if (!tour) {
    res.status(404).json({ error: "not_found", message: "Tournée introuvable." });
    return;
  }

  res.json(tour);
});

// DELETE /api/tours/:id
router.delete("/tours/:id", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id, 10);

  const [deleted] = await db
    .delete(savedToursTable)
    .where(eq(savedToursTable.id, id))
    .returning();

  if (!deleted) {
    res.status(404).json({ error: "not_found", message: "Tournée introuvable." });
    return;
  }

  res.json({ success: true });
});

export default router;
