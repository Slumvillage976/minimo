import { useEffect, useMemo, useState, useCallback, useRef } from 'react';
import { MapContainer, TileLayer, Marker, Polyline, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { VillageStop, CorrectedStop } from '@workspace/api-client-react/src/generated/api.schemas';
import { useSearchCommunes } from '@workspace/api-client-react';
import { Maximize2, ZoomIn, ZoomOut, Search, X, Loader2, MapPin, ArrowLeft, Package, ChevronDown, ChevronUp, Map as MapIconLucide } from 'lucide-react';
import { cn } from '@/lib/utils';

const BASE = (import.meta.env.BASE_URL ?? '/').replace(/\/$/, '');

/** Guard: returns true only if lat & lng are finite numbers (no NaN/null/undefined). */
const validCoord = (lat: unknown, lng: unknown): boolean =>
  typeof lat === 'number' && isFinite(lat) &&
  typeof lng === 'number' && isFinite(lng);

// ── Relay point types ─────────────────────────────────────────────────────────
interface RelayPointData {
  id: string;
  name: string;
  operator: string;
  network: string;
  lat: number;
  lng: number;
  address?: string;
  city?: string;
  postcode?: string;
}

const RELAY_NETWORKS: Record<string, { bg: string; text: string; border: string; label: string; short: string }> = {
  'mondial-relay': { bg: '#FF6B35', text: '#fff', border: '#c94e1e', label: 'Mondial Relay', short: 'MR' },
  'relais-colis':  { bg: '#1565C0', text: '#fff', border: '#0d47a1', label: 'Relais Colis',  short: 'RC' },
  'pickup':        { bg: '#C62828', text: '#fff', border: '#8e0000', label: 'Pickup / DPD',  short: 'PU' },
  'chronopost':    { bg: '#6A1B9A', text: '#fff', border: '#4a148c', label: 'Chronopost',    short: 'CP' },
  'laposte':       { bg: '#F9A825', text: '#000', border: '#c17900', label: 'La Poste',      short: 'LP' },
  'amazon':        { bg: '#FF9900', text: '#000', border: '#c97600', label: 'Amazon',        short: 'AZ' },
  'other':         { bg: '#546E7A', text: '#fff', border: '#37474f', label: 'Autre',         short: 'R'  },
};

function createRelayIcon(network: string, selected = false): L.DivIcon {
  const n = RELAY_NETWORKS[network] ?? RELAY_NETWORKS.other;
  const size = selected ? 24 : 18;
  return L.divIcon({
    className: '',
    html: `<div style="
      width:${size}px; height:${size}px;
      background:${n.bg}; color:${n.text};
      border:2px solid ${selected ? '#fff' : n.border};
      border-radius:4px;
      display:flex; align-items:center; justify-content:center;
      font-weight:800; font-size:${size > 20 ? '9px' : '7px'};
      box-shadow:0 2px 8px rgba(0,0,0,${selected ? '0.5' : '0.28'});
      cursor:pointer;
      letter-spacing:-0.5px;
      ${selected ? 'outline:3px solid rgba(255,255,255,0.5);outline-offset:1px;' : ''}
    ">${n.short}</div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

// ── Relay layer (self-contained inside MapContainer) ─────────────────────────
function RelayLayer() {
  const map = useMap();
  const [enabled, setEnabled] = useState(false);
  const [relays, setRelays] = useState<RelayPointData[]>([]);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<RelayPointData | null>(null);
  const [tooWide, setTooWide] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const fetchRelays = useCallback(async () => {
    const b = map.getBounds();
    const s = b.getSouth(), w = b.getWest(), n = b.getNorth(), e = b.getEast();
    if (n - s > 3 || e - w > 5) { setTooWide(true); setRelays([]); return; }
    setTooWide(false);
    setLoading(true);
    try {
      const params = new URLSearchParams({ south: String(s), west: String(w), north: String(n), east: String(e) });
      const res = await fetch(`${BASE}/api/relay-points?${params}`);
      if (res.ok) { const data = await res.json(); setRelays(data.points ?? []); }
    } finally { setLoading(false); }
  }, [map]);

  useMapEvents({
    moveend: () => {
      if (!enabled) return;
      if (debounceRef.current) clearTimeout(debounceRef.current);
      debounceRef.current = setTimeout(fetchRelays, 700);
    },
    zoomend: () => {
      if (!enabled) return;
      if (debounceRef.current) clearTimeout(debounceRef.current);
      debounceRef.current = setTimeout(fetchRelays, 700);
    },
  });

  useEffect(() => {
    if (enabled) { fetchRelays(); }
    else { setRelays([]); setSelected(null); setTooWide(false); }
  }, [enabled]);

  const networkGroups = useMemo(() => {
    const g: Record<string, number> = {};
    relays.forEach(r => { g[r.network] = (g[r.network] ?? 0) + 1; });
    return g;
  }, [relays]);

  return (
    <>
      {/* Relay markers */}
      {enabled && relays.filter(r => validCoord(r.lat, r.lng)).map(r => (
        <Marker
          key={r.id}
          position={[r.lat, r.lng]}
          icon={createRelayIcon(r.network, selected?.id === r.id)}
          eventHandlers={{
            click: () => setSelected(prev => prev?.id === r.id ? null : r),
            mouseover: e => e.target.setZIndexOffset(200),
            mouseout: e => e.target.setZIndexOffset(0),
          }}
          zIndexOffset={selected?.id === r.id ? 300 : 10}
        />
      ))}

      {/* Toggle button — positioned in top-right below zoom controls */}
      <div className="absolute top-[72px] left-3 z-[1000] flex flex-col gap-1.5">
        <button
          onClick={() => setEnabled(e => !e)}
          title={enabled ? 'Masquer les points relais' : 'Afficher les points relais'}
          className={cn(
            "w-9 h-9 rounded-lg shadow-md border flex items-center justify-center transition-all",
            enabled
              ? "bg-orange-500 border-orange-600 text-white shadow-orange-200"
              : "bg-white border-gray-200 text-gray-600 hover:text-orange-500 hover:border-orange-300 hover:bg-orange-50"
          )}
        >
          {loading
            ? <Loader2 className="w-4 h-4 animate-spin" />
            : <Package className="w-4 h-4" />}
        </button>
      </div>

      {/* Legend + relay count — shown when enabled */}
      {enabled && (
        <div className="absolute bottom-16 left-3 z-[1000] bg-white/95 backdrop-blur-sm rounded-xl shadow-lg border border-gray-100 px-3 py-2.5 max-w-[180px]">
          <div className="flex items-center gap-1.5 mb-2 border-b border-gray-100 pb-1.5">
            <Package className="w-3 h-3 text-orange-500 shrink-0" />
            <span className="text-[11px] font-bold text-gray-700">Points relais</span>
            {tooWide
              ? <span className="text-[9px] text-amber-600 ml-auto">Zoom +</span>
              : <span className="text-[9px] text-gray-400 ml-auto">{relays.length}</span>}
          </div>
          {tooWide ? (
            <p className="text-[10px] text-amber-600 leading-tight">Zoomez pour voir les points relais</p>
          ) : (
            <div className="flex flex-col gap-1">
              {Object.entries(RELAY_NETWORKS)
                .filter(([k]) => k !== 'other' || networkGroups['other'] > 0)
                .map(([k, v]) => {
                  const count = networkGroups[k] ?? 0;
                  if (count === 0 && k !== 'other') return null;
                  return (
                    <div key={k} className="flex items-center gap-1.5">
                      <div
                        style={{ background: v.bg, color: v.text, border: `1.5px solid ${v.border}` }}
                        className="w-4 h-4 rounded-sm flex items-center justify-center text-[7px] font-bold shrink-0">
                        {v.short}
                      </div>
                      <span className="text-[10px] text-gray-600 flex-1 truncate">{v.label}</span>
                      <span className="text-[10px] font-bold text-gray-400">{count}</span>
                    </div>
                  );
                })}
            </div>
          )}
          <p className="text-[9px] text-gray-300 mt-2 leading-tight">Source: OpenStreetMap</p>
        </div>
      )}

      {/* Selected relay popup */}
      {selected && (
        <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-[1001] w-[240px] bg-white rounded-2xl shadow-2xl border border-gray-100 overflow-hidden">
          <div className="h-1 w-full" style={{ background: RELAY_NETWORKS[selected.network]?.bg ?? '#546E7A' }} />
          <div className="p-3.5">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg flex items-center justify-center text-[11px] font-bold shrink-0"
                  style={{ background: RELAY_NETWORKS[selected.network]?.bg, color: RELAY_NETWORKS[selected.network]?.text }}>
                  {RELAY_NETWORKS[selected.network]?.short ?? 'R'}
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-gray-900 leading-tight truncate">{selected.name}</p>
                  <p className="text-[11px] text-gray-400 mt-0.5">{RELAY_NETWORKS[selected.network]?.label ?? 'Point Relais'}</p>
                </div>
              </div>
              <button onClick={() => setSelected(null)}
                className="text-gray-300 hover:text-gray-600 transition-colors p-0.5 rounded shrink-0">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            {(selected.address || selected.city) && (
              <div className="mt-2.5 flex items-start gap-1.5 text-xs text-gray-500">
                <MapPin className="w-3 h-3 mt-0.5 shrink-0 text-gray-300" />
                <span className="leading-snug">
                  {[selected.address, selected.postcode, selected.city].filter(Boolean).join(' · ')}
                </span>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}

export interface SelectedMapCommune {
  nom: string;
  codePostal: string;
  departement: string;
  region: string;
  lat: number;
  lng: number;
}

export interface TourInfo {
  name: string;
  totalDistance: number;
  mode: 'auto' | 'manual' | 'corrected' | 'generated';
}

export interface TourEndPoint {
  type: 'depot' | 'other';
  name: string;
  postalCode: string;
  lat: number;
  lng: number;
}

interface MapPanelProps {
  villages?: VillageStop[];
  correctedStops?: CorrectedStop[];
  onCommuneSelect?: (commune: SelectedMapCommune) => void;
  tourInfo?: TourInfo;
  correctedTourInfo?: TourInfo;
  endPoint?: TourEndPoint | null;
  departurePoint?: { lat: number; lng: number; name: string } | null;
  departureRoadType?: 'autoroute' | 'nationale' | 'departementale';
}

// Haversine distance in km
function haversineKm(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const R = 6371;
  const dLat = ((bLat - aLat) * Math.PI) / 180;
  const dLng = ((bLng - aLng) * Math.PI) / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos((aLat * Math.PI) / 180) * Math.cos((bLat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return Math.round(R * 2 * Math.asin(Math.sqrt(a)) * 10) / 10;
}

// ── Curved arc for return-to-depot ──────────────────────────────────────────
function curvedArcPoints(
  from: [number, number],
  to: [number, number],
  steps = 24,
  curvature = 0.3,
): [number, number][] {
  const [lat1, lng1] = from;
  const [lat2, lng2] = to;
  // Guard: if coords are invalid or identical, return straight line
  if (!isFinite(lat1) || !isFinite(lng1) || !isFinite(lat2) || !isFinite(lng2)) return [];
  const dLat = lat2 - lat1;
  const dLng = lng2 - lng1;
  const dist = Math.sqrt(dLat ** 2 + dLng ** 2);
  // If same point or too close, return just two identical points (straight line)
  if (dist < 1e-10) return [[lat1, lng1], [lat2, lng2]];
  // Midpoint
  const midLat = (lat1 + lat2) / 2;
  const midLng = (lng1 + lng2) / 2;
  const offset = dist * curvature;
  // Control point: perpendicular from midpoint
  const ctrlLat = midLat - (dLng / dist) * offset;
  const ctrlLng = midLng + (dLat / dist) * offset;
  // Quadratic Bézier
  const pts: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const lat = (1 - t) ** 2 * lat1 + 2 * (1 - t) * t * ctrlLat + t ** 2 * lat2;
    const lng = (1 - t) ** 2 * lng1 + 2 * (1 - t) * t * ctrlLng + t ** 2 * lng2;
    pts.push([lat, lng]);
  }
  return pts;
}

// ── OSRM road route cache ────────────────────────────────────────────────────
const osrmCache = new Map<string, [number, number][]>();
const roadLabelsCache = new Map<string, RoadLabel[]>();

// ── RoadReturnLine — fetches real road route from OSRM ───────────────────────
interface RoadReturnLineProps {
  from: [number, number];   // [lat, lng]
  to: [number, number];     // [lat, lng]
  color: string;
  isLoop: boolean;
  endPointType: 'depot' | 'other';
}

function RoadReturnLine({ from, to, color, isLoop, endPointType }: RoadReturnLineProps) {
  const [routePts, setRoutePts] = useState<[number, number][] | null>(null);
  const [loading, setLoading] = useState(true);
  const [roadLabels, setRoadLabels] = useState<RoadLabel[]>([]);

  // Guard against NaN coords — must be checked before any arithmetic
  const coordsValid = validCoord(from[0], from[1]) && validCoord(to[0], to[1]);
  const cacheKey = coordsValid
    ? `${from[0].toFixed(5)},${from[1].toFixed(5)}-${to[0].toFixed(5)},${to[1].toFixed(5)}`
    : '';

  useEffect(() => {
    if (!coordsValid) { setLoading(false); return; }
    const cached = osrmCache.get(cacheKey);
    if (cached) {
      setRoutePts(cached);
      setRoadLabels(roadLabelsCache.get(cacheKey) ?? []);
      setLoading(false);
      return;
    }

    setLoading(true);
    const [fromLat, fromLng] = from;
    const [toLat, toLng] = to;
    const url = `https://router.project-osrm.org/route/v1/driving/${fromLng},${fromLat};${toLng},${toLat}?overview=full&geometries=geojson&steps=true`;

    fetch(url)
      .then(r => r.json())
      .then(data => {
        const route = data?.routes?.[0];
        const coords = route?.geometry?.coordinates;
        if (coords) {
          const pts: [number, number][] = coords
            .map(([lng, lat]: [number, number]) => [lat, lng] as [number, number])
            .filter(([lat, lng]: [number, number]) => isFinite(lat) && isFinite(lng));
          osrmCache.set(cacheKey, pts);
          setRoutePts(pts);
          const labels = route.legs ? extractRoadLabels(route.legs, 6) : [];
          roadLabelsCache.set(cacheKey, labels);
          setRoadLabels(labels);
        } else {
          setRoutePts(curvedArcPoints(from, to, 28, 0.28));
        }
      })
      .catch(() => {
        setRoutePts(curvedArcPoints(from, to, 28, 0.28));
      })
      .finally(() => setLoading(false));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cacheKey]);

  const endLatLng: [number, number] = to;
  const displayPts = coordsValid ? (routePts ?? curvedArcPoints(from, to, 28, 0.28)) : [];
  const opacity = loading ? 0.35 : 0.75;

  if (!coordsValid || displayPts.length === 0) return null;

  return (
    <>
      <Polyline
        positions={displayPts}
        pathOptions={{
          color,
          weight: loading ? 2 : 3,
          opacity,
          dashArray: loading ? '3 9' : undefined,
          lineCap: 'round',
          lineJoin: 'round',
        }}
      />
      {!isLoop && (
        <Marker
          position={endLatLng}
          icon={L.divIcon({
            className: '',
            html: `<div style="
              width:30px;height:30px;
              background:${color};color:#fff;
              border:2px solid #fff;border-radius:50%;
              display:flex;align-items:center;justify-content:center;
              font-size:14px;font-weight:700;
              box-shadow:0 2px 6px rgba(0,0,0,0.28);
            ">${endPointType === 'depot' ? '⌂' : '⚑'}</div>`,
            iconSize: [30, 30],
            iconAnchor: [15, 15],
          })}
        />
      )}
      {!loading && <RoadRefMarkers labels={roadLabels} />}
    </>
  );
}

// ── RoadTourLine — full tour route via OSRM multi-waypoint ──────────────────
// One single OSRM call with all stops as waypoints for efficiency & accuracy.
interface RoadTourLineProps {
  stops: Array<{ name?: string; postalCode: string; lat: number; lng: number; order: number }>;
  color: string;
}

function RoadTourLine({ stops, color }: RoadTourLineProps) {
  const [routePts, setRoutePts] = useState<[number, number][] | null>(null);
  const [loading, setLoading] = useState(true);
  const [roadLabels, setRoadLabels] = useState<RoadLabel[]>([]);

  const sorted = useMemo(
    () => [...stops].filter(s => validCoord(s.lat, s.lng)).sort((a, b) => a.order - b.order),
    [stops]
  );

  // Straight-line fallback
  const fallback = useMemo<[number, number][]>(
    () => sorted.map(s => [s.lat, s.lng]),
    [sorted]
  );

  // Stable key for this set of stops (order + postal codes)
  const stopsKey = useMemo(
    () => sorted.map(s => `${s.postalCode}:${s.name ?? ''}`).join('|'),
    [sorted]
  );

  useEffect(() => {
    if (sorted.length < 2) { setRoutePts(null); setLoading(false); return; }

    setLoading(true);

    const run = async () => {
      // 1. Try to get mairie coords for each stop from the backend
      let maireMap: Record<string, { maireLat: number; maireLng: number } | null> = {};
      try {
        const body = sorted.map(s => ({ nom: s.name ?? '', codePostal: s.postalCode }));
        const res = await fetch(`${BASE}/api/communes/mairie-coords`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
        if (res.ok) {
          const data = await res.json() as { coords: typeof maireMap };
          maireMap = data.coords;
        }
      } catch { /* ignore — fallback to centroid */ }

      // 2. Build waypoints: use mairie coords if available and valid, else centroid
      const waypoints = sorted.map(s => {
        const key = `${s.postalCode}:${s.name ?? ''}`;
        const m = maireMap[key];
        const useMairie = m && validCoord(m.maireLat, m.maireLng);
        const lng = useMairie ? m!.maireLng : s.lng;
        const lat = useMairie ? m!.maireLat : s.lat;
        return `${(lng as number).toFixed(5)},${(lat as number).toFixed(5)}`;
      });

      const cacheKey = 'tour:' + waypoints.join(';');

      const cached = osrmCache.get(cacheKey);
      if (cached) {
        setRoutePts(cached);
        setRoadLabels(roadLabelsCache.get(cacheKey) ?? []);
        setLoading(false);
        return;
      }

      // 3. Fetch OSRM route through mairie waypoints (with steps for road ref labels)
      const url = `https://router.project-osrm.org/route/v1/driving/${waypoints.join(';')}?overview=full&geometries=geojson&steps=true`;
      try {
        const r = await fetch(url);
        const data = await r.json();
        const route = data?.routes?.[0];
        const raw = route?.geometry?.coordinates;
        if (raw) {
          const pts: [number, number][] = raw
            .map(([lng, lat]: [number, number]) => [lat, lng] as [number, number])
            .filter(([lat, lng]: [number, number]) => isFinite(lat) && isFinite(lng));
          osrmCache.set(cacheKey, pts);
          setRoutePts(pts);
          const labels = route.legs ? extractRoadLabels(route.legs, 10) : [];
          roadLabelsCache.set(cacheKey, labels);
          setRoadLabels(labels);
        } else {
          setRoutePts(fallback);
          setRoadLabels([]);
        }
      } catch {
        setRoutePts(fallback);
        setRoadLabels([]);
      } finally {
        setLoading(false);
      }
    };

    run();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stopsKey]);

  const displayPts = routePts ?? fallback;

  return (
    <>
      <Polyline
        positions={displayPts}
        pathOptions={{
          color,
          weight: loading ? 2 : 3,
          opacity: loading ? 0.35 : 0.65,
          dashArray: loading ? '4 8' : undefined,
          lineJoin: 'round',
          lineCap: 'round',
        }}
      />
      {!loading && <RoadRefMarkers labels={roadLabels} />}
    </>
  );
}

// ── OSRM exclude param by road type ─────────────────────────────────────────
const ROAD_TYPE_EXCLUDE: Record<string, string> = {
  autoroute:      '',              // no exclusions — router may use motorways
  nationale:      'motorway',      // avoid motorways, stay on national roads
  departementale: 'motorway,trunk', // avoid motorways + trunk roads
};

const ROAD_TYPE_LABELS: Record<string, string> = {
  autoroute:      'Autoroute',
  nationale:      'Nationale',
  departementale: 'Départementale',
};
const ROAD_TYPE_CODE: Record<string, { code: string; bg: string; color: string }> = {
  autoroute:      { code: 'A', bg: '#1d4ed8', color: '#fff' },
  nationale:      { code: 'N', bg: '#dc2626', color: '#fff' },
  departementale: { code: 'D', bg: '#d97706', color: '#1a0f00' },
};

// ── Road ref badge helper ────────────────────────────────────────────────────
interface RoadLabel { pos: [number, number]; ref: string; name: string; }

function refStyle(ref: string): { bg: string; color: string } {
  const prefix = ref.trim().charAt(0).toUpperCase();
  if (prefix === 'A') return { bg: '#1d4ed8', color: '#fff' };   // Autoroute — blue
  if (prefix === 'N') return { bg: '#dc2626', color: '#fff' };   // Nationale — red
  if (prefix === 'D') return { bg: '#d97706', color: '#000' };   // Départementale — amber
  if (prefix === 'E') return { bg: '#16a34a', color: '#fff' };   // Européenne — green
  return { bg: '#475569', color: '#fff' };                        // Other — slate
}

/** Extract road ref labels from OSRM step data (all legs), capped & deduplicated. */
function extractRoadLabels(legs: Array<{ steps: Array<{ name?: string; ref?: string; geometry?: { coordinates: [number, number][] }; distance?: number }> }>, maxLabels = 8): RoadLabel[] {
  const labels: RoadLabel[] = [];
  let lastRef = '';
  for (const leg of legs) {
    for (const step of leg.steps ?? []) {
      const ref = (step.ref ?? '').trim();
      if (!ref || ref === lastRef) continue;
      const coords = step.geometry?.coordinates;
      if (!coords?.length) continue;
      const midCoord = coords[Math.floor(coords.length / 2)];
      labels.push({ pos: [midCoord[1], midCoord[0]], ref, name: step.name ?? '' });
      lastRef = ref;
      if (labels.length >= maxLabels) return labels;
    }
  }
  return labels;
}

/** Render road ref badges as Leaflet DivIcon Markers alongside a polyline. */
function RoadRefMarkers({ labels }: { labels: RoadLabel[] }) {
  return (
    <>
      {labels.filter(l => validCoord(l.pos[0], l.pos[1])).map((l, i) => {
        const style = refStyle(l.ref);
        return (
          <Marker
            key={`ref-${i}-${l.ref}`}
            position={l.pos}
            interactive={false}
            icon={L.divIcon({
              className: '',
              html: `<div style="
                display:inline-flex;align-items:center;gap:3px;
                background:${style.bg};color:${style.color};
                padding:1px 5px 1px 3px;border-radius:6px;
                font-size:9px;font-weight:900;white-space:nowrap;
                box-shadow:0 1px 3px rgba(0,0,0,0.35);
                border:1.5px solid rgba(255,255,255,0.6);
                pointer-events:none;
              ">${l.ref}</div>`,
              iconAnchor: [0, 6],
            })}
          />
        );
      })}
    </>
  );
}

// ── DepartureRouteLine — fetches OSRM route from depot to first stop ─────────
interface DepartureRouteLineProps {
  from: [number, number];   // depot [lat, lng]
  to: [number, number];     // first stop [lat, lng]
  roadType: 'autoroute' | 'nationale' | 'departementale';
  depotName: string;
  firstStopName: string;
}

function DepartureRouteLine({ from, to, roadType, depotName, firstStopName }: DepartureRouteLineProps) {
  const [routePts, setRoutePts] = useState<[number, number][] | null>(null);
  const [loading, setLoading] = useState(true);
  const [distKm, setDistKm] = useState<number | null>(null);
  const [durationMin, setDurationMin] = useState<number | null>(null);
  const [roadLabels, setRoadLabels] = useState<RoadLabel[]>([]);

  const coordsValid = validCoord(from[0], from[1]) && validCoord(to[0], to[1]);
  const exclude = ROAD_TYPE_EXCLUDE[roadType] ?? '';
  const cacheKey = coordsValid
    ? `dep:${roadType}:${from[0].toFixed(5)},${from[1].toFixed(5)}-${to[0].toFixed(5)},${to[1].toFixed(5)}`
    : '';

  useEffect(() => {
    if (!coordsValid) { setLoading(false); return; }
    const cached = osrmCache.get(cacheKey);
    if (cached) {
      setRoutePts(cached);
      setRoadLabels(roadLabelsCache.get(cacheKey) ?? []);
      setLoading(false);
      return;
    }

    setLoading(true);
    setDistKm(null);
    setDurationMin(null);
    setRoadLabels([]);
    const [fromLat, fromLng] = from;
    const [toLat, toLng] = to;
    const excludeParam = exclude ? `&exclude=${exclude}` : '';
    const url = `https://router.project-osrm.org/route/v1/driving/${fromLng},${fromLat};${toLng},${toLat}?overview=full&geometries=geojson&steps=true${excludeParam}`;

    fetch(url)
      .then(r => r.json())
      .then(data => {
        const route = data?.routes?.[0];
        const coords = route?.geometry?.coordinates;
        if (coords) {
          const pts: [number, number][] = coords
            .map(([lng, lat]: [number, number]) => [lat, lng] as [number, number])
            .filter(([lat, lng]: [number, number]) => isFinite(lat) && isFinite(lng));
          osrmCache.set(cacheKey, pts);
          setRoutePts(pts);
          if (route.distance) setDistKm(Math.round(route.distance / 100) / 10);
          if (route.duration) setDurationMin(Math.round(route.duration / 60));
          const labels = route.legs ? extractRoadLabels(route.legs, 6) : [];
          roadLabelsCache.set(cacheKey, labels);
          setRoadLabels(labels);
        } else {
          setRoutePts(curvedArcPoints(from, to, 28, 0.28));
        }
      })
      .catch(() => setRoutePts(curvedArcPoints(from, to, 28, 0.28)))
      .finally(() => setLoading(false));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cacheKey]);

  const displayPts = coordsValid ? (routePts ?? curvedArcPoints(from, to, 28, 0.28)) : [];
  const opacity = loading ? 0.4 : 0.85;
  const roadLabel = ROAD_TYPE_LABELS[roadType];
  const roadCode = ROAD_TYPE_CODE[roadType];

  if (!coordsValid || displayPts.length === 0) return null;

  return (
    <>
      {/* Departure route polyline — green dashed */}
      <Polyline
        positions={displayPts}
        pathOptions={{
          color: '#22c55e',
          weight: loading ? 2 : 3.5,
          opacity,
          dashArray: '7 5',
          lineCap: 'round',
          lineJoin: 'round',
        }}
      />
      {/* Midpoint summary badge: road type code + distance + duration */}
      {!loading && distKm !== null && displayPts.length > 2 && (() => {
        const mid = displayPts[Math.floor(displayPts.length / 2)];
        return (
          <Marker
            position={mid}
            interactive={false}
            icon={L.divIcon({
              className: '',
              html: `<div style="
                display:flex;align-items:center;gap:4px;
                background:#16a34a;color:#fff;
                padding:2px 7px 2px 4px;border-radius:10px;
                font-size:10px;font-weight:700;white-space:nowrap;
                box-shadow:0 1px 4px rgba(0,0,0,0.25);
                border:1.5px solid #fff;
              ">
                <span style="background:${roadCode.bg};color:${roadCode.color};padding:0 4px;border-radius:5px;font-size:10px;font-weight:900;line-height:16px;">${roadCode.code}</span>
                ${roadLabel} · ${distKm} km · ${durationMin} min
              </div>`,
              iconAnchor: [0, 8],
            })}
          />
        );
      })()}
      {/* Road ref badges alongside departure route */}
      {!loading && <RoadRefMarkers labels={roadLabels} />}
    </>
  );
}

const MODE_LABELS: Record<string, { label: string; color: string }> = {
  auto:       { label: 'Automatique', color: '#16a34a' },
  manual:     { label: 'Manuel',      color: '#059669' },
  corrected:  { label: 'Corrigée IA', color: '#7c3aed' },
  generated:  { label: 'Générée',     color: '#16a34a' },
};

// ── Map Legend Overlay ───────────────────────────────────────────────────────
interface LegendProps {
  villages?: VillageStop[];
  correctedStops?: CorrectedStop[];
  correctedTourInfo?: TourInfo;
  tourInfo?: TourInfo;
  endPoint?: TourEndPoint | null;
}

function MapLegendOverlay({ villages, correctedStops, correctedTourInfo, tourInfo, endPoint }: LegendProps) {
  const [open, setOpen] = useState(false);
  const hasData = (villages && villages.length > 0) || (correctedStops && correctedStops.length > 0);
  if (!hasData) return null;

  // Determine primary color based on the active mode
  const primaryColor = villages?.length
    ? (tourInfo?.mode ? (MODE_LABELS[tourInfo.mode]?.color ?? '#16a34a') : '#16a34a')
    : correctedTourInfo
    ? '#059669'
    : '#7c3aed';

  // Rebalance mode = two tours shown side by side (villages + correctedStops)
  const isRebalance = !!(villages?.length && correctedStops?.length && correctedTourInfo);

  // Line color matches the primary tour
  const lineColor = villages?.length ? '#16a34a' : correctedTourInfo ? '#059669' : '#7c3aed';

  // Marker badge helper
  const Badge = ({ label, bg, text = '#fff', size = 22 }: { label: string; bg: string; text?: string; size?: number }) => (
    <span style={{
      display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
      width: size, height: size, borderRadius: '50%',
      background: bg, color: text, fontWeight: 700, fontSize: size > 20 ? 11 : 9,
      border: '2px solid rgba(255,255,255,0.9)',
      boxShadow: '0 1px 4px rgba(0,0,0,0.22)',
      flexShrink: 0,
    }}>{label}</span>
  );

  // Dashed line helper
  const DashLine = ({ color }: { color: string }) => (
    <span style={{
      display: 'inline-block', width: 28, height: 3, borderRadius: 2,
      background: `repeating-linear-gradient(90deg, ${color} 0px, ${color} 5px, transparent 5px, transparent 9px)`,
      flexShrink: 0,
    }} />
  );

  const Row = ({ icon, label }: { icon: React.ReactNode; label: string }) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '3px 0' }}>
      <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: 28, flexShrink: 0 }}>{icon}</span>
      <span style={{ fontSize: 11, color: '#374151', fontWeight: 500, lineHeight: 1.3 }}>{label}</span>
    </div>
  );

  return (
    <div style={{
      position: 'absolute', bottom: 36, right: 8, zIndex: 800,
      display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4,
    }}>
      {/* Expanded panel */}
      {open && (
        <div style={{
          background: 'rgba(255,255,255,0.97)', borderRadius: 12,
          boxShadow: '0 4px 20px rgba(0,0,0,0.15)', border: '1px solid rgba(0,0,0,0.07)',
          padding: '10px 12px', minWidth: 170, backdropFilter: 'blur(8px)',
        }}>
          <p style={{ fontSize: 10, fontWeight: 700, color: '#6b7280', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 6, marginTop: 0 }}>
            Légende
          </p>

          {/* Tour A — villages or single corrected tour */}
          {(villages?.length || (!correctedTourInfo && correctedStops?.length)) && (
            <>
              <Row icon={<Badge label="⚑" bg={primaryColor} />} label="Départ" />
              <Row icon={<Badge label="3" bg={primaryColor} />} label="Arrêt" />
              <Row icon={<Badge label="★" bg={primaryColor} />} label="Arrivée" />
              <Row icon={<DashLine color={lineColor} />} label="Itinéraire" />
            </>
          )}

          {/* Corrected / IA tour (when not rebalance) */}
          {correctedStops?.length && !correctedTourInfo && (
            <>
              <Row icon={<Badge label="⚑" bg="#7c3aed" />} label="Départ IA" />
              <Row icon={<Badge label="3" bg="#7c3aed" />} label="Arrêt corrigé" />
              <Row icon={<Badge label="★" bg="#7c3aed" />} label="Arrivée IA" />
              <Row icon={<DashLine color="#7c3aed" />} label="Itinéraire IA" />
            </>
          )}

          {/* Rebalance mode — second tour */}
          {isRebalance && correctedStops?.length && (
            <>
              <div style={{ height: 1, background: '#e5e7eb', margin: '5px 0' }} />
              <Row icon={<Badge label="⚑" bg="#059669" />} label="Tournée B — départ" />
              <Row icon={<Badge label="3" bg="#059669" />} label="Tournée B — arrêt" />
              <Row icon={<Badge label="★" bg="#059669" />} label="Tournée B — arrivée" />
              <Row icon={<DashLine color="#059669" />} label="Tournée B" />
            </>
          )}

          {/* End point */}
          {endPoint && (
            <>
              <div style={{ height: 1, background: '#e5e7eb', margin: '5px 0' }} />
              {endPoint.type === 'depot' ? (
                <>
                  <Row icon={<Badge label="⌂" bg="#f59e0b" />} label="Dépôt livreur" />
                  <Row icon={<DashLine color="#f59e0b" />} label="Retour au dépôt" />
                </>
              ) : (
                <>
                  <Row icon={<Badge label="⚑" bg="#0ea5e9" />} label="Fin de tournée" />
                  <Row icon={<DashLine color="#0ea5e9" />} label="Trajet retour" />
                </>
              )}
            </>
          )}
        </div>
      )}

      {/* Toggle button */}
      <button
        onClick={() => setOpen(o => !o)}
        style={{
          display: 'flex', alignItems: 'center', gap: 5,
          background: 'rgba(255,255,255,0.97)', border: '1px solid rgba(0,0,0,0.10)',
          borderRadius: 20, padding: '5px 10px',
          boxShadow: '0 2px 8px rgba(0,0,0,0.12)',
          cursor: 'pointer', fontSize: 11, fontWeight: 700, color: '#374151',
          backdropFilter: 'blur(6px)',
        }}
      >
        <MapIconLucide size={12} color="#6b7280" />
        Légende
        {open
          ? <ChevronDown size={11} color="#6b7280" />
          : <ChevronUp size={11} color="#6b7280" />}
      </button>
    </div>
  );
}

