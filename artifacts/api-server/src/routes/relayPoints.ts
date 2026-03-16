import { Router } from "express";

const router = Router();

// ╔══════════════════════════════════════════════════════════════════════════════╗
// ║  SOURCE TEMPORAIRE : OpenStreetMap / Overpass API (données communautaires)  ║
// ║                                                                              ║
// ║  REMPLACEMENT par APIs officielles — mode opératoire :                       ║
// ║                                                                              ║
// ║  1. Mondial Relay                                                            ║
// ║     Endpoint : https://api.mondialrelay.com/Web_Services.asmx               ║
// ║     Auth     : Enseigne + Code_MR_Emet + clé HMAC-MD5                       ║
// ║     Méthode  : WSI2_RecherchePointRelais (SOAP ou REST JSON)                 ║
// ║     → Remplacer fetchFromOverpass() par fetchMondialRelay()                  ║
// ║                                                                              ║
// ║  2. Relais Colis                                                             ║
// ║     Endpoint : https://www.relaiscolis.com/api/v1/relais/search              ║
// ║     Auth     : Bearer token partenaire (en-tête Authorization)               ║
// ║     → Remplacer fetchFromOverpass() par fetchRelaisColis()                   ║
// ║                                                                              ║
// ║  3. Pickup / DPD                                                             ║
// ║     Endpoint : https://pickup-widget.dpd.fr/api/parcelshops                 ║
// ║     Auth     : API key partenaire                                            ║
// ║     → Remplacer fetchFromOverpass() par fetchPickup()                        ║
// ║                                                                              ║
// ║  Dans le handler GET /relay-points ci-dessous, swap la ligne :              ║
// ║    const points = await fetchFromOverpass(...)                               ║
// ║  par :                                                                       ║
// ║    const points = await fetchMondialRelay(...) + fetchRelaisColis(...)       ║
// ║                                                                              ║
// ║  Les interfaces RelayPoint et NETWORK_IDS restent inchangées.               ║
// ╚══════════════════════════════════════════════════════════════════════════════╝

export interface RelayPoint {
  id: string;
  name: string;
  operator: string;
  network: NetworkId;
  lat: number;
  lng: number;
  address?: string;
  city?: string;
  postcode?: string;
}

export type NetworkId =
  | "mondial-relay"
  | "relais-colis"
  | "pickup"
  | "chronopost"
  | "laposte"
  | "amazon"
  | "other";

function detectNetwork(operator = "", brand = ""): NetworkId {
  const s = `${operator} ${brand}`.toLowerCase();
  if (s.includes("mondial relay") || s.includes("mondial_relay")) return "mondial-relay";
  if (s.includes("relais colis") || s.includes("relais_colis")) return "relais-colis";
  if (s.includes("pickup") || s.includes("dpd")) return "pickup";
  if (s.includes("chronopost")) return "chronopost";
  if (s.includes("la poste") || s.includes("laposte") || s.includes("colissimo")) return "laposte";
  if (s.includes("amazon")) return "amazon";
  return "other";
}

// ── Overpass fetcher (source temporaire) ─────────────────────────────────────
async function fetchFromOverpass(
  south: number,
  west: number,
  north: number,
  east: number
): Promise<RelayPoint[]> {
  const bbox = `${south},${west},${north},${east}`;
  const query = `
[out:json][timeout:25];
(
  node["shop"="parcel_locker"](${bbox});
  node["amenity"="parcel_locker"](${bbox});
  node["parcel_pickup"="yes"](${bbox});
  node["operator"~"Mondial Relay|Relais Colis|Pickup|DPD|Chronopost|Colissimo|La Poste|Amazon Locker|Kiala",i](${bbox});
);
out body;`.trim();

  const res = await fetch("https://overpass-api.de/api/interpreter", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: `data=${encodeURIComponent(query)}`,
    signal: AbortSignal.timeout(28_000),
  });
  if (!res.ok) throw new Error(`Overpass HTTP ${res.status}`);

  const data = await res.json() as {
    elements: Array<{ id: number; lat: number; lon: number; tags?: Record<string, string> }>;
  };

  const seen = new Set<string>();
  const points: RelayPoint[] = [];

  for (const el of data.elements) {
    if (!el.lat || !el.lon) continue;
    const key = `${el.lat.toFixed(4)},${el.lon.toFixed(4)}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const tags = el.tags ?? {};
    const operator = tags["operator"] ?? tags["brand"] ?? "";
    const brand = tags["brand"] ?? "";

    points.push({
      id: String(el.id),
      name: tags["name"] ?? (operator || "Point Relais"),
      operator,
      network: detectNetwork(operator, brand),
      lat: el.lat,
      lng: el.lon,
      address: tags["addr:street"]
        ? `${tags["addr:housenumber"] ?? ""} ${tags["addr:street"]}`.trim()
        : undefined,
      city: tags["addr:city"],
      postcode: tags["addr:postcode"],
    });
  }

  return points;
}

// ── GET /api/relay-points ─────────────────────────────────────────────────────
router.get("/relay-points", async (req, res): Promise<void> => {
  const { south, west, north, east } = req.query as Record<string, string>;
  if (!south || !west || !north || !east) {
    res.status(400).json({ error: "invalid_params", message: "Paramètres bbox requis." });
    return;
  }

  const s = parseFloat(south);
  const w = parseFloat(west);
  const n = parseFloat(north);
  const e = parseFloat(east);

  // Guard: refuse overly large bounding boxes (performance)
  if (n - s > 3 || e - w > 5) {
    res.json({ points: [], source: "osm", info: "Zoom plus près pour charger les points relais." });
    return;
  }

  try {
    // ── POINT DE REMPLACEMENT ── swap fetchFromOverpass() par les APIs officielles ici
    const points = await fetchFromOverpass(s, w, n, e);
    res.json({ points, source: "osm" });
  } catch (err) {
    console.error("Relay points error:", err);
    res.status(502).json({ error: "upstream_error", message: "Impossible de récupérer les points relais." });
  }
});

export default router;
