import { useState, useEffect, useCallback, useMemo } from 'react';
import { motion, AnimatePresence, Reorder, useDragControls } from 'framer-motion';
import {
  Bookmark,
  Trash2,
  Pencil,
  Check,
  X,
  Route,
  MapPin,
  Calendar,
  ArrowUpDown,
  GitCompare,
  Map,
  CheckSquare,
  Square,
  Loader2,
  Inbox,
  ArrowRight,
  Sparkles,
  Save,
  ChevronRight,
  ChevronDown,
  RotateCcw,
  Info,
  ListOrdered,
  Plus,
  Search,
  Home,
  CornerDownRight,
  GripVertical,
} from 'lucide-react';
import { cn } from '@/lib/utils';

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

export interface SavedTour {
  id: number;
  name: string;
  mode: 'auto' | 'manual' | 'corrected';
  stops: SavedStop[];
  totalDistance: number;
  stopCount: number;
  region?: string | null;
  department?: string | null;
  depot?: TourDepot | null;
  endPoint?: TourEndPoint | null;
  createdAt: string;
  updatedAt: string;
}

interface SavedToursPanelProps {
  onViewOnMap: (tour: SavedTour) => void;
  onEndPointChanged?: (tour: SavedTour) => void;
  onRebalanceMap?: (stopsA: SavedStop[], tourA: SavedTour, stopsB: SavedStop[], tourB: SavedTour) => void;
}

type SortKey = 'date_desc' | 'date_asc' | 'name_asc' | 'name_desc' | 'distance_asc' | 'distance_desc' | 'stops_asc' | 'stops_desc';

const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: 'date_desc', label: 'Plus récentes' },
  { value: 'date_asc', label: 'Plus anciennes' },
  { value: 'name_asc', label: 'Nom A→Z' },
  { value: 'name_desc', label: 'Nom Z→A' },
  { value: 'distance_asc', label: 'Distance ↑' },
  { value: 'distance_desc', label: 'Distance ↓' },
  { value: 'stops_asc', label: 'Étapes ↑' },
  { value: 'stops_desc', label: 'Étapes ↓' },
];

// ── 10-colour palette for N-tour comparison columns ──────────────────────────
const TOUR_PALETTE = [
  { dot: 'bg-blue-500',   header: 'text-blue-700',   added: 'bg-blue-50 border-blue-200',   depart: 'bg-blue-500 text-white' },
  { dot: 'bg-emerald-500',header: 'text-emerald-700',added: 'bg-emerald-50 border-emerald-200',depart: 'bg-emerald-500 text-white' },
  { dot: 'bg-orange-500', header: 'text-orange-700', added: 'bg-orange-50 border-orange-200',depart: 'bg-orange-500 text-white' },
  { dot: 'bg-violet-500', header: 'text-violet-700', added: 'bg-violet-50 border-violet-200',depart: 'bg-violet-500 text-white' },
  { dot: 'bg-rose-500',   header: 'text-rose-700',   added: 'bg-rose-50 border-rose-200',   depart: 'bg-rose-500 text-white' },
  { dot: 'bg-amber-500',  header: 'text-amber-700',  added: 'bg-amber-50 border-amber-200', depart: 'bg-amber-500 text-white' },
  { dot: 'bg-cyan-500',   header: 'text-cyan-700',   added: 'bg-cyan-50 border-cyan-200',   depart: 'bg-cyan-500 text-white' },
  { dot: 'bg-indigo-500', header: 'text-indigo-700', added: 'bg-indigo-50 border-indigo-200',depart: 'bg-indigo-500 text-white' },
  { dot: 'bg-lime-600',   header: 'text-lime-700',   added: 'bg-lime-50 border-lime-200',   depart: 'bg-lime-600 text-white' },
  { dot: 'bg-teal-500',   header: 'text-teal-700',   added: 'bg-teal-50 border-teal-200',   depart: 'bg-teal-500 text-white' },
] as const;

const MODE_LABELS: Record<string, string> = {
  auto: 'Automatique',
  manual: 'Manuel',
  corrected: 'Corrigée IA',
};
const MODE_COLORS: Record<string, string> = {
  auto: 'bg-primary/10 text-primary border-primary/20',
  manual: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  corrected: 'bg-violet-50 text-violet-700 border-violet-200',
};

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
}