// ── Auto-fit bounds ──────────────────────────────────────────────────────────

function MapBoundsManager({ villages }: { villages: VillageStop[] }) {
  const map = useMap();
  useEffect(() => {
    const valid = (villages ?? []).filter(v => validCoord(v.lat, v.lng));
    if (valid.length === 0) return;
    if (valid.length === 1) {
      map.setView([valid[0].lat, valid[0].lng], 13, { animate: true, duration: 1.2 });
      return;
    }
    const bounds = L.latLngBounds(valid.map((v) => [v.lat, v.lng]));
    map.fitBounds(bounds, { padding: [60, 60], animate: true, duration: 1.2 });
  }, [villages, map]);
  return null;
}

function MapBoundsManagerGeneric({ points }: { points: { lat: number; lng: number }[] }) {
  const map = useMap();
  useEffect(() => {
    const valid = (points ?? []).filter(p => validCoord(p.lat, p.lng));
    if (valid.length === 0) return;
    if (valid.length === 1) {
      map.setView([valid[0].lat, valid[0].lng], 13, { animate: true, duration: 1.2 });
      return;
    }
    const bounds = L.latLngBounds(valid.map((p) => [p.lat, p.lng]));
    map.fitBounds(bounds, { padding: [60, 60], animate: true, duration: 1.2 });
  }, [points, map]);
  return null;
}

