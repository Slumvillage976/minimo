const BASE = (import.meta.env.BASE_URL ?? '/').replace(/\/$/, '');

export interface SavedStop {
  name: string;
  postalCode: string;
  lat: number;
  lng: number;
  order: number;
}

export interface TourDepot {
  name: string;
  postalCode: string;
  lat: number;
  lng: number;
}

export interface TourEndPoint {
  type: 'depot' | 'other';
  name: string;
  postalCode: string;
  lat: number;
  lng: number;
}

export async function saveTourToApi(payload: {
  name: string;
  mode: string;
  stops: SavedStop[];
  totalDistance: number;
  stopCount?: number;
  region?: string;
  department?: string;
  depot?: TourDepot | null;
  endPoint?: TourEndPoint | null;
}): Promise<unknown> {
  const res = await fetch(`${BASE}/api/tours`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...payload,
      stopCount: payload.stopCount ?? payload.stops.length,
    }),
  });
  if (!res.ok) throw new Error('Erreur lors de la sauvegarde');
  return res.json();
}
