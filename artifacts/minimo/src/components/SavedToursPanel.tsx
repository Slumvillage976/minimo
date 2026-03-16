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
  ArrowLeft,
  Sparkles,
  Save,
  ChevronRight,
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
        className="w-5 h-5 flex items-center justify-center rounded text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors opacity-0 group-hover:opacity-100"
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

  // Local editable stops in compare mode
  const [localA, setLocalA] = useState<SavedStop[]>([]);
  const [localB, setLocalB] = useState<SavedStop[]>([]);
  const [isRebalancing, setIsRebalancing] = useState(false);
  const [aiReasoning, setAiReasoning] = useState('');
  const [savingA, setSavingA] = useState(false);
  const [savingB, setSavingB] = useState(false);
  const [savedA, setSavedA] = useState(false);
  const [savedB, setSavedB] = useState(false);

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
      if (prev.length >= 2) return prev;
      return [...prev, id];
    });
  };

  const compareTours = tours.filter(t => compareIds.includes(t.id));

  // Init local stops when both tours are selected
  useEffect(() => {
    if (compareTours.length === 2) {
      setLocalA([...compareTours[0].stops]);
      setLocalB([...compareTours[1].stops]);
      setAiReasoning('');
      setSavedA(false);
      setSavedB(false);
    }
  }, [compareIds.join(','), compareTours.length]);

  const distA = useMemo(() => calcDist(localA), [localA]);
  const distB = useMemo(() => calcDist(localB), [localB]);
  const origDistA = compareTours[0]?.totalDistance ?? 0;
  const origDistB = compareTours[1]?.totalDistance ?? 0;

  // Transfer a stop from A→B or B→A
  const transferAtoB = (idx: number) => {
    const stop = localA[idx];
    setLocalA(prev => prev.filter((_, i) => i !== idx));
    setLocalB(prev => [...prev, { ...stop, order: prev.length + 1 }]);
  };
  const transferBtoA = (idx: number) => {
    const stop = localB[idx];
    setLocalB(prev => prev.filter((_, i) => i !== idx));
    setLocalA(prev => [...prev, { ...stop, order: prev.length + 1 }]);
  };

  const resetLocal = () => {
    if (compareTours.length < 2) return;
    setLocalA([...compareTours[0].stops]);
    setLocalB([...compareTours[1].stops]);
    setAiReasoning('');
    setSavedA(false);
    setSavedB(false);
  };

  const handleAiRebalance = async () => {
    if (compareTours.length < 2) return;
    setIsRebalancing(true);
    setAiReasoning('');
    try {
      const res = await fetch(`${BASE}/api/tours/rebalance`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          stopsA: localA,
          stopsB: localB,
          nameA: compareTours[0].name,
          nameB: compareTours[1].name,
          depotA: compareTours[0].depot ?? null,
          depotB: compareTours[1].depot ?? null,
        }),
      });
      if (!res.ok) throw new Error('API error');
      const data = await res.json();
      setLocalA(data.tourA.stops);
      setLocalB(data.tourB.stops);
      if (data.raisonnement) setAiReasoning(data.raisonnement);
      setSavedA(false);
      setSavedB(false);
    } finally {
      setIsRebalancing(false);
    }
  };

  const handleSaveTour = async (tourIdx: 0 | 1) => {
    const tour = compareTours[tourIdx];
    const stops = tourIdx === 0 ? localA : localB;
    const dist = tourIdx === 0 ? distA : distB;
    const setSaving = tourIdx === 0 ? setSavingA : setSavingB;
    const setSaved = tourIdx === 0 ? setSavedA : setSavedB;

    setSaving(true);
    try {
      await fetch(`${BASE}/api/tours/${tour.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: tour.name,
          stops,
          totalDistance: dist,
          stopCount: stops.length,
        }),
      });
      setSaved(true);
      setTours(prev => prev.map(t => t.id === tour.id
        ? { ...t, stops, totalDistance: dist, stopCount: stops.length }
        : t
      ));
      setTimeout(() => setSaved(false), 3000);
    } finally {
      setSaving(false);
    }
  };

  const hasChangesA = useMemo(() => {
    if (!compareTours[0]) return false;
    const orig = compareTours[0].stops.map(s => s.name).sort().join('|');
    const curr = localA.map(s => s.name).sort().join('|');
    return orig !== curr;
  }, [localA, compareTours[0]?.id]);

  const hasChangesB = useMemo(() => {
    if (!compareTours[1]) return false;
    const orig = compareTours[1].stops.map(s => s.name).sort().join('|');
    const curr = localB.map(s => s.name).sort().join('|');
    return orig !== curr;
  }, [localB, compareTours[1]?.id]);

  // Diff sets — compared against the ORIGINAL tours (before any edits)
  const origNamesA = useMemo(() => new Set(compareTours[0]?.stops.map(s => s.name) ?? []), [compareTours[0]?.id]);
  const origNamesB = useMemo(() => new Set(compareTours[1]?.stops.map(s => s.name) ?? []), [compareTours[1]?.id]);
  const currNamesA = useMemo(() => new Set(localA.map(s => s.name)), [localA]);
  const currNamesB = useMemo(() => new Set(localB.map(s => s.name)), [localB]);
  // Stops that are NEW in column A (arrived from B) → show green
  const addedToA   = useMemo(() => new Set([...currNamesA].filter(n => !origNamesA.has(n))), [currNamesA, origNamesA]);
  // Stops that LEFT column A (now in B) → show as red ghost in A
  const removedFromA = useMemo(() => (compareTours[0]?.stops ?? []).filter(s => !currNamesA.has(s.name)), [currNamesA, compareTours[0]?.id]);
  // Stops that are NEW in column B (arrived from A) → show green
  const addedToB   = useMemo(() => new Set([...currNamesB].filter(n => !origNamesB.has(n))), [currNamesB, origNamesB]);
  // Stops that LEFT column B (now in A) → show as red ghost in B
  const removedFromB = useMemo(() => (compareTours[1]?.stops ?? []).filter(s => !currNamesB.has(s.name)), [currNamesB, compareTours[1]?.id]);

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
          {compareIds.length === 0 && "Sélectionnez 2 tournées à comparer"}
          {compareIds.length === 1 && "Sélectionnez une 2ème tournée"}
          {compareIds.length === 2 && "Comparaison active — déplacez les arrêts ou rééquilibrez avec l'IA"}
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
                      disabled={!isSelected && compareIds.length >= 2}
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
                      <div className="flex items-center gap-1 text-xs text-muted-foreground">
                        <MapPin className="w-3.5 h-3.5 text-primary/60" />
                        <span className="font-bold text-foreground">{tour.stopCount}</span> étapes
                      </div>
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

      {/* ── Comparison + Transfer Panel ── */}
      <AnimatePresence>
        {compareMode && compareIds.length === 2 && compareTours.length === 2 && (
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
                <span className="text-sm font-bold text-primary">Comparaison & Rééquilibrage</span>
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
                  onClick={() => { setCompareIds([]); setCompareMode(false); }}
                  title="Fermer la comparaison"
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

            {/* Stats bar */}
            <div className="grid grid-cols-2 divide-x divide-primary/15 border-b border-primary/10">
              {([{ stops: localA, dist: distA, origDist: origDistA, tour: compareTours[0] }, { stops: localB, dist: distB, origDist: origDistB, tour: compareTours[1] }] as const).map((col, idx) => {
                const delta = col.dist - col.origDist;
                return (
                  <div key={idx} className="px-3 py-2 flex items-center gap-2">
                    <div className={cn("w-2 h-2 rounded-full shrink-0", idx === 0 ? "bg-primary" : "bg-emerald-500")} />
                    <div className="flex-1 min-w-0">
                      <p className="text-[10px] text-muted-foreground font-medium truncate">{col.tour.name}</p>
                      <p className="text-xs font-bold text-foreground">
                        {col.dist} km · {col.stops.length} arrêts
                        {Math.abs(delta) > 0.5 && (
                          <span className={cn("ml-1 text-[10px] font-bold", delta < 0 ? "text-emerald-600" : "text-red-500")}>
                            ({delta > 0 ? '+' : ''}{delta.toFixed(1)})
                          </span>
                        )}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Two-column stop lists */}
            <div className="grid grid-cols-2 divide-x divide-primary/10">
              {/* Tour A */}
              <div className="flex flex-col">
                <div className="px-3 pt-2 pb-1 flex items-center justify-between">
                  <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider flex items-center gap-1">
                    <div className="w-2 h-2 rounded-full bg-primary" />
                    {compareTours[0].name}
                  </span>
                  <span className="text-[10px] text-muted-foreground">{localA.length} arrêts</span>
                </div>
                <div className="flex flex-col gap-0.5 px-2 pb-2 max-h-52 overflow-y-auto">
                  <AnimatePresence initial={false}>
                    {localA.map((s, i) => {
                      const isNew = addedToA.has(s.name);
                      return (
                        <motion.div
                          key={`a-${s.name}`}
                          layout
                          initial={{ opacity: 0, x: -8 }}
                          animate={{ opacity: 1, x: 0 }}
                          exit={{ opacity: 0, x: -8, height: 0 }}
                          transition={{ duration: 0.15 }}
                          className={cn(
                            "flex items-center gap-1.5 group rounded-lg px-2 py-1 border transition-all",
                            isNew
                              ? "bg-emerald-50 border-emerald-200 hover:bg-emerald-100"
                              : "bg-white/70 hover:bg-white border-transparent hover:border-primary/10"
                          )}
                        >
                          <div className={cn(
                            "w-4 h-4 rounded-full flex items-center justify-center text-[9px] font-bold shrink-0",
                            i === 0 ? "bg-primary text-white" : isNew ? "bg-emerald-500 text-white" : "bg-secondary text-muted-foreground"
                          )}>
                            {i === 0 ? '⚑' : i + 1}
                          </div>
                          <span className={cn(
                            "flex-1 text-xs font-medium truncate",
                            isNew ? "text-emerald-700 font-semibold" : "text-foreground"
                          )}>{s.name}</span>
                          {isNew && <span className="text-[9px] font-bold text-emerald-600 bg-emerald-100 px-1 rounded shrink-0">+</span>}
                          <button
                            onClick={() => transferAtoB(i)}
                            disabled={localB.length === 0 && localA.length === 1}
                            title="Transférer vers tournée 2"
                            className="opacity-0 group-hover:opacity-100 w-5 h-5 flex items-center justify-center rounded text-muted-foreground hover:text-emerald-600 hover:bg-emerald-50 transition-all disabled:opacity-30"
                          >
                            <ArrowRight className="w-3 h-3" />
                          </button>
                        </motion.div>
                      );
                    })}
                    {/* Ghost items — stops removed from this tour */}
                    {removedFromA.map((s) => (
                      <motion.div
                        key={`a-removed-${s.name}`}
                        layout
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.15 }}
                        className="flex items-center gap-1.5 rounded-lg px-2 py-1 bg-red-50 border border-red-200"
                      >
                        <div className="w-4 h-4 rounded-full flex items-center justify-center text-[9px] font-bold shrink-0 bg-red-200 text-red-600">
                          −
                        </div>
                        <span className="flex-1 text-xs text-red-400 font-medium truncate line-through">{s.name}</span>
                        <span className="text-[9px] font-bold text-red-400 bg-red-100 px-1 rounded shrink-0">−</span>
                      </motion.div>
                    ))}
                  </AnimatePresence>
                  {localA.length === 0 && removedFromA.length === 0 && (
                    <p className="text-[10px] text-muted-foreground/50 text-center py-3">Aucun arrêt</p>
                  )}
                </div>
                {/* Save A */}
                {hasChangesA && (
                  <div className="px-2 pb-2">
                    <button
                      onClick={() => handleSaveTour(0)}
                      disabled={savingA || savedA}
                      className={cn(
                        "w-full flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-bold border-2 transition-all",
                        savedA ? "border-emerald-300 text-emerald-600 bg-emerald-50" :
                        "border-dashed border-primary/30 text-primary hover:bg-primary/5 hover:border-primary/60"
                      )}
                    >
                      {savingA ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : savedA ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
                      {savedA ? 'Sauvegardée' : 'Sauvegarder'}
                    </button>
                  </div>
                )}
              </div>

              {/* Tour B */}
              <div className="flex flex-col">
                <div className="px-3 pt-2 pb-1 flex items-center justify-between">
                  <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider flex items-center gap-1">
                    <div className="w-2 h-2 rounded-full bg-emerald-500" />
                    {compareTours[1].name}
                  </span>
                  <span className="text-[10px] text-muted-foreground">{localB.length} arrêts</span>
                </div>
                <div className="flex flex-col gap-0.5 px-2 pb-2 max-h-52 overflow-y-auto">
                  <AnimatePresence initial={false}>
                    {localB.map((s, i) => {
                      const isNew = addedToB.has(s.name);
                      return (
                        <motion.div
                          key={`b-${s.name}`}
                          layout
                          initial={{ opacity: 0, x: 8 }}
                          animate={{ opacity: 1, x: 0 }}
                          exit={{ opacity: 0, x: 8, height: 0 }}
                          transition={{ duration: 0.15 }}
                          className={cn(
                            "flex items-center gap-1.5 group rounded-lg px-2 py-1 border transition-all",
                            isNew
                              ? "bg-emerald-50 border-emerald-200 hover:bg-emerald-100"
                              : "bg-white/70 hover:bg-white border-transparent hover:border-emerald-200"
                          )}
                        >
                          <button
                            onClick={() => transferBtoA(i)}
                            disabled={localA.length === 0 && localB.length === 1}
                            title="Transférer vers tournée 1"
                            className="opacity-0 group-hover:opacity-100 w-5 h-5 flex items-center justify-center rounded text-muted-foreground hover:text-primary hover:bg-primary/10 transition-all disabled:opacity-30"
                          >
                            <ArrowLeft className="w-3 h-3" />
                          </button>
                          {isNew && <span className="text-[9px] font-bold text-emerald-600 bg-emerald-100 px-1 rounded shrink-0">+</span>}
                          <div className={cn(
                            "w-4 h-4 rounded-full flex items-center justify-center text-[9px] font-bold shrink-0",
                            i === 0 ? "bg-emerald-500 text-white" : isNew ? "bg-emerald-500 text-white" : "bg-secondary text-muted-foreground"
                          )}>
                            {i === 0 ? '⚑' : i + 1}
                          </div>
                          <span className={cn(
                            "flex-1 text-xs font-medium truncate",
                            isNew ? "text-emerald-700 font-semibold" : "text-foreground"
                          )}>{s.name}</span>
                        </motion.div>
                      );
                    })}
                    {/* Ghost items — stops removed from this tour */}
                    {removedFromB.map((s) => (
                      <motion.div
                        key={`b-removed-${s.name}`}
                        layout
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.15 }}
                        className="flex items-center gap-1.5 rounded-lg px-2 py-1 bg-red-50 border border-red-200"
                      >
                        <span className="text-[9px] font-bold text-red-400 bg-red-100 px-1 rounded shrink-0">−</span>
                        <div className="w-4 h-4 rounded-full flex items-center justify-center text-[9px] font-bold shrink-0 bg-red-200 text-red-600">
                          −
                        </div>
                        <span className="flex-1 text-xs text-red-400 font-medium truncate line-through">{s.name}</span>
                      </motion.div>
                    ))}
                  </AnimatePresence>
                  {localB.length === 0 && removedFromB.length === 0 && (
                    <p className="text-[10px] text-muted-foreground/50 text-center py-3">Aucun arrêt</p>
                  )}
                </div>
                {/* Save B */}
                {hasChangesB && (
                  <div className="px-2 pb-2">
                    <button
                      onClick={() => handleSaveTour(1)}
                      disabled={savingB || savedB}
                      className={cn(
                        "w-full flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-bold border-2 transition-all",
                        savedB ? "border-emerald-300 text-emerald-600 bg-emerald-50" :
                        "border-dashed border-emerald-400/50 text-emerald-600 hover:bg-emerald-50 hover:border-emerald-500"
                      )}
                    >
                      {savingB ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : savedB ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
                      {savedB ? 'Sauvegardée' : 'Sauvegarder'}
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* View on map row */}
            <div className="border-t border-primary/10">
              {/* Combined rebalance view */}
              {onRebalanceMap && (
                <div className="px-2 pt-2 pb-1">
                  <button
                    onClick={() => onRebalanceMap(localA, compareTours[0], localB, compareTours[1])}
                    className="w-full flex items-center justify-center gap-2 text-xs font-bold py-2 rounded-xl bg-primary text-white hover:bg-primary/90 shadow-sm shadow-primary/30 transition-all"
                  >
                    <Map className="w-3.5 h-3.5" />
                    Visualiser les 2 tournées sur la carte
                  </button>
                </div>
              )}
              {/* Individual tour views */}
              <div className="grid grid-cols-2 divide-x divide-primary/10 pb-1">
                {compareTours.map((tour, idx) => (
                  <div key={tour.id} className="px-2 pb-1 pt-0.5">
                    <button
                      onClick={() => onViewOnMap(tour)}
                      className="w-full flex items-center justify-center gap-1.5 text-[10px] font-bold py-1.5 rounded-lg border border-primary/20 text-muted-foreground hover:text-primary hover:bg-primary/5 transition-all"
                    >
                      <div className={cn("w-1.5 h-1.5 rounded-full shrink-0", idx === 0 ? "bg-primary" : "bg-emerald-500")} />
                      {tour.name.length > 14 ? tour.name.slice(0, 14) + '…' : tour.name}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

