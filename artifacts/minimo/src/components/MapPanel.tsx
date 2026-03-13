import { useEffect, useMemo, useState, useCallback } from 'react';
import { MapContainer, TileLayer, Marker, Popup, Polyline, useMap, ZoomControl } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { VillageStop } from '@workspace/api-client-react/src/generated/api.schemas';
import { Maximize2, ZoomIn, ZoomOut, Navigation } from 'lucide-react';

interface MapPanelProps {
  villages?: VillageStop[];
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

// ── Custom zoom controls ─────────────────────────────────────────────────────

function CustomControls({ villages }: { villages?: VillageStop[] }) {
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

  const zoom = useCallback((delta: number) => {
    map.setZoom(map.getZoom() + delta, { animate: true });
  }, [map]);

  return (
    <div className="absolute top-4 right-4 z-[1000] flex flex-col gap-1.5">
      {/* Zoom In */}
      <button
        onClick={() => zoom(1)}
        title="Zoom avant"
        className="w-9 h-9 bg-white rounded-lg shadow-md border border-gray-200 flex items-center justify-center text-gray-700 hover:bg-gray-50 hover:text-primary hover:border-primary/30 transition-all"
      >
        <ZoomIn className="w-4 h-4" />
      </button>

      {/* Zoom Out */}
      <button
        onClick={() => zoom(-1)}
        title="Zoom arrière"
        className="w-9 h-9 bg-white rounded-lg shadow-md border border-gray-200 flex items-center justify-center text-gray-700 hover:bg-gray-50 hover:text-primary hover:border-primary/30 transition-all"
      >
        <ZoomOut className="w-4 h-4" />
      </button>

      {/* Fit all */}
      {villages && villages.length > 0 && (
        <button
          onClick={fitAll}
          title="Centrer sur le parcours"
          className="w-9 h-9 bg-white rounded-lg shadow-md border border-gray-200 flex items-center justify-center text-gray-700 hover:bg-gray-50 hover:text-primary hover:border-primary/30 transition-all mt-1"
        >
          <Maximize2 className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}

// ── Info panel overlay ───────────────────────────────────────────────────────

interface VillageInfoProps {
  village: VillageStop;
  total: number;
  onClose: () => void;
}

function VillageInfoPanel({ village, total, onClose }: VillageInfoProps) {
  const isStart = village.order === 1;
  const isEnd = village.order === total;

  return (
    <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-[1000] w-[280px] bg-white rounded-2xl shadow-2xl border border-gray-100 overflow-hidden">
      {/* Color bar */}
      <div className={`h-1 w-full ${isStart ? 'bg-primary' : isEnd ? 'bg-accent' : 'bg-gray-300'}`} />

      <div className="p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className={`w-9 h-9 rounded-full flex items-center justify-center text-sm font-bold shadow border-2 shrink-0
              ${isStart ? 'bg-primary text-white border-white' : isEnd ? 'bg-accent text-white border-white' : 'bg-white text-gray-700 border-gray-200'}`}>
              {village.order}
            </div>
            <div>
              <div className="font-bold text-gray-900 text-base leading-tight">{village.name}</div>
              <div className="text-xs text-gray-500 mt-0.5">
                {isStart ? '🏁 Départ' : isEnd ? '🏆 Arrivée' : `Étape ${village.order} / ${total}`}
              </div>
            </div>
          </div>

          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 transition-colors p-1 rounded-md hover:bg-gray-100 shrink-0"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="mt-3 flex items-center gap-2">
          <span className="text-xs font-semibold px-2.5 py-1 bg-gray-100 text-gray-600 rounded-lg">
            {village.postalCode}
          </span>
          <span className="text-xs text-gray-400">
            {village.lat.toFixed(4)}°N, {Math.abs(village.lng).toFixed(4)}°{village.lng >= 0 ? 'E' : 'W'}
          </span>
        </div>
      </div>
    </div>
  );
}

// ── Map ──────────────────────────────────────────────────────────────────────

export function MapPanel({ villages }: MapPanelProps) {
  const [selectedVillage, setSelectedVillage] = useState<VillageStop | null>(null);
  const defaultCenter: [number, number] = [46.603354, 1.888334];

  const polylinePositions = useMemo(
    () => villages?.map((v) => [v.lat, v.lng] as [number, number]) ?? [],
    [villages]
  );

  // Deselect when route changes
  useEffect(() => {
    setSelectedVillage(null);
  }, [villages]);

  const createMarkerIcon = useCallback((village: VillageStop, isSelected: boolean) => {
    const isStart = village.order === 1;
    const isEnd = villages ? village.order === villages.length : false;

    const size = isSelected ? 44 : isStart || isEnd ? 36 : 32;
    const ring = isSelected ? 'ring-4 ring-primary/40' : '';

    let bg: string, text: string, border: string;
    if (isStart) {
      bg = '#16a34a'; text = '#fff'; border = '#fff';
    } else if (isEnd) {
      bg = '#0ea5e9'; text = '#fff'; border = '#fff';
    } else {
      bg = isSelected ? '#16a34a' : '#fff'; 
      text = isSelected ? '#fff' : '#374151'; 
      border = isSelected ? '#16a34a' : '#d1d5db';
    }

    const label = isStart ? '⚑' : isEnd ? '★' : String(village.order);

    const html = `
      <div style="
        width:${size}px; height:${size}px;
        background:${bg}; color:${text};
        border:3px solid ${border};
        border-radius:50%;
        display:flex; align-items:center; justify-content:center;
        font-weight:700; font-size:${size > 36 ? '14px' : '12px'};
        box-shadow: 0 2px 8px rgba(0,0,0,${isSelected ? '0.35' : '0.2'});
        transition: all 0.15s ease;
        cursor: pointer;
        ${isSelected ? 'outline: 3px solid rgba(22,163,74,0.4); outline-offset: 2px;' : ''}
      ">${label}</div>
    `;

    return L.divIcon({
      className: '',
      html,
      iconSize: [size, size],
      iconAnchor: [size / 2, size / 2],
      popupAnchor: [0, -(size / 2 + 4)],
    });
  }, [villages]);

  return (
    <div className="h-full w-full relative">
      <MapContainer
        center={defaultCenter}
        zoom={6}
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

        {villages && villages.length > 0 && (
          <>
            {/* Route polyline */}
            <Polyline
              positions={polylinePositions}
              pathOptions={{
                color: '#16a34a',
                weight: 3,
                opacity: 0.55,
                dashArray: '8 6',
                lineJoin: 'round',
                lineCap: 'round',
              }}
            />

            {/* Markers */}
            {villages.map((village) => (
              <Marker
                key={`${village.postalCode}-${village.order}`}
                position={[village.lat, village.lng]}
                icon={createMarkerIcon(village, selectedVillage?.order === village.order)}
                eventHandlers={{
                  click: () => {
                    setSelectedVillage((prev) =>
                      prev?.order === village.order ? null : village
                    );
                  },
                  mouseover: (e) => {
                    e.target.setZIndexOffset(100);
                  },
                  mouseout: (e) => {
                    e.target.setZIndexOffset(0);
                  },
                }}
              />
            ))}

            <MapBoundsManager villages={villages} />
          </>
        )}

        {/* Custom zoom + fit controls */}
        <CustomControlsWrapper villages={villages} />
      </MapContainer>

      {/* Village info panel */}
      {selectedVillage && villages && (
        <VillageInfoPanel
          village={selectedVillage}
          total={villages.length}
          onClose={() => setSelectedVillage(null)}
        />
      )}

      {/* Hint */}
      {villages && villages.length > 0 && !selectedVillage && (
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-[999] bg-black/50 text-white text-xs px-3 py-1.5 rounded-full backdrop-blur-sm pointer-events-none">
          Cliquez sur un village pour voir les détails
        </div>
      )}
    </div>
  );
}

// Wrapper needed because useMap() must be inside MapContainer
function CustomControlsWrapper({ villages }: { villages?: VillageStop[] }) {
  return <CustomControls villages={villages} />;
}
