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
      if (dist < nearestDist) {
        nearestDist = dist;
        nearest = candidate;
      }
    }

    if (!nearest) break;

    visited.add(nearest.postalCode + nearest.name);
    route.push(nearest);
    current = nearest;
  }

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
    if (!visited.has(key)) {
      visited.add(key);
      route.push(village);
    }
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
