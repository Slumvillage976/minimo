import { db, communesTable } from "@workspace/db";
import { and, eq, inArray } from "drizzle-orm";

// ── Nominatim rate-limit guard ────────────────────────────────────────────────
// Nominatim ToS: max 1 request/second from a single IP.
let lastNominatimCall = 0;
async function nominatimDelay() {
  const now = Date.now();
  const wait = 1100 - (now - lastNominatimCall);
  if (wait > 0) await new Promise(r => setTimeout(r, wait));
  lastNominatimCall = Date.now();
}

// ── Geocode a single commune's mairie via Nominatim ──────────────────────────
async function fetchMaireCoords(nom: string, codePostal: string): Promise<{ lat: number; lng: number } | null> {
  await nominatimDelay();

  // Structured search: amenity=townhall within the commune
  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.searchParams.set("q", `mairie ${nom} ${codePostal}`);
  url.searchParams.set("countrycodes", "fr");
  url.searchParams.set("format", "json");
  url.searchParams.set("limit", "1");
  url.searchParams.set("addressdetails", "0");

  try {
    const res = await fetch(url.toString(), {
      headers: { "User-Agent": "Minimo-Logistics-App/1.0 (contact@minimo.app)" },
    });
    if (!res.ok) return null;
    const data = await res.json() as Array<{ lat: string; lon: string }>;
    if (!data.length) return null;
    return { lat: parseFloat(data[0].lat), lng: parseFloat(data[0].lon) };
  } catch {
    return null;
  }
}

// ── Enrich a list of communes with mairie coords ──────────────────────────────
// Called after route generation. Looks up which communes already have
// mairie coords and fetches Nominatim for the rest.
// Non-blocking: the caller should not await this for route generation.
export async function enrichMairies(
  communes: Array<{ nom: string; codePostal: string }>
): Promise<void> {
  for (const { nom, codePostal } of communes) {
    // Check DB for existing mairie coords
    const existing = await db
      .select({ maireLat: communesTable.maireLat, maireLng: communesTable.maireLng })
      .from(communesTable)
      .where(and(eq(communesTable.nom, nom), eq(communesTable.codePostal, codePostal)))
      .limit(1);

    const row = existing[0];
    if (!row || (row.maireLat != null && row.maireLng != null)) continue;

    // Fetch from Nominatim (rate-limited)
    const coords = await fetchMaireCoords(nom, codePostal);
    if (!coords) continue;

    // Store in DB
    await db
      .update(communesTable)
      .set({ maireLat: coords.lat, maireLng: coords.lng })
      .where(and(eq(communesTable.nom, nom), eq(communesTable.codePostal, codePostal)));
  }
}

// ── Fetch mairie coords for a list of communes (for routing) ─────────────────
// Returns a map: `${codePostal}:${nom}` → {maireLat, maireLng}
export async function getMaireCoords(
  communes: Array<{ nom: string; codePostal: string }>
): Promise<Map<string, { maireLat: number; maireLng: number }>> {
  const result = new Map<string, { maireLat: number; maireLng: number }>();
  if (!communes.length) return result;

  const rows = await db
    .select({ nom: communesTable.nom, codePostal: communesTable.codePostal, maireLat: communesTable.maireLat, maireLng: communesTable.maireLng })
    .from(communesTable)
    .where(
      // Fetch by postal codes (small set) and filter by nom in JS below
      inArray(communesTable.codePostal, communes.map(c => c.codePostal))
    );

  for (const row of rows) {
    if (row.maireLat == null || row.maireLng == null) continue;
    const key = `${row.codePostal}:${row.nom}`;
    if (communes.some(c => c.codePostal === row.codePostal && c.nom === row.nom)) {
      result.set(key, { maireLat: row.maireLat, maireLng: row.maireLng });
    }
  }
  return result;
}
