import { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Bookmark,
  Trash2,
  Pencil,
  Check,
  X,
  ChevronDown,
  Route,
  MapPin,
  Calendar,
  ArrowUpDown,
  SortAsc,
  SortDesc,
  GitCompare,
  Map,
  CheckSquare,
  Square,
  Loader2,
  Inbox,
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

export interface SavedTour {
  id: number;
  name: string;
  mode: 'auto' | 'manual' | 'corrected';
  stops: SavedStop[];
  totalDistance: number;
  stopCount: number;
  region?: string | null;
  department?: string | null;
  createdAt: string;
  updatedAt: string;
}

interface SavedToursPanelProps {
  onViewOnMap: (tour: SavedTour) => void;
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

export function SavedToursPanel({ onViewOnMap }: SavedToursPanelProps) {
  const [tours, setTours] = useState<SavedTour[]>([]);
  const [loading, setLoading] = useState(true);
  const [sort, setSort] = useState<SortKey>('date_desc');
  const [showSort, setShowSort] = useState(false);

  const [renamingId, setRenamingId] = useState<number | null>(null);
  const [renameValue, setRenameValue] = useState('');

  const [compareIds, setCompareIds] = useState<number[]>([]);
  const [compareMode, setCompareMode] = useState(false);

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

  const toggleCompare = (id: number) => {
    setCompareIds(prev => {
      if (prev.includes(id)) return prev.filter(x => x !== id);
      if (prev.length >= 2) return prev;
      return [...prev, id];
    });
  };

  const compareTours = tours.filter(t => compareIds.includes(t.id));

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
              onClick={() => { setCompareMode(m => !m); setCompareIds([]); }}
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
          {compareIds.length === 2 && "Comparaison prête — voir ci-dessous"}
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
                      onClick={() => { setRenamingId(tour.id); setRenameValue(tour.name); }}
                      title="Renommer"
                      className="w-7 h-7 flex items-center justify-center rounded-lg text-muted-foreground hover:text-primary hover:bg-primary/10 transition-colors"
                    >
                      <Pencil className="w-3.5 h-3.5" />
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
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>

      {/* Comparison panel */}
      <AnimatePresence>
        {compareMode && compareIds.length === 2 && compareTours.length === 2 && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.3 }}
            className="border-2 border-primary/20 rounded-2xl overflow-hidden bg-gradient-to-br from-primary/3 to-transparent"
          >
            <div className="bg-primary/8 px-4 py-2.5 flex items-center gap-2 border-b border-primary/15">
              <GitCompare className="w-4 h-4 text-primary" />
              <span className="text-sm font-bold text-primary">Comparaison</span>
            </div>

            <div className="grid grid-cols-2 divide-x divide-primary/15">
              {compareTours.map((tour, idx) => (
                <div key={tour.id} className="p-4 flex flex-col gap-3">
                  <div>
                    <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-1">
                      Tournée {idx + 1}
                    </p>
                    <p className="text-sm font-bold text-foreground leading-tight line-clamp-2">{tour.name}</p>
                    <span className={cn("inline-block mt-1 text-[10px] font-bold px-1.5 py-0.5 rounded-md border", MODE_COLORS[tour.mode] ?? MODE_COLORS.auto)}>
                      {MODE_LABELS[tour.mode] ?? tour.mode}
                    </span>
                  </div>

                  <div className="flex flex-col gap-2">
                    <CompareRow
                      label="Distance"
                      valueA={compareTours[0].totalDistance}
                      valueB={compareTours[1].totalDistance}
                      currentIdx={idx}
                      unit="km"
                      lowerIsBetter
                    />
                    <CompareRow
                      label="Étapes"
                      valueA={compareTours[0].stopCount}
                      valueB={compareTours[1].stopCount}
                      currentIdx={idx}
                      unit=""
                      lowerIsBetter={false}
                    />
                  </div>

                  <div className="text-xs text-muted-foreground">
                    <span className="flex items-center gap-1"><Calendar className="w-3 h-3" />{formatDate(tour.createdAt)}</span>
                    {(tour.region || tour.department) && (
                      <span className="flex items-center gap-1 mt-0.5"><MapPin className="w-3 h-3" />{tour.department || tour.region}</span>
                    )}
                  </div>

                  {/* Mini stop list */}
                  <div className="flex flex-col gap-1 max-h-32 overflow-y-auto">
                    {tour.stops.slice(0, 6).map((s, i) => (
                      <div key={i} className="flex items-center gap-1.5 text-xs text-foreground">
                        <div className={cn(
                          "w-4 h-4 rounded-full flex items-center justify-center text-[9px] font-bold shrink-0",
                          i === 0 ? "bg-primary text-white" : "bg-secondary text-muted-foreground"
                        )}>
                          {i === 0 ? '⚑' : s.order}
                        </div>
                        <span className="truncate">{s.name}</span>
                      </div>
                    ))}
                    {tour.stops.length > 6 && (
                      <p className="text-xs text-muted-foreground pl-5">+{tour.stops.length - 6} autres…</p>
                    )}
                  </div>

                  <button
                    onClick={() => onViewOnMap(tour)}
                    className="flex items-center justify-center gap-1.5 text-xs font-bold py-2 rounded-xl border border-primary/30 text-primary hover:bg-primary/5 transition-all"
                  >
                    <Map className="w-3.5 h-3.5" />
                    Voir sur la carte
                  </button>
                </div>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// Helper: compare row with winner highlight
function CompareRow({
  label, valueA, valueB, currentIdx, unit, lowerIsBetter,
}: {
  label: string;
  valueA: number;
  valueB: number;
  currentIdx: number;
  unit: string;
  lowerIsBetter: boolean;
}) {
  const current = currentIdx === 0 ? valueA : valueB;
  const other = currentIdx === 0 ? valueB : valueA;
  const isWinner = lowerIsBetter ? current < other : current > other;
  const isTie = current === other;

  return (
    <div className={cn(
      "rounded-lg px-2.5 py-1.5 border text-xs",
      isTie ? "bg-secondary/50 border-border text-muted-foreground" :
      isWinner ? "bg-emerald-50 border-emerald-200 text-emerald-700" :
      "bg-red-50/60 border-red-200/60 text-red-600"
    )}>
      <div className="text-[9px] uppercase tracking-wider font-bold opacity-60 mb-0.5">{label}</div>
      <div className="font-bold text-sm">
        {typeof current === 'number' && !Number.isInteger(current)
          ? current.toFixed(1)
          : current}
        {unit && <span className="text-xs font-normal ml-0.5">{unit}</span>}
        {!isTie && <span className="ml-1 text-[10px]">{isWinner ? '✓' : '✗'}</span>}
      </div>
    </div>
  );
}

// Standalone save function — call from outside
export async function saveTourToApi(payload: {
  name: string;
  mode: string;
  stops: SavedStop[];
  totalDistance: number;
  stopCount?: number;
  region?: string;
  department?: string;
}): Promise<SavedTour> {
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