// Haversine in km
function haversine(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const R = 6371;
  const dLat = ((bLat - aLat) * Math.PI) / 180;
  const dLng = ((bLng - aLng) * Math.PI) / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos((aLat * Math.PI) / 180) * Math.cos((bLat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.asin(Math.sqrt(a));
}

function calcDist(stops: SavedStop[]): number {
  let d = 0;
  for (let i = 1; i < stops.length; i++) d += haversine(stops[i - 1].lat, stops[i - 1].lng, stops[i].lat, stops[i].lng);
  return Math.round(d * 10) / 10;
}

// ── Draggable stop item (grip-handle only) ───────────────────────────────────
interface DraggableEditStopProps {
  stop: SavedStop;
  idx: number;
  total: number;
  onRemove: () => void;
}
function DraggableEditStop({ stop, idx, total, onRemove }: DraggableEditStopProps) {
  const controls = useDragControls();
  return (
    <Reorder.Item
      value={stop}
      dragListener={false}
      dragControls={controls}
      as="div"
      className="flex items-center gap-1.5 group rounded-lg px-2 py-1.5 bg-orange-50/50 border border-orange-100 hover:bg-orange-50 hover:border-orange-200 transition-all cursor-default select-none"
      whileDrag={{ scale: 1.02, boxShadow: '0 4px 16px rgba(0,0,0,0.13)', zIndex: 50, position: 'relative' }}
    >
      {/* Grip handle — drag starts here */}
      <span
        onPointerDown={e => { e.preventDefault(); controls.start(e); }}
        className="touch-none cursor-grab active:cursor-grabbing flex items-center justify-center w-5 h-5 shrink-0 text-orange-300 hover:text-orange-500 transition-colors"
      >
        <GripVertical className="w-3.5 h-3.5" />
      </span>

      {/* Order badge */}
      <div className={cn(
        "w-5 h-5 rounded-full flex items-center justify-center text-[9px] font-bold shrink-0",
        idx === 0 ? "bg-primary text-white" : idx === total - 1 ? "bg-sky-500 text-white" : "bg-white border border-gray-200 text-gray-600"
      )}>
        {idx === 0 ? '⚑' : idx === total - 1 ? '★' : idx + 1}
      </div>

      {/* Name */}
      <div className="flex-1 min-w-0">
        <span className="text-xs font-medium text-foreground truncate block">{stop.name}</span>
        <span className="text-[9px] text-muted-foreground">{stop.postalCode}</span>
      </div>

      {/* Remove */}
      <button
        onClick={onRemove}
        className="w-5 h-5 flex items-center justify-center rounded text-rose-300 hover:text-white hover:bg-rose-500 transition-colors shrink-0"
        title="Supprimer cet arrêt"
      >
        <X className="w-3 h-3" />
      </button>
    </Reorder.Item>
  );
}

export function SavedToursPanel({ onViewOnMap, onEndPointChanged, onRebalanceMap }: SavedToursPanelProps) {
  const [tours, setTours] = useState<SavedTour[]>([]);
  const [loading, setLoading] = useState(true);
  const [sort, setSort] = useState<SortKey>('date_desc');
  const [showSort, setShowSort] = useState(false);

  const [renamingId, setRenamingId] = useState<number | null>(null);
  const [renameValue, setRenameValue] = useState('');

  const [compareIds, setCompareIds] = useState<number[]>([]);
  const [compareMode, setCompareMode] = useState(false);

  // Local editable stops in compare mode — indexed by position in compareTours
  const [localStops, setLocalStops] = useState<SavedStop[][]>([]);
  const [isRebalancing, setIsRebalancing] = useState(false);
  const [aiReasoning, setAiReasoning] = useState('');
  const [savingTours, setSavingTours] = useState<boolean[]>([]);
  const [savedTours, setSavedTours] = useState<boolean[]>([]);
  // Inline transfer menu: { tourIdx, stopIdx }
  const [transferMenu, setTransferMenu] = useState<{ tourIdx: number; stopIdx: number } | null>(null);

  // ── Quick inline stop deletion (expand stop list on card) ───────────────
  const [expandedStopsTourId, setExpandedStopsTourId] = useState<number | null>(null);
  const [deletingStopId, setDeletingStopId] = useState<string | null>(null); // "tourId:stopIdx"

  // ── Edit stops ──────────────────────────────────────────────────────────
  const [editingTourId, setEditingTourId] = useState<number | null>(null);
  const [editStops, setEditStops] = useState<SavedStop[]>([]);
  const [editSaving, setEditSaving] = useState(false);
  const [editSaved, setEditSaved] = useState(false);
  const [editQuery, setEditQuery] = useState('');
  const [editResults, setEditResults] = useState<Array<{nom:string;codePostal:string;departement:string;lat:number;lng:number}>>([]);
  const [editFetching, setEditFetching] = useState(false);
  const [editSearchOpen, setEditSearchOpen] = useState(false);

  // ── Endpoint editor ─────────────────────────────────────────────────────
  const [endpointEditId, setEndpointEditId] = useState<number | null>(null);
  const [endpointQuery, setEndpointQuery] = useState('');
  const [endpointResults, setEndpointResults] = useState<Array<{nom:string;codePostal:string;departement:string;lat:number;lng:number}>>([]);
  const [endpointFetching, setEndpointFetching] = useState(false);
  const [endpointSavingId, setEndpointSavingId] = useState<number | null>(null);

  // ── Optimize single tour ────────────────────────────────────────────────
  const [optimizingId, setOptimizingId] = useState<number | null>(null);
  const [optimizeResults, setOptimizeResults] = useState<Record<number, {
    stops: SavedStop[];
    totalDistance: number;
    origDistance: number;
    improvement: number;
    raisonnement: string;
  }>>({});
  const [savingOptimizedId, setSavingOptimizedId] = useState<number | null>(null);
  const [savedOptimizedIds, setSavedOptimizedIds] = useState<Set<number>>(new Set());

  const fetchTours = useCallback(async (s = sort) => {
    setLoading(true);
    try {
      const res = await fetch(`${BASE}/api/tours?sort=${s}`);
      const data = await res.json();
      setTours(data);
    } finally {
      setLoading(false);
    }
  }, [sort]);

  useEffect(() => { fetchTours(sort); }, [sort]);

  const handleDelete = async (id: number) => {
    await fetch(`${BASE}/api/tours/${id}`, { method: 'DELETE' });
    setTours(t => t.filter(x => x.id !== id));
    setCompareIds(c => c.filter(x => x !== id));
  };

  const handleRename = async (id: number) => {
    if (!renameValue.trim()) { setRenamingId(null); return; }
    const res = await fetch(`${BASE}/api/tours/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: renameValue.trim() }),
    });
    const updated = await res.json();
    setTours(t => t.map(x => x.id === id ? { ...x, name: updated.name } : x));
    setRenamingId(null);
  };

  const handleOptimize = async (tour: SavedTour) => {
    setOptimizingId(tour.id);
    setOptimizeResults(prev => { const n = { ...prev }; delete n[tour.id]; return n; });
    try {
      const res = await fetch(`${BASE}/api/tours/optimize`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stops: tour.stops, name: tour.name }),
      });
      if (res.ok) {
        const data = await res.json();
        setOptimizeResults(prev => ({ ...prev, [tour.id]: data }));
      }
    } finally {
      setOptimizingId(null);
    }
  };

  const handleSaveOptimized = async (tour: SavedTour) => {
    const result = optimizeResults[tour.id];
    if (!result) return;
    setSavingOptimizedId(tour.id);
    try {
      const res = await fetch(`${BASE}/api/tours/${tour.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: tour.name,
          stops: result.stops,
          totalDistance: result.totalDistance,
          stopCount: result.stops.length,
        }),
      });
      if (res.ok) {
        const updated = await res.json();
        // Update tour card immediately with new distance/stops
        setTours(t => t.map(x => x.id === tour.id ? updated : x));
        // Show "Enregistrée!" briefly, then close panel
        setSavedOptimizedIds(prev => new Set([...prev, tour.id]));
        setTimeout(() => {
          setOptimizeResults(prev => { const n = { ...prev }; delete n[tour.id]; return n; });
          setSavedOptimizedIds(prev => { const s = new Set(prev); s.delete(tour.id); return s; });
        }, 900);
      }
    } finally {
      setSavingOptimizedId(null);
    }
  };

  // ── Edit stops handlers ──────────────────────────────────────────────────

  const openEdit = (tour: SavedTour) => {
    setEditingTourId(tour.id);
    setEditStops([...tour.stops].sort((a, b) => a.order - b.order));
    setEditSaved(false);
    setEditQuery('');
    setEditResults([]);
    setEditSearchOpen(false);
  };

  const closeEdit = () => {
    setEditingTourId(null);
    setEditStops([]);
    setEditQuery('');
    setEditResults([]);
    setEditSearchOpen(false);
  };

  const moveEditStop = (idx: number, dir: 'up' | 'down') => {
    setEditStops(prev => {
      const arr = [...prev];
      const swap = dir === 'up' ? idx - 1 : idx + 1;
      if (swap < 0 || swap >= arr.length) return prev;
      [arr[idx], arr[swap]] = [arr[swap], arr[idx]];
      return arr.map((s, i) => ({ ...s, order: i + 1 }));
    });
  };

  const removeEditStop = (idx: number) => {
    setEditStops(prev => prev.filter((_, i) => i !== idx).map((s, i) => ({ ...s, order: i + 1 })));
  };

  const addEditStop = (commune: { nom: string; codePostal: string; departement: string; lat: number; lng: number }) => {
    setEditStops(prev => [
      ...prev,
      { name: commune.nom, postalCode: commune.codePostal, lat: commune.lat, lng: commune.lng, order: prev.length + 1 },
    ]);
    setEditQuery('');
    setEditResults([]);
    setEditSearchOpen(false);
  };

  // ── Quick inline stop deletion ───────────────────────────────────────────
  const handleQuickDeleteStop = async (tourId: number, stopIdx: number) => {
    const tour = tours.find(t => t.id === tourId);
    if (!tour) return;
    const key = `${tourId}:${stopIdx}`;
    setDeletingStopId(key);
    const sorted = [...tour.stops].sort((a, b) => a.order - b.order);
    const newStops = sorted.filter((_, i) => i !== stopIdx).map((s, i) => ({ ...s, order: i + 1 }));
    const dist = calcDist(newStops);
    try {
      const res = await fetch(`${BASE}/api/tours/${tourId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: tour.name, stops: newStops, totalDistance: dist, stopCount: newStops.length }),
      });
      if (res.ok) {
        const updated = await res.json();
        setTours(prev => prev.map(t => t.id === tourId ? updated : t));
        // If also in edit mode for same tour, sync editStops
        if (editingTourId === tourId) {
          setEditStops(newStops);
        }
      }
    } finally {
      setDeletingStopId(null);
    }
  };

  const handleSaveEdit = async () => {
    if (!editingTourId) return;
    const tour = tours.find(t => t.id === editingTourId);
    if (!tour) return;
    setEditSaving(true);
    const dist = calcDist(editStops);
    try {
      const res = await fetch(`${BASE}/api/tours/${editingTourId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: tour.name, stops: editStops, totalDistance: dist, stopCount: editStops.length }),
      });
      if (res.ok) {
        const updated = await res.json();
        setTours(prev => prev.map(t => t.id === editingTourId ? updated : t));
        setEditSaved(true);
        setTimeout(() => { closeEdit(); }, 800);
      }
    } finally {
      setEditSaving(false);
    }
  };

  // Save a new endpoint for a tour
  const handleSaveEndpoint = async (tour: SavedTour, commune: { nom: string; codePostal: string; lat: number; lng: number }) => {
    const newEndPoint: TourEndPoint = { type: 'other', name: commune.nom, postalCode: commune.codePostal, lat: commune.lat, lng: commune.lng };
    setEndpointSavingId(tour.id);
    try {
      const res = await fetch(`${BASE}/api/tours/${tour.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: tour.name, endPoint: newEndPoint }),
      });
      if (res.ok) {
        const updated: SavedTour = await res.json();
        setTours(prev => prev.map(t => t.id === tour.id ? updated : t));
        onEndPointChanged?.(updated);
      }
    } finally {
      setEndpointSavingId(null);
      setEndpointEditId(null);
      setEndpointQuery('');
      setEndpointResults([]);
    }
  };

  // Remove endpoint from a tour
  const handleRemoveEndpoint = async (tour: SavedTour) => {
    setEndpointSavingId(tour.id);
    try {
      const res = await fetch(`${BASE}/api/tours/${tour.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: tour.name, endPoint: null }),
      });
      if (res.ok) {
        const updated: SavedTour = await res.json();
        setTours(prev => prev.map(t => t.id === tour.id ? updated : t));
        onEndPointChanged?.(updated);
      }
    } finally {
      setEndpointSavingId(null);
    }
  };

  // Debounced commune search for edit panel
  useEffect(() => {
    if (editQuery.length < 2) { setEditResults([]); setEditSearchOpen(false); return; }
    setEditFetching(true);
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`${BASE}/api/search-communes?q=${encodeURIComponent(editQuery)}&limit=6`);
        const data = await res.json();
        setEditResults(data.communes ?? []);
        setEditSearchOpen(true);
      } finally {
        setEditFetching(false);
      }
    }, 280);
    return () => clearTimeout(t);
  }, [editQuery]);

  // Debounced commune search for endpoint editor
  useEffect(() => {
    if (endpointQuery.length < 2) { setEndpointResults([]); return; }
    setEndpointFetching(true);
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`${BASE}/api/search-communes?q=${encodeURIComponent(endpointQuery)}&limit=6`);
        const data = await res.json();
        setEndpointResults(data.communes ?? []);
      } finally {
        setEndpointFetching(false);
      }
    }, 280);
    return () => clearTimeout(t);
  }, [endpointQuery]);

  const toggleCompare = (id: number) => {
    setCompareIds(prev => {
      if (prev.includes(id)) return prev.filter(x => x !== id);
      if (prev.length >= 10) return prev; // max 10 tours
      return [...prev, id];
    });
  };

  const compareTours = tours.filter(t => compareIds.includes(t.id));

  // Init local stops whenever the selected tours change
  useEffect(() => {
    if (compareTours.length >= 2) {
      setLocalStops(compareTours.map(t => [...t.stops]));
      setAiReasoning('');
      setSavingTours(compareTours.map(() => false));
      setSavedTours(compareTours.map(() => false));
      setTransferMenu(null);
    }
  }, [compareIds.join(','), compareTours.length]);

  // Per-tour distances
  const localDists = useMemo(() => localStops.map(calcDist), [localStops]);

  // Transfer stop from one tour to another
  const transferStop = (fromTourIdx: number, stopIdx: number, toTourIdx: number) => {
    setLocalStops(prev => {
      const next = prev.map(arr => [...arr]);
      const [moved] = next[fromTourIdx].splice(stopIdx, 1);
      next[toTourIdx] = [...next[toTourIdx], { ...moved, order: next[toTourIdx].length + 1 }];
      return next;
    });
    setTransferMenu(null);
  };

  const resetLocal = () => {
    if (compareTours.length < 2) return;
    setLocalStops(compareTours.map(t => [...t.stops]));
    setAiReasoning('');
    setSavedTours(compareTours.map(() => false));
    setTransferMenu(null);
  };

  const handleAiRebalance = async () => {
    if (compareTours.length < 2) return;
    setIsRebalancing(true);
    setAiReasoning('');
    try {
      const res = await fetch(`${BASE}/api/tours/rebalance-multi`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tours: compareTours.map((t, ti) => ({
            id: t.id,
            name: t.name,
            stops: localStops[ti] ?? t.stops,
            depot: t.depot ?? null,
          })),
        }),
      });
      if (!res.ok) throw new Error('API error');
      const data = await res.json();
      if (Array.isArray(data.tours)) {
        // data.tours is ordered by tourId — map back by id
        const newStops = compareTours.map(t => {
          const found = data.tours.find((dt: { id: number; stops: SavedStop[] }) => dt.id === t.id);
          return found ? found.stops : (localStops[compareTours.indexOf(t)] ?? t.stops);
        });
        setLocalStops(newStops);
      }
      if (data.raisonnement) setAiReasoning(data.raisonnement);
      setSavedTours(compareTours.map(() => false));
    } finally {
      setIsRebalancing(false);
    }
  };

  const handleSaveTour = async (tourIdx: number) => {
    const tour = compareTours[tourIdx];
    const stops = localStops[tourIdx] ?? [];
    const dist = localDists[tourIdx] ?? 0;

    setSavingTours(prev => { const n = [...prev]; n[tourIdx] = true; return n; });
    try {
      await fetch(`${BASE}/api/tours/${tour.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: tour.name, stops, totalDistance: dist, stopCount: stops.length }),
      });
      setSavedTours(prev => { const n = [...prev]; n[tourIdx] = true; return n; });
      setTours(prev => prev.map(t => t.id === tour.id
        ? { ...t, stops, totalDistance: dist, stopCount: stops.length }
        : t
      ));
      setTimeout(() => setSavedTours(prev => { const n = [...prev]; n[tourIdx] = false; return n; }), 3000);
    } finally {
      setSavingTours(prev => { const n = [...prev]; n[tourIdx] = false; return n; });
    }
  };

  // Per-tour has-changes and diff sets
  const compareIdsKey = compareIds.join(',');
  const hasChanges = useMemo(() =>
    compareTours.map((t, ti) => {
      const orig = t.stops.map(s => s.name).sort().join('|');
      const curr = (localStops[ti] ?? []).map(s => s.name).sort().join('|');
      return orig !== curr;
    }),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [localStops, compareIdsKey]);

  const origNames = useMemo(() =>
    compareTours.map(t => new Set(t.stops.map(s => s.name))),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [compareIdsKey]);

  const currNames = useMemo(() =>
    localStops.map(stops => new Set(stops.map(s => s.name))),
  [localStops]);

  // ── Estimation du nombre de villages à transférer ───────────────────────────
  // Calculé purement à partir des tailles actuelles des tournées.
  // min = villages en excédent absolu (au-delà du max autorisé)
  // max = villages que l'IA pourrait bouger (au-delà de la cible)
  const rebalanceEstimate = useMemo(() => {
    if (localStops.length < 2) return null;
    const total = localStops.reduce((s, t) => s + t.length, 0);
    const n = localStops.length;
    const target = total / n;
    const tolerance = Math.max(2, Math.ceil(total * 0.15));
    const targetMin = Math.max(1, Math.floor(target - tolerance));
    const targetMax = Math.ceil(target + tolerance);

    let mustMove = 0;   // excédent absolu : DOIT bouger
    let couldMove = 0;  // excédent relatif : PEUT bouger
    const perTour = localStops.map(stops => {
      const count = stops.length;
      const excess = count - Math.round(target);     // positif = trop, négatif = manque
      const mustGive = Math.max(0, count - targetMax); // stops obligatoirement à céder
      const mayGive  = Math.max(0, count - targetMin); // stops potentiellement à céder
      const mustGet  = Math.max(0, targetMin - count); // stops obligatoirement à recevoir
      const mayGet   = Math.max(0, Math.round(target) - count); // stops potentiellement à recevoir
      mustMove += mustGive;
      couldMove += mayGive;
      return { count, excess, mustGive, mayGive, mustGet, mayGet, target: Math.round(target), targetMin, targetMax };
    });
    const isBalanced = mustMove === 0 && couldMove === 0;
    return { min: mustMove, max: couldMove, perTour, target: Math.round(target), targetMin, targetMax, isBalanced };
  }, [localStops]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-muted-foreground">
        <Loader2 className="w-6 h-6 animate-spin mr-2" />
        Chargement…
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">

      {/* Header */}
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-display font-semibold text-foreground flex items-center gap-2">
          <Bookmark className="w-5 h-5 text-primary" />
          Mes tournées
          {tours.length > 0 && (
            <span className="text-sm font-normal text-muted-foreground">({tours.length})</span>
          )}
        </h2>

        <div className="flex items-center gap-2">
          {tours.length >= 2 && (
            <button
              onClick={() => { setCompareMode(m => !m); setCompareIds([]); setAiReasoning(''); }}
              className={cn(
                "flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-lg border transition-all",
                compareMode
                  ? "bg-primary text-white border-primary"
                  : "bg-white text-muted-foreground border-border hover:border-primary/50 hover:text-primary"
              )}
            >
              <GitCompare className="w-3.5 h-3.5" />
              Comparer
            </button>
          )}

          {/* Sort */}
          <div className="relative">
            <button
              onClick={() => setShowSort(s => !s)}
              className="flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-lg border border-border bg-white text-muted-foreground hover:border-primary/50 hover:text-primary transition-all"
            >
              <ArrowUpDown className="w-3.5 h-3.5" />
              Trier
            </button>
            <AnimatePresence>
              {showSort && (
                <motion.div
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.15 }}
                  className="absolute right-0 top-9 z-50 bg-white border border-border rounded-xl shadow-xl py-1 min-w-[150px]"
                >
                  {SORT_OPTIONS.map(opt => (
                    <button
                      key={opt.value}
                      onClick={() => { setSort(opt.value); setShowSort(false); }}
                      className={cn(
                        "w-full text-left px-3 py-2 text-xs font-medium transition-colors flex items-center gap-2",
                        sort === opt.value
                          ? "bg-primary/8 text-primary font-bold"
                          : "text-foreground hover:bg-secondary/60"
                      )}
                    >
                      {sort === opt.value && <Check className="w-3 h-3 shrink-0" />}
                      {opt.label}
                    </button>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>

      {/* Compare hint */}
      {compareMode && (
        <div className="bg-primary/5 border border-primary/15 rounded-xl px-3 py-2.5 text-xs text-primary font-medium flex items-center gap-2">
          <GitCompare className="w-3.5 h-3.5 shrink-0" />
          {compareIds.length === 0 && "Sélectionnez 2 à 10 tournées à comparer"}
          {compareIds.length === 1 && "Sélectionnez au moins une 2ème tournée (10 max)"}
          {compareIds.length >= 2 && compareIds.length < 10 && `${compareIds.length} tournées sélectionnées — rééquilibrez avec l'IA ou ajoutez-en d'autres`}
          {compareIds.length === 10 && "10 tournées sélectionnées (maximum atteint)"}
        </div>
      )}

      {/* Empty state */}
      {tours.length === 0 && (
        <div className="flex flex-col items-center justify-center py-16 text-center gap-3">
          <div className="w-14 h-14 rounded-2xl bg-secondary flex items-center justify-center">
            <Inbox className="w-7 h-7 text-muted-foreground/50" />
          </div>
          <p className="text-sm font-semibold text-muted-foreground">Aucune tournée enregistrée</p>
          <p className="text-xs text-muted-foreground/70 max-w-[220px]">
            Générez ou corrigez une tournée, puis cliquez sur "Enregistrer" pour la retrouver ici.
          </p>
        </div>
      )}

      {/* Tour list */}
      <div className="flex flex-col gap-2">
        <AnimatePresence initial={false}>
          {tours.map((tour) => {
            const isSelected = compareIds.includes(tour.id);
            return (
              <motion.div
                key={tour.id}
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, height: 0, marginBottom: 0 }}
                transition={{ duration: 0.2 }}
                className={cn(
                  "bg-white border rounded-xl p-3.5 shadow-sm transition-all",
                  isSelected && compareMode ? "border-primary ring-2 ring-primary/20" : "border-border/70 hover:border-primary/30 hover:shadow-md"
                )}
              >
                {/* Top row */}
                <div className="flex items-start gap-2">
                  {/* Compare checkbox */}
                  {compareMode && (
                    <button
                      onClick={() => toggleCompare(tour.id)}
                      disabled={!isSelected && compareIds.length >= 10}
                      className="mt-0.5 text-primary disabled:text-muted-foreground/30 transition-colors"
                    >
                      {isSelected ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4" />}
                    </button>
                  )}

                  <div className="flex-1 min-w-0">
                    {/* Name / rename */}
                    {renamingId === tour.id ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          autoFocus
                          value={renameValue}
                          onChange={e => setRenameValue(e.target.value)}
                          onKeyDown={e => {
                            if (e.key === 'Enter') handleRename(tour.id);
                            if (e.key === 'Escape') setRenamingId(null);
                          }}
                          className="flex-1 text-sm font-semibold border-b-2 border-primary bg-transparent outline-none py-0.5"
                        />
                        <button onClick={() => handleRename(tour.id)} className="text-primary hover:text-primary/70">
                          <Check className="w-4 h-4" />
                        </button>
                        <button onClick={() => setRenamingId(null)} className="text-muted-foreground hover:text-foreground">
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ) : (
                      <p className="text-sm font-bold text-foreground truncate leading-tight">{tour.name}</p>
                    )}

                    {/* Meta */}
                    <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                      <span className={cn("text-[10px] font-bold px-1.5 py-0.5 rounded-md border", MODE_COLORS[tour.mode] ?? MODE_COLORS.auto)}>
                        {MODE_LABELS[tour.mode] ?? tour.mode}
                      </span>
                      <span className="text-[10px] text-muted-foreground flex items-center gap-0.5">
                        <Calendar className="w-3 h-3" /> {formatDate(tour.createdAt)}
                      </span>
                      {(tour.region || tour.department) && (
                        <span className="text-[10px] text-muted-foreground flex items-center gap-0.5">
                          <MapPin className="w-3 h-3" /> {tour.department || tour.region}
                        </span>
                      )}
                      {tour.depot && (
                        <span className="text-[10px] text-amber-600 font-medium flex items-center gap-0.5 bg-amber-50 px-1.5 py-0.5 rounded-md border border-amber-200">
                          <Home className="w-3 h-3" /> {tour.depot.name}
                        </span>
                      )}
                      {tour.endPoint && tour.endPoint.type === 'other' && (
                        <span className="text-[10px] text-sky-600 font-medium flex items-center gap-0.5 bg-sky-50 px-1.5 py-0.5 rounded-md border border-sky-200">
                          <CornerDownRight className="w-3 h-3" /> {tour.endPoint.name}
                        </span>
                      )}
                    </div>

                    {/* Stats */}
                    <div className="flex items-center gap-3 mt-2">
                      <div className="flex items-center gap-1 text-xs text-muted-foreground">
                        <Route className="w-3.5 h-3.5 text-primary/60" />
                        <span className="font-bold text-foreground">{tour.totalDistance} km</span>
                      </div>
                      <button
                        onClick={() => setExpandedStopsTourId(prev => prev === tour.id ? null : tour.id)}
                        className={cn(
                          "flex items-center gap-1 text-xs text-muted-foreground rounded-md px-1 -mx-1 py-0.5 transition-colors",
                          expandedStopsTourId === tour.id
                            ? "text-rose-600 bg-rose-50"
                            : "hover:text-rose-600 hover:bg-rose-50"
                        )}
                        title="Afficher / masquer les arrêts"
                      >
                        <MapPin className="w-3.5 h-3.5 text-primary/60" />
                        <span className="font-bold text-foreground">{tour.stopCount}</span>
                        <span>étapes</span>
                        <ChevronDown className={cn("w-3 h-3 transition-transform", expandedStopsTourId === tour.id && "rotate-180")} />
                      </button>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      onClick={() => onViewOnMap(tour)}
                      title="Voir sur la carte"
                      className="w-7 h-7 flex items-center justify-center rounded-lg text-muted-foreground hover:text-primary hover:bg-primary/10 transition-colors"
                    >
                      <Map className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => handleOptimize(tour)}
                      disabled={optimizingId === tour.id}
                      title="Optimiser avec l'IA"
                      className="w-7 h-7 flex items-center justify-center rounded-lg text-muted-foreground hover:text-violet-600 hover:bg-violet-50 transition-colors disabled:opacity-50"
                    >
                      {optimizingId === tour.id
                        ? <Loader2 className="w-3.5 h-3.5 animate-spin text-violet-500" />
                        : <Sparkles className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      onClick={() => editingTourId === tour.id ? closeEdit() : openEdit(tour)}
                      title="Modifier les arrêts"
                      className={cn(
                        "w-7 h-7 flex items-center justify-center rounded-lg transition-colors",
                        editingTourId === tour.id
                          ? "text-orange-600 bg-orange-50 hover:bg-orange-100"
                          : "text-muted-foreground hover:text-orange-600 hover:bg-orange-50"
                      )}
                    >
                      <ListOrdered className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => { setRenamingId(tour.id); setRenameValue(tour.name); }}
                      title="Renommer"
                      className="w-7 h-7 flex items-center justify-center rounded-lg text-muted-foreground hover:text-primary hover:bg-primary/10 transition-colors"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => {
                        if (endpointEditId === tour.id) {
                          setEndpointEditId(null); setEndpointQuery(''); setEndpointResults([]);
                        } else {
                          setEndpointEditId(tour.id); setEndpointQuery(''); setEndpointResults([]);
                        }
                      }}
                      title="Fin de tournée"
                      className={cn(
                        "w-7 h-7 flex items-center justify-center rounded-lg transition-colors",
                        endpointEditId === tour.id
                          ? "text-sky-600 bg-sky-50 hover:bg-sky-100"
                          : "text-muted-foreground hover:text-sky-600 hover:bg-sky-50"
                      )}
                    >
                      <CornerDownRight className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => handleDelete(tour.id)}
                      title="Supprimer"
                      className="w-7 h-7 flex items-center justify-center rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* ── Quick inline stop list (delete mode) ── */}
                <AnimatePresence>
                  {expandedStopsTourId === tour.id && (
                    <motion.div
                      key={`stops-${tour.id}`}
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.22 }}
                      className="overflow-hidden"
                    >
                      <div className="mt-2.5 pt-2.5 border-t border-rose-200">
                        <div className="flex items-center justify-between mb-1.5">
                          <span className="text-[10px] font-bold text-rose-700 flex items-center gap-1">
                            <Trash2 className="w-3 h-3" />
                            Supprimer des arrêts
                          </span>
                          <span className="text-[10px] text-muted-foreground">Cliquez × pour retirer un village</span>
                        </div>
                        <div className="flex flex-col gap-0.5 max-h-56 overflow-y-auto">
                          {[...tour.stops].sort((a, b) => a.order - b.order).map((stop, idx) => {
                            const key = `${tour.id}:${idx}`;
                            const isDeleting = deletingStopId === key;
                            return (
                              <div
                                key={`${stop.postalCode}-${stop.name}-${idx}`}
                                className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-rose-50/40 border border-rose-100 hover:bg-rose-50 hover:border-rose-200 transition-colors group"
                              >
                                <div className={cn(
                                  "w-4 h-4 rounded-full flex items-center justify-center text-[9px] font-bold shrink-0",
                                  idx === 0 ? "bg-primary text-white" : idx === tour.stops.length - 1 ? "bg-sky-500 text-white" : "bg-white border border-gray-200 text-gray-600"
                                )}>
                                  {idx === 0 ? '⚑' : idx === tour.stops.length - 1 ? '★' : idx + 1}
                                </div>
                                <div className="flex-1 min-w-0">
                                  <span className="text-xs font-medium text-foreground truncate block">{stop.name}</span>
                                  <span className="text-[9px] text-muted-foreground">{stop.postalCode}</span>
                                </div>
                                <button
                                  onClick={() => handleQuickDeleteStop(tour.id, idx)}
                                  disabled={!!deletingStopId}
                                  title="Supprimer cet arrêt"
                                  className="w-6 h-6 flex items-center justify-center rounded-md text-rose-400 hover:text-white hover:bg-rose-500 border border-transparent hover:border-rose-500 transition-colors disabled:opacity-40 shrink-0"
                                >
                                  {isDeleting
                                    ? <Loader2 className="w-3 h-3 animate-spin" />
                                    : <X className="w-3 h-3" />}
                                </button>
                              </div>
                            );
                          })}
                          {tour.stops.length === 0 && (
                            <p className="text-xs text-muted-foreground/60 text-center py-3">Aucun arrêt dans cette tournée</p>
                          )}
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* ── Endpoint editor panel ── */}
                <AnimatePresence>
                  {endpointEditId === tour.id && (
                    <motion.div
                      key={`ep-${tour.id}`}
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.22 }}
                      className="overflow-hidden"
                    >
                      <div className="mt-2.5 pt-2.5 border-t border-sky-200">
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-xs font-bold text-sky-700 flex items-center gap-1.5">
                            <CornerDownRight className="w-3.5 h-3.5" />
                            Fin de tournée
                          </span>
                          <div className="flex items-center gap-1.5">
                            {tour.endPoint && tour.endPoint.type === 'other' && (
                              <button
                                onClick={() => handleRemoveEndpoint(tour)}
                                disabled={endpointSavingId === tour.id}
                                title="Retirer le point de retour"
                                className="flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium bg-sky-100 text-sky-700 border border-sky-200 hover:bg-red-50 hover:text-red-600 hover:border-red-200 transition-colors"
                              >
                                {endpointSavingId === tour.id
                                  ? <Loader2 className="w-3 h-3 animate-spin" />
                                  : <><X className="w-3 h-3" /> {tour.endPoint.name}</>}
                              </button>
                            )}
                            <button
                              onClick={() => { setEndpointEditId(null); setEndpointQuery(''); setEndpointResults([]); }}
                              className="w-6 h-6 flex items-center justify-center rounded-lg text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* Search box */}
                        <div className="relative">
                          <div className="flex items-center gap-1.5 px-2 py-1.5 rounded-lg border border-sky-200 bg-sky-50/50 focus-within:border-sky-400 focus-within:ring-1 focus-within:ring-sky-200 transition-all">
                            {endpointFetching
                              ? <Loader2 className="w-3.5 h-3.5 text-sky-400 animate-spin shrink-0" />
                              : <Search className="w-3.5 h-3.5 text-sky-400 shrink-0" />}
                            <input
                              autoFocus
                              className="flex-1 text-xs bg-transparent outline-none placeholder:text-muted-foreground/60"
                              placeholder="Rechercher une commune…"
                              value={endpointQuery}
                              onChange={e => setEndpointQuery(e.target.value)}
                            />
                          </div>

                          {/* Results */}
                          {endpointResults.length > 0 && (
                            <div className="mt-1 rounded-lg border border-sky-200 bg-white shadow-sm overflow-hidden">
                              {endpointResults.map(c => (
                                <button
                                  key={`${c.codePostal}-${c.nom}`}
                                  onClick={() => handleSaveEndpoint(tour, c)}
                                  disabled={endpointSavingId === tour.id}
                                  className="w-full flex items-center justify-between px-2.5 py-1.5 text-xs hover:bg-sky-50 transition-colors border-b border-sky-50 last:border-0"
                                >
                                  <span className="font-medium text-foreground">{c.nom}</span>
                                  <span className="text-muted-foreground ml-2 shrink-0">{c.codePostal} · {c.departement}</span>
                                </button>
                              ))}
                            </div>
                          )}
                          {endpointQuery.length >= 2 && !endpointFetching && endpointResults.length === 0 && (
                            <p className="text-[10px] text-muted-foreground mt-1.5 px-1">Aucun résultat</p>
                          )}
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* ── Edit stops panel ── */}
                <AnimatePresence>
                  {editingTourId === tour.id && (
                    <motion.div
                      key={`edit-${tour.id}`}
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.25 }}
                      className="overflow-hidden"
                    >
                      <div className="mt-2.5 pt-2.5 border-t border-orange-200">
                        {/* Header */}
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-xs font-bold text-orange-700 flex items-center gap-1.5">
                            <ListOrdered className="w-3.5 h-3.5" />
                            Modifier les arrêts
                            <span className="font-normal text-orange-500">({editStops.length})</span>
                          </span>
                          <div className="flex items-center gap-1.5">
                            <span className="text-[10px] text-muted-foreground">{calcDist(editStops)} km</span>
                            <button
                              onClick={handleSaveEdit}
                              disabled={editSaving || editSaved || editStops.length === 0}
                              className={cn(
                                "flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold border transition-all",
                                editSaved
                                  ? "bg-emerald-100 text-emerald-700 border-emerald-200"
                                  : editSaving
                                  ? "bg-orange-100 text-orange-400 border-orange-200 cursor-not-allowed"
                                  : "bg-orange-600 text-white border-orange-600 hover:bg-orange-700"
                              )}
                            >
                              {editSaved
                                ? <><Check className="w-3 h-3" /> Sauvegardée</>
                                : editSaving
                                ? <><Loader2 className="w-3 h-3 animate-spin" /> Enregistrement…</>
                                : <><Save className="w-3 h-3" /> Sauvegarder</>}
                            </button>
                            <button
                              onClick={closeEdit}
                              className="w-6 h-6 flex items-center justify-center rounded-lg text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* Stop list — drag to reorder */}
                        <Reorder.Group
                          axis="y"
                          values={editStops}
                          onReorder={(newStops) => setEditStops(newStops.map((s, i) => ({ ...s, order: i + 1 })))}
                          as="div"
                          className="flex flex-col gap-0.5 mb-2 max-h-60 overflow-y-auto pr-0.5"
                        >
                          <AnimatePresence initial={false}>
                            {editStops.map((stop, idx) => (
                              <DraggableEditStop
                                key={`${stop.postalCode}-${stop.name}`}
                                stop={stop}
                                idx={idx}
                                total={editStops.length}
                                onRemove={() => removeEditStop(idx)}
                              />
                            ))}
                          </AnimatePresence>
                          {editStops.length === 0 && (
                            <p className="text-xs text-muted-foreground/60 text-center py-3">Aucun arrêt — ajoutez-en ci-dessous</p>
                          )}
                        </Reorder.Group>

                        {/* Add commune search — inline results to avoid overflow-hidden clip */}
                        <div className="flex flex-col">
                          <div className={cn(
                            "flex items-center gap-2 border-2 rounded-xl px-3 py-2 bg-white transition-all",
                            editSearchOpen && editResults.length > 0
                              ? "border-orange-300 rounded-b-none"
                              : "border-orange-100 hover:border-orange-200"
                          )}>
                            {editFetching
                              ? <Loader2 className="w-3.5 h-3.5 text-orange-400 animate-spin shrink-0" />
                              : <Plus className="w-3.5 h-3.5 text-orange-400 shrink-0" />}
                            <input
                              type="text"
                              value={editQuery}
                              onChange={e => setEditQuery(e.target.value)}
                              onFocus={() => editResults.length > 0 && setEditSearchOpen(true)}
                              placeholder="Ajouter une commune…"
                              className="flex-1 text-xs bg-transparent outline-none text-gray-800 placeholder:text-gray-400"
                            />
                            {editQuery && (
                              <button onClick={() => { setEditQuery(''); setEditResults([]); setEditSearchOpen(false); }}
                                className="text-gray-400 hover:text-gray-600 transition-colors">
                                <X className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>

                          {/* Inline results — no absolute positioning, no z-index/overflow issues */}
                          <AnimatePresence>
                            {editSearchOpen && editResults.length > 0 && (
                              <motion.div
                                initial={{ opacity: 0, height: 0 }}
                                animate={{ opacity: 1, height: 'auto' }}
                                exit={{ opacity: 0, height: 0 }}
                                transition={{ duration: 0.15 }}
                                className="overflow-hidden border-2 border-t-0 border-orange-300 rounded-b-xl bg-white"
                              >
                                {editResults.map((c, i) => (
                                  <button
                                    key={`er-${i}`}
                                    onMouseDown={e => { e.preventDefault(); addEditStop(c); }}
                                    className="w-full flex items-center gap-2 px-3 py-2.5 text-left hover:bg-orange-50 transition-colors border-t border-orange-100 first:border-t-0"
                                  >
                                    <Plus className="w-3.5 h-3.5 text-orange-400 shrink-0" />
                                    <span className="flex-1 text-xs font-semibold text-gray-800 truncate">{c.nom}</span>
                                    <span className="text-[10px] text-gray-400 shrink-0">{c.codePostal}</span>
                                    <span className="text-[10px] text-gray-400 shrink-0">{c.departement}</span>
                                  </button>
                                ))}
                              </motion.div>
                            )}
                          </AnimatePresence>
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* ── Optimization result panel ── */}
                <AnimatePresence>
                  {optimizeResults[tour.id] && (() => {
                    const r = optimizeResults[tour.id];
                    const isSaved = savedOptimizedIds.has(tour.id);
                    const isSaving = savingOptimizedId === tour.id;
                    return (
                      <motion.div
                        key={`opt-${tour.id}`}
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.25 }}
                        className="overflow-hidden"
                      >
                        <div className="mt-2.5 pt-2.5 border-t border-primary/10">
                          {/* Header banner */}
                          <div className={cn(
                            "flex items-center gap-2 px-2.5 py-1.5 rounded-lg mb-2",
                            r.improvement > 0
                              ? "bg-emerald-50 border border-emerald-200"
                              : "bg-amber-50 border border-amber-200"
                          )}>
                            <Sparkles className={cn("w-3.5 h-3.5 shrink-0", r.improvement > 0 ? "text-emerald-600" : "text-amber-500")} />
                            <div className="flex-1 min-w-0">
                              {r.improvement > 0 ? (
                                <span className="text-xs font-bold text-emerald-700">
                                  Gain de <span className="text-emerald-600">{r.improvement} km</span>
                                  <span className="font-normal text-emerald-600/80"> · {r.origDistance} → {r.totalDistance} km</span>
                                </span>
                              ) : (
                                <span className="text-xs font-bold text-amber-700">Tournée déjà optimale</span>
                              )}
                              {r.raisonnement && (
                                <p className="text-[10px] text-muted-foreground mt-0.5 italic leading-tight line-clamp-2">{r.raisonnement}</p>
                              )}
                            </div>
                            <button
                              onClick={() => {
                                setOptimizeResults(prev => { const n = { ...prev }; delete n[tour.id]; return n; });
                                setSavedOptimizedIds(prev => { const s = new Set(prev); s.delete(tour.id); return s; });
                              }}
                              title="Fermer"
                              className="w-5 h-5 flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-black/10 transition-colors shrink-0"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>

                          {/* Optimized stop list */}
                          <div className="flex flex-col gap-0.5 max-h-36 overflow-y-auto mb-2.5">
                            {r.stops.map((s, i) => (
                              <div key={s.name} className="flex items-center gap-1.5 px-1.5 py-0.5">
                                <div className={cn(
                                  "w-4 h-4 rounded-full flex items-center justify-center text-[9px] font-bold shrink-0",
                                  i === 0 ? "bg-primary text-white" : "bg-secondary text-muted-foreground"
                                )}>
                                  {i === 0 ? '⚑' : i + 1}
                                </div>
                                <span className="text-xs text-foreground truncate">{s.name}</span>
                                {i < r.stops.length - 1 && (
                                  <ChevronRight className="w-3 h-3 text-muted-foreground/30 shrink-0 ml-auto" />
                                )}
                              </div>
                            ))}
                          </div>

                          {/* Action buttons */}
                          <div className="flex gap-1.5">
                            <button
                              onClick={() => handleSaveOptimized(tour)}
                              disabled={isSaving || isSaved}
                              className={cn(
                                "flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-bold transition-all",
                                isSaved
                                  ? "bg-emerald-100 text-emerald-700 border border-emerald-200"
                                  : isSaving
                                  ? "bg-violet-100 text-violet-400 border border-violet-200 cursor-not-allowed"
                                  : "bg-violet-600 text-white hover:bg-violet-700 shadow-sm shadow-violet-200"
                              )}
                            >
                              {isSaved
                                ? <><Check className="w-3.5 h-3.5" /> Enregistrée !</>
                                : isSaving
                                ? <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Enregistrement…</>
                                : <><Save className="w-3.5 h-3.5" /> Ré-enregistrer</>}
                            </button>
                            <button
                              onClick={() => {
                                setOptimizeResults(prev => { const n = { ...prev }; delete n[tour.id]; return n; });
                                setSavedOptimizedIds(prev => { const s = new Set(prev); s.delete(tour.id); return s; });
                              }}
                              className="px-2.5 py-1.5 rounded-lg text-xs text-muted-foreground hover:text-foreground hover:bg-secondary border border-border/50 transition-colors"
                            >
                              {isSaved ? 'Fermer' : 'Annuler'}
                            </button>
                          </div>
                        </div>
                      </motion.div>
                    );
                  })()}
                </AnimatePresence>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>

      {/* ── Multi-tour Comparison + Rebalancing Panel (2–10 tournées) ── */}
      <AnimatePresence>
        {compareMode && compareIds.length >= 2 && compareTours.length >= 2 && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.3 }}
            className="border-2 border-primary/20 rounded-2xl overflow-hidden bg-gradient-to-br from-primary/3 to-transparent"
          >
            {/* Panel header */}
            <div className="bg-primary/8 px-4 py-2.5 flex items-center justify-between border-b border-primary/15">
              <div className="flex items-center gap-2">
                <GitCompare className="w-4 h-4 text-primary" />
                <span className="text-sm font-bold text-primary">
                  Rééquilibrage · {compareTours.length} tournées
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={resetLocal}
                  title="Réinitialiser"
                  className="w-6 h-6 flex items-center justify-center rounded-lg text-muted-foreground hover:text-primary hover:bg-primary/10 transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={handleAiRebalance}
                  disabled={isRebalancing}
                  className={cn(
                    "flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all",
                    isRebalancing
                      ? "bg-violet-100 text-violet-400 cursor-not-allowed"
                      : "bg-violet-600 text-white hover:bg-violet-700 shadow-sm shadow-violet-200"
                  )}
                >
                  {isRebalancing
                    ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    : <Sparkles className="w-3.5 h-3.5" />}
                  Rééquilibrer avec l'IA
                </button>
                <button
                  onClick={() => { setCompareIds([]); setCompareMode(false); setTransferMenu(null); }}
                  title="Fermer"
                  className="w-6 h-6 flex items-center justify-center rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* AI reasoning */}
            <AnimatePresence>
              {aiReasoning && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  className="border-b border-primary/10 bg-violet-50/60 px-4 py-2.5 flex items-start gap-2"
                >
                  <Info className="w-3.5 h-3.5 text-violet-500 mt-0.5 shrink-0" />
                  <p className="text-xs text-violet-700 leading-relaxed">{aiReasoning}</p>
                </motion.div>
              )}
            </AnimatePresence>

            {/* ── Estimation des transferts ── */}
            {rebalanceEstimate && !aiReasoning && (
              <div className={cn(
                "px-4 py-2 border-b flex items-center gap-2",
                rebalanceEstimate.isBalanced
                  ? "bg-emerald-50/60 border-emerald-100"
                  : "bg-amber-50/60 border-amber-100"
              )}>
                <Info className={cn("w-3.5 h-3.5 shrink-0", rebalanceEstimate.isBalanced ? "text-emerald-500" : "text-amber-500")} />
                <div className="flex-1 min-w-0">
                  {rebalanceEstimate.isBalanced ? (
                    <p className="text-xs font-medium text-emerald-700">
                      Tournées déjà équilibrées — aucun transfert nécessaire.
                    </p>
                  ) : (
                    <p className="text-xs font-medium text-amber-700">
                      Transfert estimé&nbsp;:&nbsp;
                      <span className="font-bold">
                        {rebalanceEstimate.min === 0
                          ? `jusqu'à ${rebalanceEstimate.max} village${rebalanceEstimate.max > 1 ? 's' : ''}`
                          : `${rebalanceEstimate.min} à ${rebalanceEstimate.max} village${rebalanceEstimate.max > 1 ? 's' : ''}`
                        }
                      </span>
                      {' '}· Cible&nbsp;: {rebalanceEstimate.targetMin}–{rebalanceEstimate.targetMax} arrêts / tournée
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* Stats bar — one cell per tour, horizontal scroll if many */}
            <div className="flex overflow-x-auto border-b border-primary/10 divide-x divide-primary/15">
              {compareTours.map((tour, ti) => {
                const palette = TOUR_PALETTE[ti % TOUR_PALETTE.length];
                const dist = localDists[ti] ?? 0;
                const delta = dist - tour.totalDistance;
                const stops = localStops[ti] ?? [];
                const est = rebalanceEstimate?.perTour[ti];
                return (
                  <div key={tour.id} className="px-3 py-2 flex items-center gap-2 min-w-[140px] flex-shrink-0">
                    <div className={cn("w-2 h-2 rounded-full shrink-0", palette.dot)} />
                    <div className="flex-1 min-w-0">
                      <p className="text-[10px] text-muted-foreground font-medium truncate">{tour.name}</p>
                      <p className="text-xs font-bold text-foreground flex items-center gap-1 flex-wrap">
                        {dist} km · {stops.length} arr.
                        {Math.abs(delta) > 0.5 && (
                          <span className={cn("text-[10px] font-bold", delta < 0 ? "text-emerald-600" : "text-red-500")}>
                            ({delta > 0 ? '+' : ''}{delta.toFixed(1)})
                          </span>
                        )}
                        {/* Excédent / déficit estimé */}
                        {est && !rebalanceEstimate?.isBalanced && (
                          est.mayGive > 0 ? (
                            <span className="text-[9px] font-bold bg-red-100 text-red-600 px-1 py-0.5 rounded-full leading-none">
                              −{est.mustGive > 0 ? `${est.mustGive}–` : '0–'}{est.mayGive}
                            </span>
                          ) : est.mayGet > 0 ? (
                            <span className="text-[9px] font-bold bg-emerald-100 text-emerald-600 px-1 py-0.5 rounded-full leading-none">
                              +0–{est.mayGet}
                            </span>
                          ) : null
                        )}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* N-column stop lists — horizontal scroll */}
            <div
              className="flex overflow-x-auto divide-x divide-primary/10"
              onClick={() => setTransferMenu(null)}
            >
              {compareTours.map((tour, ti) => {
                const palette = TOUR_PALETTE[ti % TOUR_PALETTE.length];
                const stops = localStops[ti] ?? [];
                const orig = origNames[ti] ?? new Set<string>();
                const curr = currNames[ti] ?? new Set<string>();
                const added = new Set([...curr].filter(n => !orig.has(n)));
                const removed = (tour.stops).filter(s => !curr.has(s.name));

                return (
                  <div key={tour.id} className="min-w-[180px] flex-1 flex flex-col">
                    {/* Column header */}
                    <div className="px-3 pt-2 pb-1 flex items-center justify-between">
                      <span className={cn("text-[10px] font-bold uppercase tracking-wider flex items-center gap-1", palette.header)}>
                        <div className={cn("w-2 h-2 rounded-full", palette.dot)} />
                        <span className="truncate max-w-[100px]">{tour.name}</span>
                      </span>
                      <span className="text-[10px] text-muted-foreground shrink-0">{stops.length} arr.</span>
                    </div>

                    {/* Stop list */}
                    <div className="flex flex-col gap-0.5 px-2 pb-1 max-h-52 overflow-y-auto">
                      <AnimatePresence initial={false}>
                        {stops.map((s, si) => {
                          const isNew = added.has(s.name);
                          const isMenuOpen = transferMenu?.tourIdx === ti && transferMenu?.stopIdx === si;
                          return (
                            <motion.div
                              key={`${ti}-${s.name}`}
                              layout
                              initial={{ opacity: 0, y: -4 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={{ opacity: 0, height: 0 }}
                              transition={{ duration: 0.12 }}
                              className={cn(
                                "relative flex items-center gap-1 group rounded-lg px-1.5 py-0.5 border transition-all",
                                isNew ? palette.added : "bg-white/70 hover:bg-white border-transparent hover:border-border/50"
                              )}
                            >
                              {/* Departure badge */}
                              <div className={cn(
                                "w-4 h-4 rounded-full flex items-center justify-center text-[8px] font-bold shrink-0",
                                si === 0 ? palette.depart : isNew ? palette.depart : "bg-secondary text-muted-foreground"
                              )}>
                                {si === 0 ? '⚑' : si + 1}
                              </div>

                              <span className={cn(
                                "flex-1 text-[11px] font-medium truncate",
                                isNew ? "font-semibold" : "text-foreground"
                              )}>{s.name}</span>

                              {isNew && <span className="text-[8px] font-bold bg-white/60 px-0.5 rounded shrink-0">+</span>}

                              {/* Transfer button — opens dropdown with other tours */}
                              {compareTours.length > 1 && (
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setTransferMenu(isMenuOpen ? null : { tourIdx: ti, stopIdx: si });
                                  }}
                                  disabled={stops.length === 1}
                                  title="Transférer vers une autre tournée"
                                  className="opacity-0 group-hover:opacity-100 w-5 h-5 flex items-center justify-center rounded text-muted-foreground hover:text-primary hover:bg-primary/10 transition-all disabled:opacity-20 shrink-0"
                                >
                                  <ArrowRight className="w-3 h-3" />
                                </button>
                              )}

                              {/* Transfer dropdown */}
                              {isMenuOpen && (
                                <div
                                  className="absolute right-0 top-6 z-50 bg-white border border-border rounded-xl shadow-xl py-1 min-w-[140px]"
                                  onClick={e => e.stopPropagation()}
                                >
                                  <p className="px-3 py-1 text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Vers tournée :</p>
                                  {compareTours.map((target, tIdx) => {
                                    if (tIdx === ti) return null;
                                    const tp = TOUR_PALETTE[tIdx % TOUR_PALETTE.length];
                                    return (
                                      <button
                                        key={target.id}
                                        onClick={() => transferStop(ti, si, tIdx)}
                                        className="w-full text-left px-3 py-1.5 text-xs font-medium flex items-center gap-2 hover:bg-secondary/60 transition-colors"
                                      >
                                        <div className={cn("w-2 h-2 rounded-full shrink-0", tp.dot)} />
                                        <span className="truncate">{target.name}</span>
                                      </button>
                                    );
                                  })}
                                </div>
                              )}
                            </motion.div>
                          );
                        })}

                        {/* Ghost rows — stops that left this tour */}
                        {removed.map(s => (
                          <motion.div
                            key={`${ti}-removed-${s.name}`}
                            layout
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0, height: 0 }}
                            transition={{ duration: 0.12 }}
                            className="flex items-center gap-1 rounded-lg px-1.5 py-0.5 bg-red-50 border border-red-200"
                          >
                            <div className="w-4 h-4 rounded-full flex items-center justify-center text-[8px] font-bold shrink-0 bg-red-200 text-red-600">−</div>
                            <span className="flex-1 text-[11px] text-red-400 font-medium truncate line-through">{s.name}</span>
                          </motion.div>
                        ))}
                      </AnimatePresence>
                      {stops.length === 0 && removed.length === 0 && (
                        <p className="text-[10px] text-muted-foreground/50 text-center py-3">Aucun arrêt</p>
                      )}
                    </div>

                    {/* Save button */}
                    {(hasChanges[ti]) && (
                      <div className="px-2 pb-2">
                        <button
                          onClick={() => handleSaveTour(ti)}
                          disabled={savingTours[ti] || savedTours[ti]}
                          className={cn(
                            "w-full flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-[11px] font-bold border-2 transition-all",
                            savedTours[ti]
                              ? "border-emerald-300 text-emerald-600 bg-emerald-50"
                              : "border-dashed border-primary/30 text-primary hover:bg-primary/5 hover:border-primary/60"
                          )}
                        >
                          {savingTours[ti] ? <Loader2 className="w-3 h-3 animate-spin" /> : savedTours[ti] ? <Check className="w-3 h-3" /> : <Save className="w-3 h-3" />}
                          {savedTours[ti] ? 'Sauvegardée' : 'Sauvegarder'}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Footer — view on map (only for 2 tours) */}
            {compareTours.length === 2 && onRebalanceMap && (
              <div className="border-t border-primary/10 px-2 py-2">
                <button
                  onClick={() => onRebalanceMap(localStops[0] ?? [], compareTours[0], localStops[1] ?? [], compareTours[1])}
                  className="w-full flex items-center justify-center gap-2 text-xs font-bold py-2 rounded-xl bg-primary text-white hover:bg-primary/90 shadow-sm shadow-primary/30 transition-all"
                >
                  <Map className="w-3.5 h-3.5" />
                  Visualiser les 2 tournées sur la carte
                </button>
              </div>
            )}
            {compareTours.length > 2 && (
              <div className="border-t border-primary/10 px-3 py-2">
                <div className="flex gap-1.5 flex-wrap">
                  {compareTours.map((tour, ti) => {
                    const palette = TOUR_PALETTE[ti % TOUR_PALETTE.length];
                    return (
                      <button
                        key={tour.id}
                        onClick={() => onViewOnMap(tour)}
                        className="flex items-center gap-1 text-[10px] font-bold py-1 px-2 rounded-lg border border-border/60 text-muted-foreground hover:text-primary hover:bg-primary/5 transition-all"
                      >
                        <div className={cn("w-1.5 h-1.5 rounded-full shrink-0", palette.dot)} />
                        {tour.name.length > 12 ? tour.name.slice(0, 12) + '…' : tour.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

