import { useEffect, useMemo, useState, useCallback, useRef } from 'react';
import { MapContainer, TileLayer, Marker, Polyline, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { VillageStop, CorrectedStop } from '@workspace/api-client-react/src/generated/api.schemas';
import { useSearchCommunes } from '@workspace/api-client-react';
import { Maximize2, ZoomIn, ZoomOut, Search, X, Loader2, MapPin, ArrowLeft } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface SelectedMapCommune {
  nom: string;
  codePostal: string;
  departement: string;
  region: string;
  lat: number;
  lng: number;
}

interface MapPanelProps {
  villages?: VillageStop[];
  correctedStops?: CorrectedStop[];
  onCommuneSelect?: (commune: SelectedMapCommune) => void;
}

// ── Auto-fit bounds ──────────────────────────────────────────────────────────

function MapBoundsManager({ villages }: { villages: VillageStop[] }) {
  const map = useMap();
  useEffect(() => {
    if (!villages || villages.length === 0) return;
    if (villages.length === 1) {
      map.setView([villages[0].lat, villages[0].lng], 13, { animate: true, duration: 1.2 });
      return;
    }
    const bounds = L.latLngBounds(villages.map((v) => [v.lat, v.lng]));
    map.fitBounds(bounds, { padding: [60, 60], animate: true, duration: 1.2 });
  }, [villages, map]);
  return null;
}

function MapBoundsManagerGeneric({ points }: { points: { lat: number; lng: number }[] }) {
  const map = useMap();
  useEffect(() => {
    if (!points || points.length === 0) return;
    if (points.length === 1) {
      map.setView([points[0].lat, points[0].lng], 13, { animate: true, duration: 1.2 });
      return;
    }
    const bounds = L.latLngBounds(points.map((p) => [p.lat, p.lng]));
    map.fitBounds(bounds, { padding: [60, 60], animate: true, duration: 1.2 });
  }, [points, map]);
  return null;
}

// ── Zoom controls ────────────────────────────────────────────────────────────

function ZoomControls({ villages }: { villages?: VillageStop[] }) {
  const map = useMap();
  const fitAll = useCallback(() => {
    if (!villages || villages.length === 0) return;
    if (villages.length === 1) {
      map.setView([villages[0].lat, villages[0].lng], 13, { animate: true, duration: 0.8 });
      return;
    }
    const bounds = L.latLngBounds(villages.map((v) => [v.lat, v.lng]));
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
    map.flyTo([commune.lat, commune.lng], 13, { animate: true, duration: 1.0 });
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

function VillageInfoPanel({ village, total, onClose }: { village: VillageStop; total: number; onClose: () => void }) {
  const isStart = village.order === 1;
  const isEnd = village.order === total;

  return (
    <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-[1000] w-[280px] bg-white rounded-2xl shadow-2xl border border-gray-100 overflow-hidden">
      <div className={`h-1 w-full ${isStart ? 'bg-primary' : isEnd ? 'bg-sky-500' : 'bg-gray-200'}`} />
      <div className="p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className={cn(
              "w-9 h-9 rounded-full flex items-center justify-center text-sm font-bold shadow border-2 shrink-0",
              isStart ? "bg-primary text-white border-white" :
              isEnd ? "bg-sky-500 text-white border-white" :
              "bg-white text-gray-700 border-gray-200"
            )}>
              {isStart ? '⚑' : isEnd ? '★' : village.order}
            </div>
            <div>
              <div className="font-bold text-gray-900 text-base leading-tight">{village.name}</div>
              <div className="text-xs text-gray-400 mt-0.5">
                {isStart ? 'Point de départ' : isEnd ? 'Destination finale' : `Étape ${village.order} / ${total}`}
              </div>
            </div>
          </div>
          <button onClick={onClose}
            className="text-gray-300 hover:text-gray-600 transition-colors p-1 rounded-md hover:bg-gray-100 shrink-0">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="mt-3 flex items-center gap-2 flex-wrap">
          <span className="text-xs font-semibold px-2.5 py-1 bg-gray-100 text-gray-600 rounded-lg">{village.postalCode}</span>
          <span className="text-xs text-gray-400">
            {village.lat.toFixed(4)}°N, {Math.abs(village.lng).toFixed(4)}°{village.lng >= 0 ? 'E' : 'W'}
          </span>
        </div>
      </div>
    </div>
  );
}

// ── Main panel ───────────────────────────────────────────────────────────────

// ── Corrected stop marker icon ───────────────────────────────────────────────
function makeCorrectedIcon(stop: CorrectedStop, isFirst: boolean, isLast: boolean) {
  const size = isFirst || isLast ? 34 : 28;
  let bg: string, border: string, text: string;
  if (stop.status === 'matched') { bg = '#16a34a'; border = '#fff'; text = '#fff'; }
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
      font-weight:700; font-size:11px;
      box-shadow:0 2px 6px rgba(0,0,0,0.22);
      cursor:pointer;
    ">${label}</div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

export function MapPanel({ villages, correctedStops, onCommuneSelect }: MapPanelProps) {
  const [selectedVillage, setSelectedVillage] = useState<VillageStop | null>(null);
  const defaultCenter: [number, number] = [46.5, 2.5];

  const polylinePositions = useMemo(
    () => villages?.map((v) => [v.lat, v.lng] as [number, number]) ?? [],
    [villages]
  );

  const correctedPositions = useMemo(
    () => correctedStops?.map((s) => [s.lat, s.lng] as [number, number]) ?? [],
    [correctedStops]
  );

  useEffect(() => { setSelectedVillage(null); }, [villages, correctedStops]);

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
        />

        <MapSearchBarInner onCommuneSelect={onCommuneSelect} />
        <ZoomControls villages={villages} />

        {/* Normal generated route */}
        {villages && villages.length > 0 && (
          <>
            <Polyline
              positions={polylinePositions}
              pathOptions={{ color: '#16a34a', weight: 3, opacity: 0.55, dashArray: '8 6', lineJoin: 'round', lineCap: 'round' }}
            />
            {villages.map((village) => (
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

        {/* Corrected tour stops */}
        {correctedStops && correctedStops.length > 0 && (
          <>
            <Polyline
              positions={correctedPositions}
              pathOptions={{ color: '#7c3aed', weight: 3, opacity: 0.6, dashArray: '8 6', lineJoin: 'round', lineCap: 'round' }}
            />
            {correctedStops.map((stop, i) => (
              <Marker
                key={`corrected-${stop.postalCode}-${i}`}
                position={[stop.lat, stop.lng]}
                icon={makeCorrectedIcon(stop, i === 0, i === correctedStops.length - 1)}
              />
            ))}
            <MapBoundsManagerGeneric points={correctedStops.map(s => ({ lat: s.lat, lng: s.lng }))} />
          </>
        )}
      </MapContainer>

      {selectedVillage && villages && (
        <VillageInfoPanel
          village={selectedVillage}
          total={villages.length}
          onClose={() => setSelectedVillage(null)}
        />
      )}

      {villages && villages.length > 0 && !selectedVillage && (
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-[999] bg-black/45 text-white text-xs px-3 py-1.5 rounded-full backdrop-blur-sm pointer-events-none select-none">
          Cliquez sur un village pour voir les détails
        </div>
      )}

      {(!villages || villages.length === 0) && (!correctedStops || correctedStops.length === 0) && (
        <div className="absolute inset-0 z-[500] flex items-end justify-center pb-10 pointer-events-none">
          <div className="bg-white/90 backdrop-blur-md rounded-2xl shadow-xl border border-gray-100 px-6 py-4 text-center max-w-xs pointer-events-auto">
            <p className="font-bold text-gray-700 text-sm">Cherchez une commune ci-dessus</p>
            <p className="text-gray-400 text-xs mt-1 leading-relaxed">
              ou configurez le parcours dans le panneau latéral
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
