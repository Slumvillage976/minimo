import { pgTable, text, serial, real, integer, jsonb, timestamp } from "drizzle-orm/pg-core";

export interface SavedStop {
  name: string;
  postalCode: string;
  lat: number;
  lng: number;
  order: number;
}

export const savedToursTable = pgTable("saved_tours", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  mode: text("mode").notNull(),
  stops: jsonb("stops").$type<SavedStop[]>().notNull().default([]),
  totalDistance: real("total_distance").notNull().default(0),
  stopCount: integer("stop_count").notNull().default(0),
  region: text("region"),
  department: text("department"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type SavedTour = typeof savedToursTable.$inferSelect;
export type InsertSavedTour = typeof savedToursTable.$inferInsert;
