import { useEffect, useMemo } from 'react';
import { MapContainer, TileLayer, Marker, Popup, Polyline, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { VillageStop } from '@workspace/api-client-react/src/generated/api.schemas';

interface MapPanelProps {
  villages?: VillageStop[];
}

// Component to handle auto-zooming to fit all points
function MapBoundsManager({ villages }: { villages: VillageStop[] }) {
  const map = useMap();

  useEffect(() => {
    if (!villages || villages.length === 0) return;

    if (villages.length === 1) {
      map.setView([villages[0].lat, villages[0].lng], 13, {
        animate: true,
        duration: 1.5,
      });
      return;
    }

    const bounds = L.latLngBounds(villages.map(v => [v.lat, v.lng]));
    map.fitBounds(bounds, {
      padding: [60, 60],
      animate: true,
      duration: 1.5,
    });
  }, [villages, map]);

  return null;
}

export function MapPanel({ villages }: MapPanelProps) {
  // Default center: France
  const defaultCenter: [number, number] = [46.603354, 1.888334];

  // Polyline coordinates
  const polylinePositions = useMemo(() => {
    return villages?.map(v => [v.lat, v.lng] as [number, number]) || [];
  }, [villages]);

  // Create a beautiful numbered marker icon
  const createNumberedIcon = (order: number, isStart: boolean, isEnd: boolean) => {
    const bgColor = isStart ? 'bg-primary' : isEnd ? 'bg-accent' : 'bg-card text-foreground';
    const textColor = isStart || isEnd ? 'text-white' : 'text-foreground';
    const borderColor = isStart ? 'border-primary-foreground' : isEnd ? 'border-accent-foreground' : 'border-primary';
    const scale = isStart || isEnd ? 'scale-110 z-20' : 'scale-100 z-10';

    const html = `
      <div class="relative flex items-center justify-center w-8 h-8 rounded-full shadow-lg border-[3px] ${bgColor} ${textColor} ${borderColor} font-bold text-sm transition-transform ${scale}">
        ${order}
        ${isStart ? `<div class="absolute -bottom-1 -right-1 w-3 h-3 bg-white rounded-full flex items-center justify-center"><div class="w-1.5 h-1.5 bg-primary rounded-full"></div></div>` : ''}
      </div>
    `;

    return L.divIcon({
      className: 'custom-marker-icon',
      html,
      iconSize: [32, 32],
      iconAnchor: [16, 16],
      popupAnchor: [0, -16],
    });
  };

  return (
    <div className="h-full w-full relative bg-slate-100 z-0">
      <MapContainer
        center={defaultCenter}
        zoom={6}
        className="w-full h-full"
        zoomControl={false}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>'
          url="https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png"
        />

        {villages && villages.length > 0 && (
          <>
            <Polyline 
              positions={polylinePositions} 
              pathOptions={{ 
                color: 'hsl(153 60% 35%)', // primary color
                weight: 4, 
                opacity: 0.6,
                dashArray: '8 8',
                lineJoin: 'round'
              }} 
            />
            
            {villages.map((village, index) => {
              const isStart = index === 0;
              const isEnd = index === villages.length - 1;
              
              return (
                <Marker
                  key={`${village.postalCode}-${index}`}
                  position={[village.lat, village.lng]}
                  icon={createNumberedIcon(village.order, isStart, isEnd)}
                >
                  <Popup>
                    <div className="text-center">
                      <div className="font-display font-bold text-lg text-foreground">
                        {village.name}
                      </div>
                      <div className="text-sm text-muted-foreground font-medium bg-secondary inline-block px-2 py-0.5 rounded-md mt-1">
                        {village.postalCode}
                      </div>
                      <div className="mt-2 text-xs text-muted-foreground border-t border-border pt-2">
                        Étape {village.order} sur {villages.length}
                      </div>
                    </div>
                  </Popup>
                </Marker>
              );
            })}

            <MapBoundsManager villages={villages} />
          </>
        )}
      </MapContainer>

      {/* Map Overlay Decorator */}
      <div className="absolute inset-0 pointer-events-none shadow-[inset_0_0_40px_rgba(0,0,0,0.05)] z-10"></div>
    </div>
  );
}
