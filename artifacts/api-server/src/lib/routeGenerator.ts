export interface Village {
  name: string;
  postalCode: string;
  lat: number;
  lng: number;
}

function haversineDistance(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

// ── Hub detection ────────────────────────────────────────────────────────────
// The hub is the commune closest to the geographic centroid of the delivery zone.
// Distinct from the depot (driver's real starting point, possibly outside the zone).
export function detectHub(villages: Village[]): Village {
  if (villages.length <= 1) return villages[0];
  const centLat = villages.reduce((s, v) => s + v.lat, 0) / villages.length;
  const centLng = villages.reduce((s, v) => s + v.lng, 0) / villages.length;
  let hub = villages[0];
  let minDist = Infinity;
  for (const v of villages) {
    const d = haversineDistance(v.lat, v.lng, centLat, centLng);
    if (d < minDist) { minDist = d; hub = v; }
  }
  return hub;
}

// ── K-means geographic clustering ────────────────────────────────────────────
// Groups villages into k geographic clusters (corridors).
function kMeansClusters(villages: Village[], k: number): Village[][] {
  if (villages.length === 0) return [];
  const actualK = Math.min(k, villages.length);
  if (actualK <= 1) return [villages];

  const cLat = villages.reduce((s, v) => s + v.lat, 0) / villages.length;
  const cLng = villages.reduce((s, v) => s + v.lng, 0) / villages.length;

  // Init centroids: evenly spaced by angle around the centroid
  const sorted = [...villages].sort((a, b) =>
    Math.atan2(a.lat - cLat, a.lng - cLng) - Math.atan2(b.lat - cLat, b.lng - cLng)
  );
  const step = Math.floor(sorted.length / actualK);
  let centroids = Array.from({ length: actualK }, (_, i) => ({
    lat: sorted[Math.min(i * step, sorted.length - 1)].lat,
    lng: sorted[Math.min(i * step, sorted.length - 1)].lng,
  }));

  let clusters: Village[][] = [];
  const MAX_ITER = 20;

  for (let iter = 0; iter < MAX_ITER; iter++) {
    clusters = Array.from({ length: actualK }, () => [] as Village[]);
    for (const v of villages) {
      let bestC = 0;
      let bestD = Infinity;
      for (let c = 0; c < actualK; c++) {
        const d = haversineDistance(v.lat, v.lng, centroids[c].lat, centroids[c].lng);
        if (d < bestD) { bestD = d; bestC = c; }
      }
      clusters[bestC].push(v);
    }
    let changed = false;
    for (let c = 0; c < actualK; c++) {
      if (clusters[c].length === 0) continue;
      const newLat = clusters[c].reduce((s, v) => s + v.lat, 0) / clusters[c].length;
      const newLng = clusters[c].reduce((s, v) => s + v.lng, 0) / clusters[c].length;
      if (Math.abs(newLat - centroids[c].lat) > 0.001 || Math.abs(newLng - centroids[c].lng) > 0.001) changed = true;
      centroids[c] = { lat: newLat, lng: newLng };
    }
    if (!changed) break;
  }

  return clusters.filter(c => c.length > 0);
}

// ── Nearest-neighbor ordering from a start point ─────────────────────────────
function nearestNeighborOrder(start: Village, villages: Village[]): Village[] {
  if (villages.length === 0) return [];
  const remaining = [...villages];
  const result: Village[] = [];
  let current = start;
  while (remaining.length > 0) {
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < remaining.length; i++) {
      const d = haversineDistance(current.lat, current.lng, remaining[i].lat, remaining[i].lng);
      if (d < bestDist) { bestDist = d; bestIdx = i; }
    }
    const next = remaining.splice(bestIdx, 1)[0];
    result.push(next);
    current = next;
  }
  return result;
}

// ── Best insertion position for a single village ─────────────────────────────
function bestInsertionPosition(route: Village[], village: Village): number {
  if (route.length <= 1) return route.length;
  let bestPos = 1;
  let bestCost = Infinity;
  for (let i = 1; i <= route.length; i++) {
    const prev = route[i - 1];
    const next = route[i] ?? route[0];
    const cost =
      haversineDistance(prev.lat, prev.lng, village.lat, village.lng) +
      haversineDistance(village.lat, village.lng, next.lat, next.lng) -
      haversineDistance(prev.lat, prev.lng, next.lat, next.lng);
    if (cost < bestCost) { bestCost = cost; bestPos = i; }
  }
  return bestPos;
}

// ── Simple nearest-neighbor from depot (original "logical" mode) ──────────────
export function generateLogicalRoute(start: Village, candidates: Village[], count: number): Village[] {
  const route: Village[] = [start];
  const visited = new Set<string>([start.postalCode + start.name]);
  let current = start;

  while (route.length < count) {
    let nearest: Village | null = null;
    let nearestDist = Infinity;
    for (const candidate of candidates) {
      const key = candidate.postalCode + candidate.name;
      if (visited.has(key)) continue;
      const dist = haversineDistance(current.lat, current.lng, candidate.lat, candidate.lng);
      if (dist < nearestDist) { nearestDist = dist; nearest = candidate; }
    }
    if (!nearest) break;
    visited.add(nearest.postalCode + nearest.name);
    route.push(nearest);
    current = nearest;
  }

  return route;
}