// ── Zoom controls ────────────────────────────────────────────────────────────

function ZoomControls({ villages }: { villages?: VillageStop[] }) {
  const map = useMap();
  const fitAll = useCallback(() => {
    const valid = (villages ?? []).filter(v => validCoord(v.lat, v.lng));
    if (valid.length === 0) return;
    if (valid.length === 1) {
      map.setView([valid[0].lat, valid[0].lng], 13, { animate: true, duration: 0.8 });
      return;
    }
    const bounds = L.latLngBounds(valid.map((v) => [v.lat, v.lng]));
    map.fitBounds(bounds, { padding: [60, 60], animate: true, duration: 0.8 });
  }, [map, villages]);

  return (
    <div className="absolute top-[72px] right-3 z-[1000] flex flex-col gap-1.5">
      <button onClick={() => map.setZoom(map.getZoom() + 1, { animate: true })} title="Zoom avant"
        className="w-9 h-9 bg-white rounded-lg shadow-md border border-gray-200 flex items-center justify-center text-gray-600 hover:text-primary hover:border-primary/40 hover:bg-gray-50 transition-all">
        <ZoomIn className="w-4 h-4" />
      </button>
      <button onClick={() => map.setZoom(map.getZoom() - 1, { animate: true })} title="Zoom arrière"
        className="w-9 h-9 bg-white rounded-lg shadow-md border border-gray-200 flex items-center justify-center text-gray-600 hover:text-primary hover:border-primary/40 hover:bg-gray-50 transition-all">
        <ZoomOut className="w-4 h-4" />
      </button>
      {villages && villages.length > 0 && (
        <button onClick={fitAll} title="Recentrer sur le parcours"
          className="w-9 h-9 mt-1 bg-white rounded-lg shadow-md border border-gray-200 flex items-center justify-center text-gray-600 hover:text-primary hover:border-primary/40 hover:bg-gray-50 transition-all">
          <Maximize2 className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}

// ── Map search + commune selector ────────────────────────────────────────────

interface MapSearchBarProps {
  onCommuneSelect?: (commune: SelectedMapCommune) => void;
}

function MapSearchBarInner({ onCommuneSelect }: MapSearchBarProps) {
  const map = useMap();
  const [query, setQuery] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(0);
  const [selected, setSelected] = useState<SelectedMapCommune | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(query.trim()), 280);
    return () => clearTimeout(t);
  }, [query]);

  const { data, isFetching } = useSearchCommunes(
    { q: debouncedQ },
    { query: { enabled: debouncedQ.length >= 2, staleTime: 30_000 } }
  );

  const results = data?.communes ?? [];

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  useEffect(() => { setHighlighted(0); }, [results]);

  useEffect(() => {
    if (!listRef.current) return;
    const item = listRef.current.children[highlighted] as HTMLElement | undefined;
    item?.scrollIntoView({ block: 'nearest' });
  }, [highlighted]);

  const handleSelect = useCallback((commune: typeof results[0]) => {
    const mapped: SelectedMapCommune = {
      nom: commune.nom,
      codePostal: commune.codePostal,
      departement: commune.departement,
      region: commune.region ?? '',
      lat: commune.lat,
      lng: commune.lng,
    };
    if (validCoord(commune.lat, commune.lng)) {
      map.flyTo([commune.lat, commune.lng], 13, { animate: true, duration: 1.0 });
    }
    setSelected(mapped);
    setOpen(false);
    setQuery('');
    onCommuneSelect?.(mapped);
  }, [map, onCommuneSelect]);

  const clearSelected = () => {
    setSelected(null);
    setQuery('');
    setTimeout(() => inputRef.current?.focus(), 50);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setHighlighted(h => Math.min(h + 1, results.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setHighlighted(h => Math.max(h - 1, 0)); }
    else if (e.key === 'Enter' && results[highlighted]) handleSelect(results[highlighted]);
    else if (e.key === 'Escape') { setOpen(false); setQuery(''); }
  };

  return (
    <div ref={wrapperRef} className="absolute top-3 left-1/2 -translate-x-1/2 z-[1000] w-[380px] max-w-[calc(100vw-160px)]">
      {/* Selected badge */}
      {selected && !open ? (
        <div className="flex items-center gap-2 bg-white rounded-xl shadow-lg border-2 border-primary/40 px-3.5 py-2.5">
          <div className="w-6 h-6 rounded-full bg-primary flex items-center justify-center shrink-0">
            <MapPin className="w-3.5 h-3.5 text-white" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="font-bold text-gray-900 text-sm truncate">{selected.nom}</div>
            <div className="text-xs text-gray-400">{selected.codePostal} · Dépt. {selected.departement}</div>
          </div>
          <button onClick={clearSelected}
            className="text-gray-400 hover:text-gray-600 transition-colors shrink-0">
            <X className="w-4 h-4" />
          </button>
        </div>
      ) : (
        /* Search input */
        <div className={cn(
          "flex items-center gap-2 bg-white rounded-xl shadow-lg border-2 transition-all px-3.5 py-2.5",
          open && query.length >= 2 ? "border-primary/50" : "border-transparent"
        )}>
          {isFetching
            ? <Loader2 className="w-4 h-4 text-primary animate-spin shrink-0" />
            : <Search className="w-4 h-4 text-gray-400 shrink-0" />
          }
          <input
            ref={inputRef}
            type="text"
            value={query}
            placeholder="Rechercher une commune sur la carte..."
            onChange={e => { setQuery(e.target.value); setOpen(true); }}
            onFocus={() => setOpen(true)}
            onKeyDown={handleKeyDown}
            className="flex-1 bg-transparent text-sm text-gray-800 placeholder:text-gray-400 outline-none font-medium"
          />
          {query && (
            <button onClick={() => { setQuery(''); setOpen(false); }}
              className="text-gray-400 hover:text-gray-600 transition-colors">
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      )}

      {/* Dropdown results */}
      {open && query.length >= 2 && (
        <div className="mt-1.5 bg-white rounded-xl shadow-xl border border-gray-100 overflow-hidden">
          {results.length === 0 && !isFetching ? (
            <div className="px-4 py-6 text-center text-sm text-gray-400">
              <Search className="w-6 h-6 mx-auto mb-2 opacity-30" />
              Aucun résultat pour « {query} »
            </div>
          ) : (
            <ul ref={listRef} className="max-h-56 overflow-y-auto py-1">
              {results.map((c, i) => (
                <li
                  key={`${c.codePostal}-${i}`}
                  onMouseEnter={() => setHighlighted(i)}
                  onMouseDown={e => { e.preventDefault(); handleSelect(c); }}
                  className={cn(
                    "flex items-center gap-3 px-3 py-2.5 cursor-pointer transition-colors text-sm",
                    i === highlighted ? "bg-primary/8 text-primary" : "text-gray-700 hover:bg-gray-50"
                  )}
                >
                  <MapPin className={cn("w-3.5 h-3.5 shrink-0", i === highlighted ? "text-primary" : "text-gray-300")} />
                  <span className="flex-1 font-medium truncate">{c.nom}</span>
                  <span className={cn(
                    "text-xs px-2 py-0.5 rounded-md shrink-0",
                    i === highlighted ? "bg-primary/10 text-primary" : "bg-gray-100 text-gray-500"
                  )}>{c.codePostal}</span>
                  <span className="text-xs text-gray-400 shrink-0">{c.departement}</span>
                </li>
              ))}
            </ul>
          )}
          {results.length > 0 && (
            <div className="px-3 py-2 border-t border-gray-100 bg-primary/5 flex items-center gap-2 text-xs text-primary font-medium">
              <ArrowLeft className="w-3 h-3" />
              Cliquez pour centrer et sélectionner comme point de départ
            </div>
          )}
          {isFetching && (
            <div className="px-4 py-3 flex items-center gap-2 text-xs text-gray-400 border-t border-gray-100">
              <Loader2 className="w-3 h-3 animate-spin" /> Recherche en cours...
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ── Village info panel ───────────────────────────────────────────────────────

interface StopInfoPanelProps {
  name: string;
  postalCode: string;
  lat: number;
  lng: number;
  order: number;
  total: number;
  onClose: () => void;
  tourInfo?: TourInfo;
  prevLat?: number;
  prevLng?: number;
  nextLat?: number;
  nextLng?: number;
  accentColor?: string;
  statusLabel?: string;
}

function StopInfoPanel({
  name, postalCode, lat, lng, order, total, onClose,
  tourInfo, prevLat, prevLng, nextLat, nextLng,
  accentColor, statusLabel,
}: StopInfoPanelProps) {
  const isStart = order === 1;
  const isEnd = order === total;
  const accent = accentColor ?? (isStart ? '#16a34a' : isEnd ? '#0ea5e9' : '#9ca3af');

  const distToPrev = (prevLat != null && prevLng != null)
    ? haversineKm(prevLat, prevLng, lat, lng) : null;
  const distToNext = (nextLat != null && nextLng != null)
    ? haversineKm(lat, lng, nextLat, nextLng) : null;

  const modeInfo = tourInfo ? MODE_LABELS[tourInfo.mode] : null;

  return (
    <div className="absolute bottom-40 lg:bottom-6 left-1/2 -translate-x-1/2 z-[1000] w-[290px] bg-white rounded-2xl shadow-2xl border border-gray-100 overflow-hidden">
      {/* Tour identification stripe */}
      {tourInfo && (
        <div className="px-3.5 py-2 flex items-center gap-2 border-b border-gray-100"
          style={{ background: `${modeInfo?.color}12` }}>
          <div className="w-2 h-2 rounded-full shrink-0" style={{ background: modeInfo?.color }} />
          <span className="flex-1 text-xs font-bold truncate" style={{ color: modeInfo?.color }}>
            {tourInfo.name}
          </span>
          <span className="text-[10px] font-medium text-gray-400 shrink-0">
            {tourInfo.totalDistance} km · {total} arrêts
          </span>
        </div>
      )}

      {/* Color accent bar */}
      <div className="h-[3px] w-full" style={{ background: accent }} />

      <div className="p-3.5">
        {/* Stop header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div
              className="w-9 h-9 rounded-full flex items-center justify-center text-sm font-bold shadow-sm border-2 shrink-0"
              style={{ background: accent, color: '#fff', borderColor: '#fff' }}
            >
              {isStart ? '⚑' : isEnd ? '★' : order}
            </div>
            <div>
              <div className="font-bold text-gray-900 text-sm leading-tight">{name}</div>
              <div className="text-[11px] text-gray-400 mt-0.5">
                {statusLabel ?? (isStart ? 'Point de départ' : isEnd ? 'Destination finale' : `Étape ${order} / ${total}`)}
              </div>
            </div>
          </div>
          <button onClick={onClose}
            className="text-gray-300 hover:text-gray-600 transition-colors p-1 rounded-md hover:bg-gray-100 shrink-0 mt-0.5">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Code postal + coords */}
        <div className="mt-2.5 flex items-center gap-2 flex-wrap">
          <span className="text-xs font-semibold px-2 py-0.5 bg-gray-100 text-gray-600 rounded-md">{postalCode}</span>
          <span className="text-[10px] text-gray-400">
            {lat.toFixed(4)}°N, {Math.abs(lng).toFixed(4)}°{lng >= 0 ? 'E' : 'O'}
          </span>
        </div>

        {/* Segment distances */}
        {(distToPrev != null || distToNext != null) && (
          <div className="mt-2.5 pt-2.5 border-t border-gray-100 flex items-center gap-3 text-[11px] text-gray-500">
            {distToPrev != null && (
              <div className="flex items-center gap-1">
                <span className="text-gray-300">◀</span>
                <span className="font-semibold text-gray-700">{distToPrev} km</span>
                <span>depuis étape préc.</span>
              </div>
            )}
            {distToNext != null && (
              <div className="flex items-center gap-1">
                <span className="font-semibold text-gray-700">{distToNext} km</span>
                <span>→ étape suiv.</span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function VillageInfoPanel({ village, villages, total, onClose, tourInfo }: {
  village: VillageStop;
  villages: VillageStop[];
  total: number;
  onClose: () => void;
  tourInfo?: TourInfo;
}) {
  const isStart = village.order === 1;
  const isEnd = village.order === total;
  const sorted = [...villages].sort((a, b) => a.order - b.order);
  const idx = sorted.findIndex(v => v.order === village.order);
  const prev = idx > 0 ? sorted[idx - 1] : null;
  const next = idx < sorted.length - 1 ? sorted[idx + 1] : null;
  const accent = isStart ? '#16a34a' : isEnd ? '#0ea5e9' : '#6b7280';

  return (
    <StopInfoPanel
      name={village.name}
      postalCode={village.postalCode}
      lat={village.lat}
      lng={village.lng}
      order={village.order}
      total={total}
      onClose={onClose}
      tourInfo={tourInfo}
      prevLat={prev?.lat}
      prevLng={prev?.lng}
      nextLat={next?.lat}
      nextLng={next?.lng}
      accentColor={accent}
    />
  );
}

// ── Main panel ───────────────────────────────────────────────────────────────

// ── Corrected stop marker icon ───────────────────────────────────────────────
function makeCorrectedIcon(stop: CorrectedStop, isFirst: boolean, isLast: boolean, isSelected = false, isRebalanceB = false) {
  const base = isFirst || isLast ? 34 : 28;
  const size = isSelected ? base + 8 : base;
  let bg: string, border: string, text: string;
  if (isRebalanceB) { bg = isFirst ? '#16a34a' : isLast ? '#0ea5e9' : '#059669'; border = '#fff'; text = '#fff'; }
  else if (stop.status === 'matched') { bg = '#7c3aed'; border = '#fff'; text = '#fff'; }
  else if (stop.status === 'fuzzy') { bg = '#f59e0b'; border = '#fff'; text = '#fff'; }
  else { bg = '#9ca3af'; border = '#fff'; text = '#fff'; }
  const label = isFirst ? '⚑' : isLast ? '★' : String(stop.order);
  return L.divIcon({
    className: '',
    html: `<div style="
      width:${size}px; height:${size}px;
      background:${bg}; color:${text};
      border:2px solid ${border};
      border-radius:50%;
      display:flex; align-items:center; justify-content:center;
      font-weight:700; font-size:${size > 36 ? '13px' : '11px'};
      box-shadow:0 2px 6px rgba(0,0,0,0.28);
      cursor:pointer;
      ${isSelected ? 'outline:3px solid rgba(124,58,237,0.4);outline-offset:2px;' : ''}
    ">${label}</div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

export function MapPanel({ villages, correctedStops, onCommuneSelect, tourInfo, correctedTourInfo, endPoint, departurePoint, departureRoadType }: MapPanelProps) {
  const [selectedVillage, setSelectedVillage] = useState<VillageStop | null>(null);
  const [selectedCorrected, setSelectedCorrected] = useState<CorrectedStop | null>(null);
  const defaultCenter: [number, number] = [46.5, 2.5];

  // (polyline positions now computed inside RoadTourLine via sorted stops)

  useEffect(() => { setSelectedVillage(null); setSelectedCorrected(null); }, [villages, correctedStops]);

  const createMarkerIcon = useCallback((village: VillageStop, isSelected: boolean) => {
    const isStart = village.order === 1;
    const isEnd = villages ? village.order === villages.length : false;
    const size = isSelected ? 42 : (isStart || isEnd) ? 36 : 30;
    let bg: string, text: string, border: string;
    if (isStart) { bg = '#16a34a'; text = '#fff'; border = '#fff'; }
    else if (isEnd) { bg = '#0ea5e9'; text = '#fff'; border = '#fff'; }
    else { bg = isSelected ? '#16a34a' : '#fff'; text = isSelected ? '#fff' : '#374151'; border = isSelected ? '#16a34a' : '#d1d5db'; }
    const label = isStart ? '⚑' : isEnd ? '★' : String(village.order);

    return L.divIcon({
      className: '',
      html: `<div style="
        width:${size}px; height:${size}px;
        background:${bg}; color:${text};
        border:3px solid ${border};
        border-radius:50%;
        display:flex; align-items:center; justify-content:center;
        font-weight:700; font-size:${size > 36 ? '14px' : '12px'};
        box-shadow: 0 2px 8px rgba(0,0,0,${isSelected ? '0.3' : '0.18'});
        cursor: pointer;
        ${isSelected ? 'outline: 3px solid rgba(22,163,74,0.35); outline-offset: 2px;' : ''}
      ">${label}</div>`,
      iconSize: [size, size],
      iconAnchor: [size / 2, size / 2],
    });
  }, [villages]);

  return (
    <div className="h-full w-full relative">
      <MapContainer
        center={defaultCenter}
        zoom={6}
        minZoom={5}
        maxZoom={18}
        maxBounds={[[41.0, -6.0], [51.5, 10.0]]}
        maxBoundsViscosity={0.9}
        className="w-full h-full"
        zoomControl={false}
        scrollWheelZoom={true}
        doubleClickZoom={true}
        dragging={true}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>'
          url="https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png"
          maxZoom={19}
        />

        <MapSearchBarInner onCommuneSelect={onCommuneSelect} />
        <ZoomControls villages={villages} />
        <RelayLayer />

        {/* Normal generated route — real road routing via OSRM */}
        {villages && villages.length > 0 && (
          <>
            <RoadTourLine stops={villages} color="#16a34a" />
            {villages.filter(v => validCoord(v.lat, v.lng)).map((village) => (
              <Marker
                key={`${village.postalCode}-${village.order}`}
                position={[village.lat, village.lng]}
                icon={createMarkerIcon(village, selectedVillage?.order === village.order)}
                eventHandlers={{
                  click: () => setSelectedVillage(prev => prev?.order === village.order ? null : village),
                  mouseover: e => e.target.setZIndexOffset(100),
                  mouseout: e => e.target.setZIndexOffset(0),
                }}
              />
            ))}
            <MapBoundsManager villages={villages} />
          </>
        )}

        {/* Corrected tour stops — real road routing via OSRM */}
        {correctedStops && correctedStops.length > 0 && (
          <>
            <RoadTourLine stops={correctedStops} color={correctedTourInfo ? '#059669' : '#7c3aed'} />
            {correctedStops.filter(s => validCoord(s.lat, s.lng)).map((stop, i) => (
              <Marker
                key={`corrected-${stop.postalCode}-${i}`}
                position={[stop.lat, stop.lng]}
                icon={makeCorrectedIcon(stop, i === 0, i === correctedStops.length - 1, selectedCorrected?.order === stop.order, correctedTourInfo !== undefined)}
                eventHandlers={{
                  click: () => {
                    setSelectedVillage(null);
                    setSelectedCorrected(prev => prev?.order === stop.order ? null : stop);
                  },
                  mouseover: e => e.target.setZIndexOffset(100),
                  mouseout: e => e.target.setZIndexOffset(0),
                }}
              />
            ))}
            <MapBoundsManagerGeneric points={correctedStops.map(s => ({ lat: s.lat, lng: s.lng }))} />
          </>
        )}

        {/* Return-to-depot / end-of-tour — real road route via OSRM */}
        {endPoint && (() => {
          const sortedVillages = villages?.length ? [...villages].sort((a, b) => a.order - b.order) : [];
          const sortedCorrected = correctedStops?.length ? [...correctedStops].sort((a, b) => a.order - b.order) : [];
          const firstStop = sortedVillages[0] ?? sortedCorrected[0] ?? null;
          const lastStop = correctedStops?.length
            ? correctedStops.reduce((a, b) => a.order > b.order ? a : b)
            : villages?.length
            ? villages.reduce((a, b) => a.order > b.order ? a : b)
            : null;
          if (!lastStop) return null;
          if (!validCoord(lastStop.lat, lastStop.lng)) return null;
          if (!validCoord(endPoint.lat, endPoint.lng)) return null;

          const returnColor = endPoint.type === 'depot' ? '#f59e0b' : '#0ea5e9';
          const endLatLng: [number, number] = [endPoint.lat, endPoint.lng];
          const EPS = 0.002;
          const isLoop = !!firstStop &&
            Math.abs(endPoint.lat - firstStop.lat) < EPS &&
            Math.abs(endPoint.lng - firstStop.lng) < EPS;

          return (
            <RoadReturnLine
              from={[lastStop.lat, lastStop.lng]}
              to={endLatLng}
              color={returnColor}
              isLoop={isLoop}
              endPointType={endPoint.type}
            />
          );
        })()}

        {/* ── Departure route simulation — depot → first stop ──────────── */}
        {(() => {
          if (!departurePoint || !departureRoadType) return null;
          if (!validCoord(departurePoint.lat, departurePoint.lng)) return null;
          const stops = correctedStops ?? villages;
          if (!stops || stops.length === 0) return null;
          const sorted = [...stops].filter(s => validCoord(s.lat, s.lng)).sort((a, b) => a.order - b.order);
          const firstStop = sorted[0];
          if (!firstStop) return null;
          return (
            <DepartureRouteLine
              from={[departurePoint.lat, departurePoint.lng]}
              to={[firstStop.lat, firstStop.lng]}
              roadType={departureRoadType}
              depotName={departurePoint.name}
              firstStopName={firstStop.name}
            />
          );
        })()}
      </MapContainer>

      {/* Village info popup */}
      {selectedVillage && villages && !selectedCorrected && (
        <VillageInfoPanel
          village={selectedVillage}
          villages={villages}
          total={villages.length}
          onClose={() => setSelectedVillage(null)}
          tourInfo={tourInfo}
        />
      )}

      {/* Corrected stop info popup */}
      {selectedCorrected && correctedStops && !selectedVillage && (() => {
        const sorted = [...correctedStops].sort((a, b) => a.order - b.order);
        const idx = sorted.findIndex(s => s.order === selectedCorrected.order);
        const prev = idx > 0 ? sorted[idx - 1] : null;
        const next = idx < sorted.length - 1 ? sorted[idx + 1] : null;
        const isFirst = idx === 0;
        const isLast = idx === sorted.length - 1;
        const statusMap: Record<string, string> = { matched: 'Correspondance exacte', fuzzy: 'Correspondance approx.', unmatched: 'Non localisé' };
        const effectiveTourInfo = correctedTourInfo ?? tourInfo;
        return (
          <StopInfoPanel
            name={selectedCorrected.name}
            postalCode={selectedCorrected.postalCode ?? ''}
            lat={selectedCorrected.lat}
            lng={selectedCorrected.lng}
            order={selectedCorrected.order}
            total={correctedStops.length}
            onClose={() => setSelectedCorrected(null)}
            tourInfo={effectiveTourInfo}
            prevLat={prev?.lat}
            prevLng={prev?.lng}
            nextLat={next?.lat}
            nextLng={next?.lng}
            accentColor={correctedTourInfo ? '#059669' : (isFirst ? '#16a34a' : isLast ? '#0ea5e9' : '#7c3aed')}
            statusLabel={correctedTourInfo ? undefined : (statusMap[selectedCorrected.status ?? 'matched'] ?? undefined)}
          />
        );
      })()}

      {/* Map Legend */}
      <MapLegendOverlay
        villages={villages}
        correctedStops={correctedStops}
        correctedTourInfo={correctedTourInfo}
        tourInfo={tourInfo}
        endPoint={endPoint}
      />

      {/* Hint bar — visible when no stop selected */}
      {(villages?.length || correctedStops?.length) && !selectedVillage && !selectedCorrected ? (
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-[999] bg-black/45 text-white text-xs px-3 py-1.5 rounded-full backdrop-blur-sm pointer-events-none select-none">
          Touchez un point pour voir les détails
        </div>
      ) : null}

      {(!villages || villages.length === 0) && (!correctedStops || correctedStops.length === 0) && (
        <div className="absolute inset-x-0 bottom-8 z-[500] flex items-end justify-center pointer-events-none px-4">
          <div className="bg-white/92 backdrop-blur-md rounded-2xl shadow-xl border border-gray-100 px-5 py-3.5 text-center max-w-[280px] pointer-events-auto">
            <p className="font-bold text-gray-700 text-sm">Cherchez une commune ci-dessus</p>
            <p className="text-gray-400 text-xs mt-1 leading-relaxed">
              ou glissez le panneau vers le haut pour configurer la tournée
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
