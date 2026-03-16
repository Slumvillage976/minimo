import { pgTable, text, serial, real, index } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const communesTable = pgTable("communes", {
  id: serial("id").primaryKey(),
  nom: text("nom").notNull(),
  codePostal: text("code_postal").notNull(),
  departement: text("departement").notNull(),
  departementNom: text("departement_nom").notNull(),
  region: text("region").notNull(),
  regionNom: text("region_nom").notNull(),
  lat: real("lat").notNull(),
  lng: real("lng").notNull(),
  // Mairie (town hall) coordinates — fetched lazily from Nominatim/OSM
  // Used as precise road-accessible routing waypoints instead of centroid
  maireLat: real("mairie_lat"),
  maireLng: real("mairie_lng"),
}, (table) => [
  index("communes_departement_idx").on(table.departement),
  index("communes_region_idx").on(table.region),
]);

export const insertCommuneSchema = createInsertSchema(communesTable).omit({ id: true });
export type InsertCommune = z.infer<typeof insertCommuneSchema>;
export type Commune = typeof communesTable.$inferSelect;