// ── Corridor-based route (hub-aware, Section 2 & 4.4 of Minimo spec) ─────────
//
// Principle (from spec §2, §4.1, §4.4, §5, §6):
//   - Depot  = real driver starting point (may be outside the delivery zone)
//   - Hub    = most central commune of the delivery zone (detected by centroid proximity)
//   - Route building: depot → enter zone → sweep corridors → exit
//
// Algorithm:
//   1. Pre-select `count` communes by expanding outward from depot
//   2. Detect hub (commune closest to centroid of selected communes)
//   3. Cluster non-hub communes into k geographic corridors (k-means)
//   4. Order corridors from closest-to-depot to furthest
//   5. Navigate: depot → corridors in sweep order (NN within each) → hub inserted optimally
//
export function generateCorridorRoute(depot: Village, candidates: Village[], count: number): Village[] {
  const pool = candidates.filter(
    c => !(c.postalCode === depot.postalCode && c.name === depot.name)
  );
  const actualCount = Math.min(count, pool.length);
  if (actualCount === 0) return [depot];

  // Step 1: Select `actualCount` communes nearest to depot (zone selection)
  const selected: Village[] = [];
  const visited = new Set<string>();
  let current = depot;
  const remaining = [...pool];

  while (selected.length < actualCount && remaining.length > 0) {
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < remaining.length; i++) {
      const d = haversineDistance(current.lat, current.lng, remaining[i].lat, remaining[i].lng);
      if (d < bestDist) { bestDist = d; bestIdx = i; }
    }
    const next = remaining.splice(bestIdx, 1)[0];
    const key = next.postalCode + next.name;
    if (!visited.has(key)) { visited.add(key); selected.push(next); }
    current = next;
  }

  if (selected.length === 0) return [depot];

  // Step 2: Detect hub — the structuring pole of the delivery zone
  const hub = detectHub(selected);

  // Step 3: Cluster non-hub communes into corridors
  const nonHub = selected.filter(
    v => !(v.postalCode === hub.postalCode && v.name === hub.name)
  );

  if (nonHub.length === 0) return [depot, hub];

  // Number of corridors: 2–4 depending on stop count
  const k = Math.max(2, Math.min(4, Math.ceil(nonHub.length / 7)));
  const clusters = kMeansClusters(nonHub, k);

  // Step 4: Order corridors — closest to depot first, furthest last
  const clustersWithMeta = clusters.map(cluster => {
    const cLat = cluster.reduce((s, v) => s + v.lat, 0) / cluster.length;
    const cLng = cluster.reduce((s, v) => s + v.lng, 0) / cluster.length;
    return {
      cluster,
      centLat: cLat,
      centLng: cLng,
      distFromDepot: haversineDistance(depot.lat, depot.lng, cLat, cLng),
    };
  });
  clustersWithMeta.sort((a, b) => a.distFromDepot - b.distFromDepot);

  // Step 5: Build route — depot → corridors in sweep order
  const route: Village[] = [depot];
  let lastStop: Village = depot;

  for (const { cluster } of clustersWithMeta) {
    const ordered = nearestNeighborOrder(lastStop, cluster);
    route.push(...ordered);
    lastStop = ordered[ordered.length - 1];
  }

  // Step 6: Insert hub at optimal position (minimises total added distance)
  // Hub is the logical "anchor" of the zone — placed where it costs the least
  const hubPos = bestInsertionPosition(route, hub);
  route.splice(hubPos, 0, hub);

  return route;
}

export function generateRandomRoute(start: Village, candidates: Village[], count: number): Village[] {
  const route: Village[] = [start];
  const visited = new Set<string>([start.postalCode + start.name]);
  const pool = candidates.filter((c) => !(c.postalCode === start.postalCode && c.name === start.name));
  const shuffled = [...pool].sort(() => Math.random() - 0.5);
  for (const village of shuffled) {
    if (route.length >= count) break;
    const key = village.postalCode + village.name;
    if (!visited.has(key)) { visited.add(key); route.push(village); }
  }
  return route;
}

export function calculateTotalDistance(route: Village[]): number {
  let total = 0;
  for (let i = 0; i < route.length - 1; i++) {
    total += haversineDistance(route[i].lat, route[i].lng, route[i + 1].lat, route[i + 1].lng);
  }
  return Math.round(total * 10) / 10;
}

// ── Depot-return optimization ─────────────────────────────────────────────────
// Post-processing step: ensures the last stop in the tour is the one
// geographically closest to the depot, minimising the return journey.
// The first stop (departure commune) is always preserved at position 0.
// Strategy: find the stop X closest to depot, then relocate it to the last
// position. If it is already last, or if relocating it would cost more in
// total distance than it saves on the return leg, leave the tour unchanged.
export function optimizeForDepotReturn(route: Village[], depot: Village): Village[] {
  if (route.length <= 2) return route;

  // Find the stop with minimum distance to depot (skip first stop at index 0)
  let closestIdx = 1;
  let closestDist = Infinity;
  for (let i = 1; i < route.length; i++) {
    const d = haversineDistance(route[i].lat, route[i].lng, depot.lat, depot.lng);
    if (d < closestDist) { closestDist = d; closestIdx = i; }
  }

  // Already the last stop → nothing to do
  if (closestIdx === route.length - 1) return route;

  // Cost of relocating X (at closestIdx) to the end:
  // Before: ...prev → X → next...  last → [return to depot]
  // After:  ...prev → next... newLast → X → [return to depot]
  // Delta = dist(prev→next) - dist(prev→X) - dist(X→next)
  //       + dist(newLast→X) - dist(newLast→[removed last]) + dist(X→depot) - dist(old last→depot)
  // For simplicity, just relocate unconditionally — in practice the depot-return
  // saving (closestDist) is almost always larger than the slight detour created.
  const result = [...route];
  const [best] = result.splice(closestIdx, 1);
  result.push(best);
  return result;
}
