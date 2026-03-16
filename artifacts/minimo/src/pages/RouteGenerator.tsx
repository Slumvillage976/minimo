import { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Map as MapIcon,
  Route,
  Loader2,
  ChevronDown,
  ChevronUp,
  Globe2,
  Flag,
  ArrowRight,
  Search,
  X,
  MapPin,
  Sparkles,
  Plus,
  Trash2,
  ListOrdered,
  Wand2,
  GripVertical,
  Pencil,
  Bookmark,
  BookmarkCheck,
  Home,
  CornerDownRight,
  RotateCcw,
  Navigation,
} from 'lucide-react';
import {
  useGetRegions,
  useGetDepartements,
  useGetCommunes,
  useGenerateRoute,
} from '@workspace/api-client-react';
import { MapPanel, type SelectedMapCommune, type TourInfo } from '@/components/MapPanel';
import { TourCorrectorPanel } from '@/components/TourCorrectorPanel';
import { SavedToursPanel, type SavedTour, type SavedStop } from '@/components/SavedToursPanel';
import { saveTourToApi, type TourDepot, type TourEndPoint } from '@/lib/tourApi';
import { cn } from '@/lib/utils';
import type { GenerateRouteRequestMode, Commune, CorrectedStop } from '@workspace/api-client-react/src/generated/api.schemas';

// ── Searchable Commune Picker ────────────────────────────────────────────────

interface CommuneSearchProps {
  communes: Commune[];
  value: string;
  onChange: (nom: string) => void;
  disabled?: boolean;
  isLoading?: boolean;
}

function CommuneSearch({ communes, value, onChange, disabled, isLoading }: CommuneSearchProps) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);

  // Display label for selected value
  const selectedLabel = useMemo(() => {
    if (!value) return '';
    const found = communes.find((c) => c.nom === value);
    return found ? `${found.nom} (${found.codePostal})` : value;
  }, [value, communes]);

  // Filter communes based on query
  const filtered = useMemo(() => {
    if (!query.trim()) return communes.slice(0, 80);
    const q = query.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    return communes
      .filter((c) => {
        const name = c.nom.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        const cp = c.codePostal;
        return name.includes(q) || cp.includes(query);
      })
      .slice(0, 80);
  }, [communes, query]);

  // Close on outside click
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
        setQuery('');
      }
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  // Reset highlight when filtered list changes
  useEffect(() => {
    setHighlighted(0);
  }, [filtered]);

  // Scroll highlighted item into view
  useEffect(() => {
    if (!listRef.current) return;
    const item = listRef.current.children[highlighted] as HTMLElement | undefined;
    item?.scrollIntoView({ block: 'nearest' });
  }, [highlighted]);

  const selectCommune = useCallback((nom: string) => {
    onChange(nom);
    setOpen(false);
    setQuery('');
    inputRef.current?.blur();
  }, [onChange]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open) { setOpen(true); return; }
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        setHighlighted((h) => Math.min(h + 1, filtered.length - 1));
        break;
      case 'ArrowUp':
        e.preventDefault();
        setHighlighted((h) => Math.max(h - 1, 0));
        break;
      case 'Enter':
        e.preventDefault();
        if (filtered[highlighted]) selectCommune(filtered[highlighted].nom);
        break;
      case 'Escape':
        setOpen(false);
        setQuery('');
        break;
    }
  };

  const handleInputClick = () => {
    if (!disabled && !isLoading) {
      setOpen(true);
      setQuery('');
    }
  };

  const handleClear = () => {
    onChange('');
    setQuery('');
    setOpen(false);
    inputRef.current?.focus();
  };

  return (
    <div ref={wrapperRef} className="relative">
      {/* Input */}
      <div className={cn(
        "relative flex items-center w-full rounded-xl border-2 transition-all",
        open
          ? "border-primary bg-white ring-4 ring-primary/10"
          : "border-transparent bg-secondary/50 hover:border-border",
        disabled && "opacity-50 cursor-not-allowed"
      )}>
        {isLoading ? (
          <Loader2 className="absolute left-4 w-4 h-4 text-primary animate-spin shrink-0" />
        ) : (
          <Search className="absolute left-4 w-4 h-4 text-muted-foreground shrink-0" />
        )}

        <input
          ref={inputRef}
          type="text"
          disabled={disabled || isLoading}
          placeholder={
            isLoading
              ? 'Chargement des communes...'
              : value
              ? selectedLabel
              : 'Rechercher une commune, un village...'
          }
          value={open ? query : value ? selectedLabel : ''}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={handleInputClick}
          onClick={handleInputClick}
          onKeyDown={handleKeyDown}
          className="w-full bg-transparent pl-10 pr-10 py-3.5 text-foreground font-medium outline-none placeholder:text-muted-foreground/70 disabled:cursor-not-allowed text-sm"
        />

        {value && !open && (
          <button
            type="button"
            onClick={handleClear}
            className="absolute right-3 p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        )}
        {!value && !open && (
          <ChevronDown className="absolute right-4 w-4 h-4 text-muted-foreground pointer-events-none" />
        )}
      </div>

      {/* Dropdown */}
      <AnimatePresence>
        {open && !disabled && (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.15 }}
            className="absolute top-full left-0 right-0 mt-1.5 z-50 bg-white border border-border rounded-xl shadow-xl overflow-hidden"
          >
            {/* Result count info */}
            {query && (
              <div className="px-3 py-2 text-xs text-muted-foreground border-b border-border/50 bg-secondary/30">
                {filtered.length === 0
                  ? 'Aucune commune trouvée'
                  : `${filtered.length} résultat${filtered.length > 1 ? 's' : ''}${filtered.length === 80 ? ' (affichage limité à 80)' : ''}`}
              </div>
            )}
            {!query && communes.length > 80 && (
              <div className="px-3 py-2 text-xs text-muted-foreground border-b border-border/50 bg-secondary/30">
                {communes.length} communes — tapez pour filtrer
              </div>
            )}

            <ul
              ref={listRef}
              className="max-h-60 overflow-y-auto py-1"
              role="listbox"
            >
              {filtered.length === 0 ? (
                <li className="px-4 py-8 text-center text-sm text-muted-foreground">
                  <Search className="w-8 h-8 mx-auto mb-2 opacity-30" />
                  Aucune commune trouvée pour « {query} »
                </li>
              ) : (
                filtered.map((commune, i) => (
                  <li
                    key={`${commune.codePostal}-${i}`}
                    role="option"
                    aria-selected={commune.nom === value}
                    onMouseEnter={() => setHighlighted(i)}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      selectCommune(commune.nom);
                    }}
                    className={cn(
                      "flex items-center gap-3 px-3 py-2.5 cursor-pointer transition-colors text-sm",
                      i === highlighted ? "bg-primary/8 text-primary" : "text-foreground hover:bg-secondary/60",
                      commune.nom === value && "font-semibold"
                    )}
                  >
                    <MapPin className={cn(
                      "w-3.5 h-3.5 shrink-0",
                      i === highlighted ? "text-primary" : "text-muted-foreground/50"
                    )} />
                    <span className="flex-1 truncate font-medium">{commune.nom}</span>
                    <span className={cn(
                      "text-xs px-2 py-0.5 rounded-md shrink-0",
                      i === highlighted ? "bg-primary/10 text-primary" : "bg-secondary text-muted-foreground"
                    )}>
                      {commune.codePostal}
                    </span>
                  </li>
                ))
              )}
            </ul>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ── DepotSearch : commune picker global (toutes régions) ─────────────────────
// Utilise l'endpoint /api/search-communes pour chercher dans toute la France.
const BASE_URL = import.meta.env.BASE_URL ?? '/';

interface DepotSearchResult {
  nom: string; codePostal: string; departement: string; lat: number; lng: number;
}

interface DepotSearchProps {
  value: import('@/lib/tourApi').TourDepot | null;
  onChange: (depot: import('@/lib/tourApi').TourDepot | null) => void;
  placeholder?: string;
}

function DepotSearch({ value, onChange, placeholder }: DepotSearchProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<DepotSearchResult[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [highlighted, setHighlighted] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    if (query.length < 2) { setResults([]); return; }
    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(async () => {
      setLoading(true);
      try {
        const url = `${BASE_URL}api/search-communes?q=${encodeURIComponent(query)}`.replace('//', '/');
        const res = await fetch(url);
        if (res.ok) { const d = await res.json(); setResults(d.communes ?? []); }
      } catch { /* ignore */ } finally { setLoading(false); }
    }, 280);
    return () => clearTimeout(debounceRef.current);
  }, [query]);

  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false); setQuery('');
      }
    }
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  useEffect(() => { setHighlighted(0); }, [results]);

  const select = (r: DepotSearchResult) => {
    onChange({ name: r.nom, postalCode: r.codePostal, lat: r.lat, lng: r.lng });
    setOpen(false); setQuery(''); inputRef.current?.blur();
  };

  const handleKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open) { setOpen(true); return; }
    if (e.key === 'ArrowDown') { e.preventDefault(); setHighlighted(h => Math.min(h + 1, results.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setHighlighted(h => Math.max(h - 1, 0)); }
    else if (e.key === 'Enter') { e.preventDefault(); if (results[highlighted]) select(results[highlighted]); }
    else if (e.key === 'Escape') { setOpen(false); setQuery(''); }
  };

  const displayLabel = value ? `${value.name} (${value.postalCode})` : '';

  return (
    <div ref={wrapperRef} className="relative">
      <div className={cn(
        "relative flex items-center w-full rounded-xl border-2 transition-all",
        open ? "border-amber-400 bg-white ring-4 ring-amber-400/10" : "border-transparent bg-secondary/50 hover:border-border"
      )}>
        {loading
          ? <Loader2 className="absolute left-4 w-4 h-4 text-amber-500 animate-spin shrink-0" />
          : <Home className="absolute left-4 w-4 h-4 text-amber-500 shrink-0" />}
        <input
          ref={inputRef}
          type="text"
          placeholder={open ? 'Tapez le nom d\'une commune...' : (placeholder ?? 'Commune de départ du chauffeur...')}
          value={open ? query : displayLabel}
          onChange={(e) => { setQuery(e.target.value); setOpen(true); }}
          onFocus={() => { setOpen(true); setQuery(''); }}
          onKeyDown={handleKey}
          className="w-full bg-transparent pl-10 pr-10 py-3.5 text-foreground font-medium outline-none placeholder:text-muted-foreground/70 text-sm"
        />
        {value && !open && (
          <button type="button" onClick={() => { onChange(null); setQuery(''); }}
            className="absolute right-3 p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors">
            <X className="w-4 h-4" />
          </button>
        )}
        {!value && !open && <ChevronDown className="absolute right-4 w-4 h-4 text-muted-foreground pointer-events-none" />}
      </div>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.15 }}
            className="absolute top-full left-0 right-0 mt-1.5 z-50 bg-white border border-border rounded-xl shadow-xl overflow-hidden"
          >
            {query.length < 2 && (
              <div className="px-3 py-2 text-xs text-muted-foreground border-b border-border/50 bg-secondary/30">
                Tapez au moins 2 caractères — recherche dans toute la France
              </div>
            )}
            {query.length >= 2 && !loading && results.length === 0 && (
              <div className="px-4 py-6 text-center text-sm text-muted-foreground">
                <Search className="w-7 h-7 mx-auto mb-2 opacity-30" />
                Aucune commune pour « {query} »
              </div>
            )}
            {results.length > 0 && (
              <ul className="max-h-60 overflow-y-auto py-1">
                {results.map((r, i) => (
                  <li key={`${r.codePostal}-${i}`}
                    onMouseEnter={() => setHighlighted(i)}
                    onMouseDown={(e) => { e.preventDefault(); select(r); }}
                    className={cn(
                      "flex items-center gap-3 px-3 py-2.5 cursor-pointer transition-colors text-sm",
                      i === highlighted ? "bg-amber-50 text-amber-800" : "text-foreground hover:bg-secondary/60"
                    )}
                  >
                    <Home className="w-3.5 h-3.5 shrink-0 text-amber-400" />
                    <span className="flex-1 truncate font-medium">{r.nom}</span>
                    <span className="text-xs px-2 py-0.5 rounded-md shrink-0 bg-amber-50 text-amber-700">{r.codePostal}</span>
                    <span className="text-[10px] text-muted-foreground shrink-0">({r.departement})</span>
                  </li>
                ))}
              </ul>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ── Session persistence ───────────────────────────────────────────────────────
const SESSION_KEY = 'minimo-session-v1';

interface SessionState {
  selectedRegion?: string;
  selectedDept?: string;
  selectedCommune?: string;
  villageCount?: number;
  mode?: string;
  sidebarTab?: string;
  selectedDepot?: TourDepot | null;
  tourEndType?: 'depot' | 'other';
  selectedEndDepot?: TourDepot | null;
  routeInputMode?: 'auto' | 'manual';
  manualWaypoints?: string[];
  departureRoadType?: 'autoroute' | 'nationale' | 'departementale';
}

function loadSession(): SessionState {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as SessionState) : {};
  } catch { return {}; }
}

function saveSession(data: SessionState) {
  try { localStorage.setItem(SESSION_KEY, JSON.stringify(data)); } catch { /* noop */ }
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function hav(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const R = 6371;
  const dLat = ((bLat - aLat) * Math.PI) / 180;
  const dLng = ((bLng - aLng) * Math.PI) / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos((aLat * Math.PI) / 180) * Math.cos((bLat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.asin(Math.sqrt(a));
}
function calcRebalanceDist(stops: SavedStop[]): number {
  let d = 0;
  for (let i = 1; i < stops.length; i++) d += hav(stops[i - 1].lat, stops[i - 1].lng, stops[i].lat, stops[i].lng);
  return Math.round(d * 10) / 10;
}

// ── Main Page ────────────────────────────────────────────────────────────────

export default function RouteGenerator() {
  // ── State — restored from localStorage on mount ────────────────────────
  const [selectedRegion, setSelectedRegion] = useState<string>(() => loadSession().selectedRegion ?? '');
  const [selectedDept, setSelectedDept] = useState<string>(() => loadSession().selectedDept ?? '');
  const [selectedCommune, setSelectedCommune] = useState<string>(() => loadSession().selectedCommune ?? '');
  const [villageCount, setVillageCount] = useState<number>(() => loadSession().villageCount ?? 10);
  const [mode, setMode] = useState<GenerateRouteRequestMode>(() => (loadSession().mode as GenerateRouteRequestMode) ?? 'logical');
  const [fromMap, setFromMap] = useState(false);
  const [pendingCommune, setPendingCommune] = useState<SelectedMapCommune | null>(null);
  const [sidebarTab, setSidebarTab] = useState<'generate' | 'correct' | 'saved'>(() => (loadSession().sidebarTab as 'generate' | 'correct' | 'saved') ?? 'generate');
  const [correctedResult, setCorrectedResult] = useState<{ stops: CorrectedStop[]; totalDistance: number; unmatched: string[]; parsedCount: number; matchedCount: number } | null>(null);
  const [routeInputMode, setRouteInputMode] = useState<'auto' | 'manual'>(() => loadSession().routeInputMode ?? 'auto');
  const [manualWaypoints, setManualWaypoints] = useState<string[]>(() => loadSession().manualWaypoints ?? ['', '']);
  const [manualError, setManualError] = useState<string | null>(null);
  const [isManualGenerating, setIsManualGenerating] = useState(false);
  const [manualRouteResult, setManualRouteResult] = useState<{ stops: CorrectedStop[]; totalDistance: number; unmatched: string[]; parsedCount: number; matchedCount: number } | null>(null);
  // Depot + end-of-tour state
  const [selectedDepot, setSelectedDepot] = useState<TourDepot | null>(() => loadSession().selectedDepot ?? null);
  const [tourEndType, setTourEndType] = useState<'depot' | 'other'>(() => loadSession().tourEndType ?? 'depot');
  const [selectedEndDepot, setSelectedEndDepot] = useState<TourDepot | null>(() => loadSession().selectedEndDepot ?? null);
  const [departureRoadType, setDepartureRoadType] = useState<'autoroute' | 'nationale' | 'departementale'>(() => loadSession().departureRoadType ?? 'nationale');
  // Saved tours state
  const [mapSavedTour, setMapSavedTour] = useState<SavedTour | null>(null);
  const [rebalanceMapData, setRebalanceMapData] = useState<{
    stopsA: SavedStop[]; tourA: SavedTour; stopsB: SavedStop[]; tourB: SavedTour;
  } | null>(null);
  const [saveState, setSaveState] = useState<Record<string, 'idle' | 'saving' | 'saved'>>({});
  const [saveNamePrompt, setSaveNamePrompt] = useState<{ key: string; defaultName: string; onConfirm: (name: string) => Promise<void> } | null>(null);
  const [saveNameValue, setSaveNameValue] = useState('');
  const [mobilePanelExpanded, setMobilePanelExpanded] = useState(false);
  const sidebarRef = useRef<HTMLDivElement>(null);
  const generateBtnRef = useRef<HTMLButtonElement>(null);

  // ── Persist session to localStorage ────────────────────────────────────
  useEffect(() => {
    saveSession({
      selectedRegion,
      selectedDept,
      selectedCommune,
      villageCount,
      mode,
      sidebarTab,
      selectedDepot,
      tourEndType,
      selectedEndDepot,
      routeInputMode,
      manualWaypoints,
      departureRoadType,
    });
  }, [selectedRegion, selectedDept, selectedCommune, villageCount, mode, sidebarTab, selectedDepot, tourEndType, selectedEndDepot, routeInputMode, manualWaypoints, departureRoadType]);

  const { data: regionsData, isLoading: isLoadingRegions } = useGetRegions();

  const { data: deptsData, isLoading: isLoadingDepts } = useGetDepartements(
    { region: selectedRegion },
    { query: { enabled: !!selectedRegion } }
  );

  const { data: communesData, isLoading: isLoadingCommunes } = useGetCommunes(
    { departement: selectedDept },
    { query: { enabled: !!selectedDept } }
  );

  const { mutate: generateRoute, data: routeData, isPending: isGenerating, error } = useGenerateRoute();

  // Apply pending commune once its department data loads
  useEffect(() => {
    if (pendingCommune && communesData) {
      const found = communesData.communes.find(c => c.nom === pendingCommune.nom);
      if (found) {
        setSelectedCommune(found.nom);
        setPendingCommune(null);
        // Scroll sidebar to generate button
        setTimeout(() => {
          generateBtnRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 300);
      }
    }
  }, [communesData, pendingCommune]);

  // Handle commune selected from map search bar
  const handleMapCommuneSelect = useCallback((commune: SelectedMapCommune) => {
    setFromMap(true);
    setSelectedRegion(commune.region);
    setSelectedDept(commune.departement);
    setSelectedCommune('');
    setPendingCommune(commune);
    setSidebarTab('generate');
    // On mobile, expand the panel to show the selected commune
    setMobilePanelExpanded(true);
  }, []);

  const handleGenerate = () => {
    if (!selectedCommune || !selectedDept) return;
    generateRoute({
      data: {
        startCommune: selectedCommune,
        departement: selectedDept,
        villageCount,
        mode,
        // Pass depot coordinates so the backend can optimize the last stop
        // to be the one closest to the depot, making the return leg coherent.
        ...(selectedDepot ? { depotLat: selectedDepot.lat, depotLng: selectedDepot.lng } : {}),
      },
    });
  };

  const handleRegionChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    setSelectedRegion(e.target.value);
    setSelectedDept('');
    setSelectedCommune('');
    setFromMap(false);
  };

  const handleDeptChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    setSelectedDept(e.target.value);
    setSelectedCommune('');
    setFromMap(false);
  };

  const handleManualGenerate = useCallback(async () => {
    const filled = manualWaypoints.filter(w => w.trim());
    if (filled.length === 0) return;
    setIsManualGenerating(true);
    setManualError(null);
    setManualRouteResult(null);
    try {
      const base = (import.meta.env.BASE_URL ?? '/').replace(/\/$/, '');
      const res = await fetch(`${base}/api/correct-tour`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rawText: filled.join('\n'),
          departureCity: selectedCommune || undefined,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error((err as any).message || `Erreur ${res.status}`);
      }
      const data = await res.json();
      setManualRouteResult(data);
    } catch (err: any) {
      setManualError(err.message || 'Une erreur est survenue.');
    } finally {
      setIsManualGenerating(false);
    }
  }, [manualWaypoints, selectedCommune]);

  const addWaypoint = () => setManualWaypoints(prev => prev.length < 35 ? [...prev, ''] : prev);
  const removeWaypoint = (i: number) => setManualWaypoints(prev => prev.length > 1 ? prev.filter((_, idx) => idx !== i) : prev);
  const updateWaypoint = (i: number, val: string) => setManualWaypoints(prev => prev.map((w, idx) => idx === i ? val : w));

  // ── Save helper ────────────────────────────────────────────────────────────
  const triggerSave = useCallback((key: string, defaultName: string, onConfirm: (name: string) => Promise<void>) => {
    setSaveNameValue(defaultName);
    setSaveNamePrompt({ key, defaultName, onConfirm });
  }, []);

  const confirmSave = useCallback(async () => {
    if (!saveNamePrompt) return;
    const { key, onConfirm } = saveNamePrompt;
    setSaveNamePrompt(null);
    setSaveState(s => ({ ...s, [key]: 'saving' }));
    try {
      await onConfirm(saveNameValue || saveNamePrompt.defaultName);
      setSaveState(s => ({ ...s, [key]: 'saved' }));
      setTimeout(() => setSaveState(s => ({ ...s, [key]: 'idle' })), 3000);
    } catch {
      setSaveState(s => ({ ...s, [key]: 'idle' }));
    }
  }, [saveNamePrompt, saveNameValue]);

  const canGenerate = !!selectedCommune && !isGenerating;
  const canManualGenerate = manualWaypoints.some(w => w.trim()) && !isManualGenerating;
  const isLoadingFromMap = !!pendingCommune;

  // Depot is now directly from the external DepotSearch (any French commune)
  const depotData = selectedDepot;

  // End commune: either the depot or the separately chosen "autre ville"
  const endCommuneData = useMemo<TourDepot | null>(() => {
    if (tourEndType === 'depot') return selectedDepot;
    return selectedEndDepot ?? null;
  }, [tourEndType, selectedDepot, selectedEndDepot]);

  // Effective end point for saving and map display
  const effectiveEndPoint = useMemo<TourEndPoint | null>(() => {
    const src = tourEndType === 'depot' ? depotData : endCommuneData;
    if (!src) return null;
    return { type: tourEndType, name: src.name, postalCode: src.postalCode, lat: src.lat, lng: src.lng };
  }, [tourEndType, depotData, endCommuneData]);

  // Return distance to add when tourEndType === 'depot'
  const returnDistKm = useMemo<number>(() => {
    if (!effectiveEndPoint) return 0;
    const lastAuto = routeData?.villages?.length ? routeData.villages[routeData.villages.length - 1] : null;
    const lastManual = manualRouteResult?.stops?.length ? manualRouteResult.stops[manualRouteResult.stops.length - 1] : null;
    const last = lastAuto ?? lastManual;
    if (!last) return 0;
    return Math.round(hav(last.lat, last.lng, effectiveEndPoint.lat, effectiveEndPoint.lng) * 10) / 10;
  }, [effectiveEndPoint, routeData, manualRouteResult]);

  return (
    <div className="flex flex-col-reverse lg:flex-row h-[100svh] w-full overflow-hidden bg-background">

      {/* ── Sidebar / Bottom sheet ── */}
      <aside
        ref={sidebarRef}
        className={cn(
          "w-full lg:w-[420px] xl:w-[480px] shrink-0 z-20 flex flex-col",
          "bg-white/95 backdrop-blur-2xl",
          "border-t lg:border-t-0 lg:border-r border-border/60",
          "shadow-[0_-4px_28px_-6px_rgba(0,0,0,0.12)] lg:shadow-[8px_0_30px_-15px_rgba(0,0,0,0.1)]",
          "overflow-hidden",
          "transition-[height] duration-300 ease-in-out",
          mobilePanelExpanded ? "h-[88svh] lg:h-screen" : "h-[136px] lg:h-screen",
        )}
      >
        {/* Mobile drag handle */}
        <button
          className="lg:hidden flex flex-col items-center justify-center pt-2.5 pb-1 w-full touch-manipulation shrink-0 focus:outline-none"
          onClick={() => setMobilePanelExpanded(v => !v)}
          aria-label={mobilePanelExpanded ? 'Réduire le panneau' : 'Agrandir le panneau'}
        >
          <div className="w-10 h-1 rounded-full bg-border/60 mb-1" />
        </button>

        {/* Header */}
        <div className="shrink-0 border-b border-border/50 bg-white/50 backdrop-blur-md px-4 pb-3 lg:px-8 lg:pt-6 lg:pb-4">
          <div className="flex items-center gap-3 mb-3 lg:mb-2">
            <div className="w-8 h-8 lg:w-10 lg:h-10 rounded-xl bg-gradient-to-br from-primary to-primary/80 flex items-center justify-center shadow-lg shadow-primary/20 shrink-0">
              <Route className="w-4 h-4 lg:w-5 lg:h-5 text-white" />
            </div>
            <div className="flex-1 min-w-0">
              <h1 className="text-lg lg:text-2xl font-bold font-display text-foreground leading-tight">Minimo</h1>
              <p className="hidden lg:block text-sm text-muted-foreground font-medium">
                Planification logistique territoriale intelligente.
              </p>
            </div>
            {/* Mobile expand/collapse chevron */}
            <button
              className="lg:hidden p-2 -mr-1 rounded-xl text-muted-foreground hover:text-foreground hover:bg-secondary/60 transition-colors touch-manipulation"
              onClick={() => setMobilePanelExpanded(v => !v)}
            >
              {mobilePanelExpanded
                ? <ChevronDown className="w-5 h-5" />
                : <ChevronUp className="w-5 h-5" />
              }
            </button>
          </div>
          {/* Tab switcher */}
          <div className="flex bg-secondary/70 p-1 rounded-xl border border-border/50 gap-0.5">
            <button
              onClick={() => { setSidebarTab('generate'); setCorrectedResult(null); setMapSavedTour(null); setMobilePanelExpanded(true); }}
              className={cn(
                "flex-1 py-2.5 lg:py-2 px-2 rounded-lg text-[11px] font-bold transition-all duration-200 flex items-center justify-center gap-1 touch-manipulation",
                sidebarTab === 'generate'
                  ? "bg-white text-primary shadow-sm ring-1 ring-black/5"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <MapIcon className="w-3 h-3" />
              Générer
            </button>
            <button
              onClick={() => { setSidebarTab('correct'); setMapSavedTour(null); setMobilePanelExpanded(true); }}
              className={cn(
                "flex-1 py-2.5 lg:py-2 px-2 rounded-lg text-[11px] font-bold transition-all duration-200 flex items-center justify-center gap-1 touch-manipulation",
                sidebarTab === 'correct'
                  ? "bg-white text-violet-600 shadow-sm ring-1 ring-black/5"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <Sparkles className="w-3 h-3" />
              Corriger
            </button>
            <button
              onClick={() => { setSidebarTab('saved'); setMobilePanelExpanded(true); }}
              className={cn(
                "flex-1 py-2.5 lg:py-2 px-2 rounded-lg text-[11px] font-bold transition-all duration-200 flex items-center justify-center gap-1 touch-manipulation",
                sidebarTab === 'saved'
                  ? "bg-white text-amber-600 shadow-sm ring-1 ring-black/5"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <Bookmark className="w-3 h-3" />
              Tournées
            </button>
          </div>
        </div>

        {/* ── Scrollable content area ── */}
        <div className="flex-1 overflow-y-auto overscroll-contain">

        {/* ── Onglet Corriger ── */}
        {sidebarTab === 'correct' && (
          <div className="p-4 lg:p-8 flex flex-col gap-6">

            {/* ── Dépôt & Livraison (partagé) ── */}
            <div className="flex flex-col gap-4 bg-amber-50/60 border border-amber-100 rounded-2xl p-4">
              <h2 className="text-sm font-display font-semibold text-amber-800 flex items-center gap-2">
                <Home className="w-4 h-4 text-amber-500" />
                Dépôt & Livraison
              </h2>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground/70 ml-1 flex items-center gap-1.5">
                  <Home className="w-3 h-3 text-amber-500" />
                  Dépôt livreur <span className="font-normal text-muted-foreground italic">— toute la France</span>
                </label>
                <DepotSearch value={selectedDepot} onChange={setSelectedDepot} />
              </div>
              {/* ── Route de départ — visible only when depot is set ── */}
              {selectedDepot && (
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground/70 ml-1 flex items-center gap-1.5">
                    <Navigation className="w-3 h-3 text-green-600" />
                    Route au départ
                    <span className="font-normal text-muted-foreground italic">— dépôt → 1er arrêt</span>
                  </label>
                  <div className="flex gap-1.5">
                    {(['autoroute', 'nationale', 'departementale'] as const).map((type) => {
                      const meta = {
                        autoroute:     { code: 'A', label: 'Autoroute',      badge: 'bg-blue-600 text-white',          card: 'bg-blue-50 border-blue-500 text-blue-900',   idle: 'border-border text-muted-foreground hover:border-blue-300 hover:text-blue-700' },
                        nationale:     { code: 'N', label: 'Nationale',      badge: 'bg-red-600 text-white',           card: 'bg-red-50 border-red-500 text-red-900',       idle: 'border-border text-muted-foreground hover:border-red-300 hover:text-red-700' },
                        departementale:{ code: 'D', label: 'Départementale', badge: 'bg-amber-400 text-amber-900',     card: 'bg-amber-50 border-amber-500 text-amber-900', idle: 'border-border text-muted-foreground hover:border-amber-300 hover:text-amber-700' },
                      }[type];
                      const active = departureRoadType === type;
                      return (
                        <button
                          key={type}
                          onClick={() => setDepartureRoadType(type)}
                          className={cn(
                            "flex-1 py-2 px-1.5 rounded-xl border-2 transition-all text-center flex flex-col items-center gap-1",
                            active ? meta.card : meta.idle
                          )}
                        >
                          <span className={cn("text-[11px] font-black w-6 h-6 flex items-center justify-center rounded-md leading-none shadow-sm", meta.badge)}>
                            {meta.code}
                          </span>
                          <span className="text-[9px] font-semibold leading-tight">{meta.label}</span>
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-[10px] text-green-700 bg-green-50 border border-green-200 rounded-lg px-2.5 py-1 flex items-center gap-1.5">
                    <Navigation className="w-3 h-3 shrink-0" />
                    Simulation affichée en vert sur la carte
                  </p>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground/70 ml-1 flex items-center gap-1.5">
                  <CornerDownRight className="w-3 h-3 text-sky-500" />
                  Fin de tournée
                </label>
                <div className="flex gap-2">
                  <button
                    onClick={() => setTourEndType('depot')}
                    className={cn(
                      "flex-1 flex items-center justify-center gap-1 py-2 px-2 rounded-xl border-2 text-[11px] font-bold transition-all",
                      tourEndType === 'depot'
                        ? "bg-amber-100 border-amber-400 text-amber-700"
                        : "border-border text-muted-foreground hover:border-amber-200 hover:text-amber-700"
                    )}
                  >
                    <RotateCcw className="w-3 h-3" />Retour au dépôt
                  </button>
                  <button
                    onClick={() => setTourEndType('other')}
                    className={cn(
                      "flex-1 flex items-center justify-center gap-1 py-2 px-2 rounded-xl border-2 text-[11px] font-bold transition-all",
                      tourEndType === 'other'
                        ? "bg-sky-50 border-sky-400 text-sky-700"
                        : "border-border text-muted-foreground hover:border-sky-200 hover:text-sky-700"
                    )}
                  >
                    <CornerDownRight className="w-3 h-3" />Autre ville
                  </button>
                </div>
                {tourEndType === 'other' && (
                  <DepotSearch
                    value={selectedEndDepot}
                    onChange={setSelectedEndDepot}
                    placeholder="Ville de fin de tournée..."
                  />
                )}
                {tourEndType === 'depot' && selectedDepot && (
                  <p className="text-[11px] text-amber-600 bg-amber-50 border border-amber-200 rounded-lg px-3 py-1.5 flex items-center gap-1.5">
                    <Home className="w-3 h-3 shrink-0" />
                    Retour à <span className="font-bold">{selectedDepot.name}</span>
                  </p>
                )}
              </div>
            </div>

            <TourCorrectorPanel
              result={correctedResult}
              onResult={(r) => setCorrectedResult(r.stops.length > 0 ? r : null)}
              onEdit={(names) => {
                setManualWaypoints(names.length > 0 ? names : ['', '']);
                setManualRouteResult(null);
                setManualError(null);
                setRouteInputMode('manual');
                setCorrectedResult(null);
                setSidebarTab('generate');
              }}
              onSave={correctedResult?.stops.length ? () => {
                const key = 'corrected';
                const firstName = correctedResult.stops[0]?.name ?? 'Départ';
                const lastName = correctedResult.stops[correctedResult.stops.length - 1]?.name ?? 'Arrivée';
                triggerSave(key, `${firstName} → ${lastName}`, async (name) => {
                  await saveTourToApi({
                    name,
                    mode: 'corrected',
                    stops: correctedResult.stops.map(s => ({ name: s.name, postalCode: s.postalCode ?? '', lat: s.lat, lng: s.lng, order: s.order })),
                    totalDistance: correctedResult.totalDistance,
                    depot: depotData ?? null,
                    endPoint: effectiveEndPoint ?? null,
                  });
                });
              } : undefined}
              saveState={saveState['corrected']}
              externalDepartureName={selectedDepot?.name}
            />
          </div>
        )}

        {/* ── Onglet Mes tournées ── */}
        {sidebarTab === 'saved' && (
          <div className="p-4 lg:p-8">
            <SavedToursPanel
              onViewOnMap={(tour) => {
                setRebalanceMapData(null);
                setMapSavedTour(tour);
              }}
              onEndPointChanged={(updated) => {
                setMapSavedTour(prev => prev?.id === updated.id ? updated : prev);
              }}
              onRebalanceMap={(stopsA, tourA, stopsB, tourB) => {
                setMapSavedTour(null);
                setRebalanceMapData({ stopsA, tourA, stopsB, tourB });
                setMobilePanelExpanded(false);
              }}
            />
          </div>
        )}

        {/* ── Onglet Générer ── */}
        {sidebarTab === 'generate' && (
        <div className="p-4 lg:p-8 flex flex-col gap-6 lg:gap-8">

          {/* Bannière "depuis la carte" */}
          <AnimatePresence>
            {fromMap && (
              <motion.div
                initial={{ opacity: 0, height: 0, y: -8 }}
                animate={{ opacity: 1, height: 'auto', y: 0 }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.25 }}
                className="flex items-center gap-3 bg-primary/8 border border-primary/20 rounded-xl px-4 py-3"
              >
                <MapPin className="w-4 h-4 text-primary shrink-0" />
                <div className="flex-1">
                  <p className="text-sm font-semibold text-primary">
                    {isLoadingFromMap ? 'Chargement de la commune...' : selectedCommune
                      ? `${selectedCommune} sélectionné`
                      : 'Commune sélectionnée depuis la carte'}
                  </p>
                  {isLoadingFromMap && (
                    <p className="text-xs text-primary/60 mt-0.5">Récupération des données du département</p>
                  )}
                </div>
                {isLoadingFromMap
                  ? <Loader2 className="w-4 h-4 text-primary animate-spin shrink-0" />
                  : <button onClick={() => setFromMap(false)} className="text-primary/50 hover:text-primary transition-colors">
                      <X className="w-4 h-4" />
                    </button>
                }
              </motion.div>
            )}
          </AnimatePresence>

          {/* Zone de recherche */}
          <div className="flex flex-col gap-5">
            <h2 className="text-lg font-display font-semibold text-foreground flex items-center gap-2">
              <Globe2 className="w-5 h-5 text-primary" />
              Zone de recherche
            </h2>

            {/* Région */}
            <div className="space-y-2">
              <label className="text-sm font-semibold text-foreground/80 ml-1">Région</label>
              <div className="relative">
                <select
                  value={selectedRegion}
                  onChange={handleRegionChange}
                  disabled={isLoadingRegions}
                  className="w-full appearance-none bg-secondary/50 border-2 border-transparent hover:border-border focus:border-primary focus:bg-white focus:ring-4 focus:ring-primary/10 rounded-xl px-4 py-3.5 text-foreground font-medium transition-all outline-none disabled:opacity-50 cursor-pointer text-sm"
                >
                  <option value="">Sélectionnez une région...</option>
                  {regionsData?.regions.map((r) => (
                    <option key={r.code} value={r.code}>{r.nom}</option>
                  ))}
                </select>
                {isLoadingRegions
                  ? <Loader2 className="absolute right-4 top-1/2 -translate-y-1/2 w-4 h-4 text-primary animate-spin" />
                  : <ChevronDown className="absolute right-4 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
                }
              </div>
            </div>

            {/* Département */}
            <div className="space-y-2">
              <label className="text-sm font-semibold text-foreground/80 ml-1">Département</label>
              <div className="relative">
                <select
                  value={selectedDept}
                  onChange={handleDeptChange}
                  disabled={!selectedRegion || isLoadingDepts}
                  className="w-full appearance-none bg-secondary/50 border-2 border-transparent hover:border-border focus:border-primary focus:bg-white focus:ring-4 focus:ring-primary/10 rounded-xl px-4 py-3.5 text-foreground font-medium transition-all outline-none disabled:opacity-50 cursor-pointer text-sm"
                >
                  <option value="">Sélectionnez un département...</option>
                  {deptsData?.departements.map((d) => (
                    <option key={d.code} value={d.code}>{d.code} – {d.nom}</option>
                  ))}
                </select>
                {isLoadingDepts
                  ? <Loader2 className="absolute right-4 top-1/2 -translate-y-1/2 w-4 h-4 text-primary animate-spin" />
                  : <ChevronDown className="absolute right-4 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
                }
              </div>
            </div>

            {/* Commune de départ (pour la génération auto) */}
            <div className="space-y-2">
              <label className="text-sm font-semibold text-foreground/80 ml-1 flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-primary" />
                Commune de départ
                {communesData && (
                  <span className="ml-1 text-xs font-normal text-muted-foreground">
                    ({communesData.communes.length} communes)
                  </span>
                )}
              </label>
              <CommuneSearch
                communes={communesData?.communes ?? []}
                value={selectedCommune}
                onChange={setSelectedCommune}
                disabled={!selectedDept}
                isLoading={isLoadingCommunes}
              />
            </div>

          </div>

          <hr className="border-border/50" />

          {/* ── Section Dépôt & Livraison (partagée auto + manuel) ── */}
          <div className="flex flex-col gap-5">
            <h2 className="text-lg font-display font-semibold text-foreground flex items-center gap-2">
              <Home className="w-5 h-5 text-amber-500" />
              Dépôt & Livraison
            </h2>

            {/* Dépôt livreur — recherche toutes communes France */}
            <div className="space-y-2">
              <label className="text-sm font-semibold text-foreground/80 ml-1 flex items-center gap-1.5">
                <Home className="w-3.5 h-3.5 text-amber-500" />
                Dépôt livreur
                <span className="ml-1 text-xs font-normal text-muted-foreground italic">— toute la France</span>
              </label>
              <DepotSearch value={selectedDepot} onChange={setSelectedDepot} />
            </div>

            {/* Fin de tournée */}
            <div className="space-y-2">
              <label className="text-sm font-semibold text-foreground/80 ml-1 flex items-center gap-1.5">
                <CornerDownRight className="w-3.5 h-3.5 text-sky-500" />
                Fin de tournée
              </label>
              <div className="flex gap-2">
                <button
                  onClick={() => setTourEndType('depot')}
                  className={cn(
                    "flex-1 flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl border-2 text-xs font-bold transition-all",
                    tourEndType === 'depot'
                      ? "bg-amber-50 border-amber-400 text-amber-700"
                      : "border-border text-muted-foreground hover:border-amber-200 hover:text-amber-700"
                  )}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Retour au dépôt
                </button>
                <button
                  onClick={() => setTourEndType('other')}
                  className={cn(
                    "flex-1 flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl border-2 text-xs font-bold transition-all",
                    tourEndType === 'other'
                      ? "bg-sky-50 border-sky-400 text-sky-700"
                      : "border-border text-muted-foreground hover:border-sky-200 hover:text-sky-700"
                  )}
                >
                  <CornerDownRight className="w-3.5 h-3.5" />
                  Autre ville
                </button>
              </div>
              {tourEndType === 'other' && (
                <div className="mt-1">
                  <DepotSearch
                    value={selectedEndDepot}
                    onChange={setSelectedEndDepot}
                    placeholder="Ville de fin de tournée..."
                  />
                </div>
              )}
              {tourEndType === 'depot' && selectedDepot && (
                <p className="text-[11px] text-amber-600 bg-amber-50 border border-amber-200 rounded-lg px-3 py-1.5 flex items-center gap-1.5">
                  <Home className="w-3 h-3 shrink-0" />
                  Retour à <span className="font-bold">{selectedDepot.name}</span>
                </p>
              )}
            </div>
          </div>

          <hr className="border-border/50" />

          {/* Paramètres du parcours */}
          <div className="flex flex-col gap-5">
            <h2 className="text-lg font-display font-semibold text-foreground flex items-center gap-2">
              <SettingsIcon className="w-5 h-5 text-primary" />
              Paramètres du parcours
            </h2>

            {/* Mode auto / manuel toggle */}
            <div className="flex bg-secondary/70 p-1 rounded-xl border border-border/50">
              <button
                onClick={() => { setRouteInputMode('auto'); setManualRouteResult(null); setManualError(null); }}
                className={cn(
                  "flex-1 py-2 px-3 rounded-lg text-xs font-bold transition-all duration-200 flex items-center justify-center gap-1.5",
                  routeInputMode === 'auto'
                    ? "bg-white text-primary shadow-sm ring-1 ring-black/5"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <Wand2 className="w-3.5 h-3.5" />
                Automatique
              </button>
              <button
                onClick={() => { setRouteInputMode('manual'); }}
                className={cn(
                  "flex-1 py-2 px-3 rounded-lg text-xs font-bold transition-all duration-200 flex items-center justify-center gap-1.5",
                  routeInputMode === 'manual'
                    ? "bg-white text-primary shadow-sm ring-1 ring-black/5"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <ListOrdered className="w-3.5 h-3.5" />
                Manuel
              </button>
            </div>

            {/* ── Mode Automatique ── */}
            {routeInputMode === 'auto' && (
              <>
                {/* Slider */}
                <div className="space-y-4">
                  <div className="flex items-center justify-between ml-1">
                    <label className="text-sm font-semibold text-foreground/80">Nombre d'étapes</label>
                    <span className="bg-primary/10 text-primary font-bold px-3 py-1 rounded-lg text-sm">
                      {villageCount} villages
                    </span>
                  </div>
                  <input
                    type="range"
                    min="2"
                    max="35"
                    value={villageCount}
                    onChange={(e) => setVillageCount(parseInt(e.target.value))}
                    className="w-full accent-primary"
                  />
                  <div className="flex justify-between text-xs text-muted-foreground px-1">
                    <span>2</span>
                    <span>35</span>
                  </div>
                </div>

                {/* Algorithme Toggle */}
                <div className="space-y-2">
                  <label className="text-sm font-semibold text-foreground/80 ml-1">Algorithme de tracé</label>
                  <div className="flex flex-col gap-1.5">
                    <div className="flex bg-secondary/50 p-1.5 rounded-xl border border-border/50">
                      <button
                        onClick={() => setMode('logical')}
                        className={cn(
                          "flex-1 py-2 px-3 rounded-lg text-xs font-semibold transition-all duration-200",
                          mode === 'logical'
                            ? "bg-white text-primary shadow-sm ring-1 ring-black/5"
                            : "text-muted-foreground hover:text-foreground"
                        )}
                      >
                        Proximité
                      </button>
                      <button
                        onClick={() => setMode('random')}
                        className={cn(
                          "flex-1 py-2 px-3 rounded-lg text-xs font-semibold transition-all duration-200",
                          mode === 'random'
                            ? "bg-white text-primary shadow-sm ring-1 ring-black/5"
                            : "text-muted-foreground hover:text-foreground"
                        )}
                      >
                        Aléatoire
                      </button>
                      <button
                        onClick={() => setMode('corridor')}
                        className={cn(
                          "flex-1 py-2 px-3 rounded-lg text-xs font-semibold transition-all duration-200",
                          mode === 'corridor'
                            ? "bg-emerald-600 text-white shadow-sm"
                            : "text-muted-foreground hover:text-emerald-700"
                        )}
                      >
                        Corridor
                      </button>
                    </div>
                    {mode === 'corridor' && (
                      <p className="text-[11px] text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-1.5">
                        Détecte le hub central de la zone, regroupe les communes en corridors géographiques et construit la tournée en balayant les axes logistiques.
                      </p>
                    )}
                  </div>
                </div>

                {error && (
                  <div className="p-4 rounded-xl bg-destructive/10 border border-destructive/20 text-destructive text-sm font-medium flex items-start gap-3">
                    <div className="mt-0.5 font-bold shrink-0">!</div>
                    <div>Erreur lors de la génération. {(error as any)?.message || 'Veuillez réessayer.'}</div>
                  </div>
                )}

                <button
                  ref={generateBtnRef}
                  onClick={handleGenerate}
                  disabled={!canGenerate}
                  className="w-full mt-2 group relative overflow-hidden px-6 py-4 rounded-xl font-bold text-white shadow-lg shadow-primary/25 bg-gradient-to-r from-primary to-primary/80 hover:shadow-xl hover:shadow-primary/30 hover:-translate-y-0.5 active:translate-y-0 active:shadow-md disabled:opacity-50 disabled:cursor-not-allowed disabled:transform-none transition-all duration-300"
                >
                  <div className="relative z-10 flex items-center justify-center gap-2">
                    {isGenerating ? (
                      <><Loader2 className="w-5 h-5 animate-spin" />Génération en cours...</>
                    ) : (
                      <><MapIcon className="w-5 h-5 group-hover:rotate-12 transition-transform" />Générer la tournée</>
                    )}
                  </div>
                </button>
              </>
            )}

            {/* ── Mode Manuel ── */}
            {routeInputMode === 'manual' && (
              <>
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <label className="text-sm font-semibold text-foreground/80 flex items-center gap-1.5">
                      <ListOrdered className="w-4 h-4 text-primary" />
                      Étapes à visiter
                    </label>
                    <span className="text-xs text-muted-foreground">{manualWaypoints.filter(w => w.trim()).length} / {manualWaypoints.length} renseignées</span>
                  </div>

                  {/* Waypoint list */}
                  <div className="flex flex-col gap-2">
                    <AnimatePresence initial={false}>
                      {manualWaypoints.map((wp, i) => (
                        <motion.div
                          key={i}
                          initial={{ opacity: 0, height: 0, y: -6 }}
                          animate={{ opacity: 1, height: 'auto', y: 0 }}
                          exit={{ opacity: 0, height: 0, y: -6 }}
                          transition={{ duration: 0.18 }}
                          className="flex items-center gap-2"
                        >
                          <div className="flex items-center gap-2 flex-1 relative">
                            <div className={cn(
                              "w-6 h-6 shrink-0 rounded-full flex items-center justify-center text-[10px] font-bold border-2",
                              i === 0 && selectedCommune ? "bg-primary text-white border-primary/30" : "bg-white text-muted-foreground border-border"
                            )}>
                              {i === 0 && selectedCommune ? '⚑' : i + 1}
                            </div>
                            <input
                              type="text"
                              value={wp}
                              onChange={e => updateWaypoint(i, e.target.value)}
                              onKeyDown={e => { if (e.key === 'Enter' && i === manualWaypoints.length - 1) addWaypoint(); }}
                              placeholder={i === 0 && selectedCommune ? selectedCommune + ' (départ)' : `Ville ${i + 1}…`}
                              className="flex-1 rounded-xl border-2 border-transparent bg-secondary/60 focus:border-primary/50 focus:bg-white focus:ring-4 focus:ring-primary/10 px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground/50 outline-none transition-all"
                            />
                          </div>
                          <button
                            onClick={() => removeWaypoint(i)}
                            disabled={manualWaypoints.length === 1}
                            className="w-8 h-8 shrink-0 flex items-center justify-center rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </motion.div>
                      ))}
                    </AnimatePresence>
                  </div>

                  {/* Add button */}
                  <button
                    onClick={addWaypoint}
                    disabled={manualWaypoints.length >= 35}
                    className="flex items-center justify-center gap-2 w-full py-2.5 rounded-xl border-2 border-dashed border-border text-sm font-semibold text-muted-foreground hover:border-primary/50 hover:text-primary hover:bg-primary/5 disabled:opacity-40 disabled:cursor-not-allowed transition-all mt-1"
                  >
                    <Plus className="w-4 h-4" />
                    Ajouter une étape
                  </button>
                </div>

                {selectedCommune && (
                  <p className="text-xs text-muted-foreground bg-primary/5 border border-primary/10 rounded-lg px-3 py-2 flex items-center gap-1.5">
                    <Flag className="w-3.5 h-3.5 text-primary shrink-0" />
                    Départ fixe depuis <span className="font-bold text-primary">{selectedCommune}</span>
                  </p>
                )}

                {manualError && (
                  <div className="p-3 rounded-xl bg-destructive/10 border border-destructive/20 text-destructive text-sm flex items-start gap-2">
                    <X className="w-4 h-4 mt-0.5 shrink-0" />
                    {manualError}
                  </div>
                )}

                <button
                  ref={generateBtnRef}
                  onClick={handleManualGenerate}
                  disabled={!canManualGenerate}
                  className="w-full mt-1 group relative overflow-hidden px-6 py-4 rounded-xl font-bold text-white shadow-lg shadow-primary/25 bg-gradient-to-r from-primary to-primary/80 hover:shadow-xl hover:shadow-primary/30 hover:-translate-y-0.5 active:translate-y-0 active:shadow-md disabled:opacity-50 disabled:cursor-not-allowed disabled:transform-none transition-all duration-300"
                >
                  <div className="relative z-10 flex items-center justify-center gap-2">
                    {isManualGenerating ? (
                      <><Loader2 className="w-5 h-5 animate-spin" />Optimisation en cours...</>
                    ) : (
                      <><Route className="w-5 h-5 group-hover:scale-110 transition-transform" />Optimiser l'itinéraire</>
                    )}
                  </div>
                </button>

                {/* Manual results */}
                <AnimatePresence>
                  {manualRouteResult && manualRouteResult.stops.length > 0 && (
                    <motion.div
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -8 }}
                      transition={{ duration: 0.3 }}
                      className="flex flex-col gap-4 pt-4 border-t border-border/50"
                    >
                      <div className="flex items-center justify-between">
                        <h4 className="text-sm font-bold text-foreground flex items-center gap-2">
                          <Route className="w-4 h-4 text-primary" />
                          Itinéraire optimisé
                        </h4>
                        <span className="text-xs font-bold text-primary bg-primary/10 px-2 py-1 rounded-lg">
                          {manualRouteResult.totalDistance} km
                        </span>
                      </div>

                      {manualRouteResult.unmatched.length > 0 && (
                        <div className="bg-amber-50 border border-amber-200 rounded-xl p-3">
                          <p className="text-xs font-bold text-amber-700 mb-1.5">Communes non trouvées :</p>
                          <div className="flex flex-wrap gap-1">
                            {manualRouteResult.unmatched.map((n, i) => (
                              <span key={i} className="text-xs px-2 py-0.5 bg-amber-100 text-amber-700 rounded-md border border-amber-200">{n}</span>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                        {manualRouteResult.stops.map((stop, i) => (
                          <div key={i} className="flex items-center gap-3 bg-white border border-border/60 rounded-xl px-3 py-2.5 shadow-sm">
                            <div className={cn(
                              "w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold border-2 shrink-0",
                              i === 0 ? "bg-primary text-white border-white" :
                              i === manualRouteResult.stops.length - 1 ? "bg-sky-500 text-white border-white" :
                              "bg-white text-gray-600 border-gray-200"
                            )}>
                              {i === 0 ? '⚑' : i === manualRouteResult.stops.length - 1 ? '★' : stop.order}
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="text-sm font-semibold truncate">{stop.name}</div>
                              {stop.status === 'fuzzy' && stop.originalInput !== stop.name && (
                                <div className="text-xs text-muted-foreground truncate">← {stop.originalInput}</div>
                              )}
                            </div>
                            <span className={cn(
                              "text-xs px-2 py-0.5 rounded-md font-medium shrink-0 border",
                              stop.status === 'matched' ? "bg-emerald-50 text-emerald-700 border-emerald-200" :
                              "bg-amber-50 text-amber-700 border-amber-200"
                            )}>
                              {stop.status === 'matched' ? 'Exact' : 'Approx.'}
                            </span>
                          </div>
                        ))}
                      </div>

                      <div className="flex gap-2">
                        <button
                          disabled={saveState['manual'] === 'saving' || saveState['manual'] === 'saved'}
                          onClick={() => {
                            const key = 'manual';
                            const firstName = manualRouteResult.stops[0]?.name ?? 'Départ';
                            const lastName = manualRouteResult.stops[manualRouteResult.stops.length - 1]?.name ?? 'Arrivée';
                            triggerSave(key, `${firstName} → ${lastName}`, async (name) => {
                              await saveTourToApi({
                                name,
                                mode: 'manual',
                                stops: manualRouteResult.stops.map(s => ({ name: s.name, postalCode: s.postalCode ?? '', lat: s.lat, lng: s.lng, order: s.order })),
                                totalDistance: Math.round((manualRouteResult.totalDistance + returnDistKm) * 10) / 10,
                                depot: depotData ?? null,
                                endPoint: effectiveEndPoint ?? null,
                              });
                            });
                          }}
                          className={cn(
                            "flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-semibold border-2 transition-all",
                            saveState['manual'] === 'saved'
                              ? "border-emerald-300 text-emerald-600 bg-emerald-50"
                              : "border-dashed border-amber-300 text-amber-600 hover:bg-amber-50 hover:border-amber-500 disabled:opacity-50"
                          )}
                        >
                          {saveState['manual'] === 'saving' ? <Loader2 className="w-4 h-4 animate-spin" /> :
                           saveState['manual'] === 'saved' ? <BookmarkCheck className="w-4 h-4" /> :
                           <Bookmark className="w-4 h-4" />}
                          {saveState['manual'] === 'saved' ? 'Enregistrée' : 'Enregistrer'}
                        </button>
                        <button
                          onClick={() => { setManualRouteResult(null); setManualWaypoints(['', '']); setManualError(null); }}
                          className="flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-sm font-semibold text-muted-foreground border-2 border-dashed border-border hover:border-primary/30 hover:text-primary hover:bg-primary/5 transition-all"
                        >
                          <X className="w-4 h-4" />
                          Réinitialiser
                        </button>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </>
            )}
          </div>

          {/* Results */}
          <AnimatePresence>
            {routeData && !isGenerating && (
              <motion.div
                initial={{ opacity: 0, height: 0, y: 20 }}
                animate={{ opacity: 1, height: 'auto', y: 0 }}
                exit={{ opacity: 0, height: 0, y: -20 }}
                transition={{ duration: 0.4, ease: [0.25, 1, 0.5, 1] }}
                className="flex flex-col gap-6 pt-6 border-t border-border/50"
              >
                <div className="bg-primary/5 rounded-2xl p-5 border border-primary/10">
                  <h3 className="font-display font-bold text-primary flex items-center gap-2 text-lg">
                    <Flag className="w-5 h-5" />
                    Résumé du parcours
                  </h3>
                  <div className="mt-3 grid grid-cols-2 gap-4">
                    <div>
                      <div className="text-xs text-muted-foreground font-semibold uppercase tracking-wider mb-1">DISTANCE</div>
                      <div className="text-2xl font-bold text-foreground">
                        {Math.round(routeData.totalDistance)} <span className="text-base font-medium text-muted-foreground">km</span>
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-muted-foreground font-semibold uppercase tracking-wider mb-1">ÉTAPES</div>
                      <div className="text-2xl font-bold text-foreground">{routeData.villages.length}</div>
                    </div>
                  </div>
                </div>

                <div className="flex flex-col gap-3">
                  <h4 className="font-display font-bold text-foreground mb-1">Itinéraire détaillé</h4>
                  <div className="space-y-3 relative before:absolute before:inset-y-4 before:left-4 before:-ml-[1px] before:w-[2px] before:bg-border/50 before:z-0">
                    {routeData.villages.map((v, i) => (
                      <motion.div
                        initial={{ opacity: 0, x: -10 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: i * 0.04 + 0.1 }}
                        key={`${v.postalCode}-${i}`}
                        className="relative z-10 flex items-center gap-4 group"
                      >
                        <div className={cn(
                          "w-8 h-8 shrink-0 rounded-full flex items-center justify-center text-xs font-bold shadow-md border-2 transition-transform group-hover:scale-110",
                          i === 0 ? "bg-primary text-white border-primary-foreground" :
                          i === routeData.villages.length - 1 ? "bg-accent text-white border-accent-foreground" :
                          "bg-card text-foreground border-border"
                        )}>
                          {v.order}
                        </div>
                        <div className="flex-1 bg-white border border-border/50 rounded-xl p-3 shadow-sm group-hover:shadow-md transition-shadow group-hover:border-primary/20">
                          <div className="flex justify-between items-center">
                            <span className="font-bold text-foreground font-display">{v.name}</span>
                            <span className="text-xs font-medium px-2 py-1 bg-secondary rounded-md text-muted-foreground">{v.postalCode}</span>
                          </div>
                        </div>
                        {i < routeData.villages.length - 1 && (
                          <div className="absolute right-8 -bottom-3 text-muted-foreground/40 hidden lg:block">
                            <ArrowRight className="w-4 h-4 rotate-90" />
                          </div>
                        )}
                      </motion.div>
                    ))}
                  </div>
                </div>

                {/* Actions: Modifier + Enregistrer */}
                <div className="flex gap-2">
                  <button
                    onClick={() => {
                      const names = routeData.villages.map(v => v.name);
                      setManualWaypoints(names.length > 0 ? names : ['', '']);
                      setManualRouteResult(null);
                      setManualError(null);
                      setRouteInputMode('manual');
                    }}
                    className="flex-1 flex items-center justify-center gap-2 py-3 rounded-xl border-2 border-dashed border-primary/30 text-sm font-semibold text-primary hover:bg-primary/5 hover:border-primary/60 transition-all"
                  >
                    <Pencil className="w-4 h-4" />
                    Modifier
                  </button>
                  <button
                    disabled={saveState['auto'] === 'saving' || saveState['auto'] === 'saved'}
                    onClick={() => {
                      const key = 'auto';
                      const firstName = routeData.villages[0]?.name ?? 'Départ';
                      const lastName = routeData.villages[routeData.villages.length - 1]?.name ?? 'Arrivée';
                      triggerSave(key, `${firstName} → ${lastName}`, async (name) => {
                        await saveTourToApi({
                          name,
                          mode: 'auto',
                          stops: routeData.villages.map(v => ({ name: v.name, postalCode: v.postalCode, lat: v.lat, lng: v.lng, order: v.order })),
                          totalDistance: Math.round(routeData.totalDistance + returnDistKm),
                          region: selectedRegion,
                          department: selectedDept,
                          depot: depotData ?? null,
                          endPoint: effectiveEndPoint ?? null,
                        });
                      });
                    }}
                    className={cn(
                      "flex-1 flex items-center justify-center gap-2 py-3 rounded-xl border-2 text-sm font-semibold transition-all",
                      saveState['auto'] === 'saved'
                        ? "border-emerald-300 text-emerald-600 bg-emerald-50"
                        : "border-dashed border-amber-300 text-amber-600 hover:bg-amber-50 hover:border-amber-500 disabled:opacity-50"
                    )}
                  >
                    {saveState['auto'] === 'saving' ? <Loader2 className="w-4 h-4 animate-spin" /> :
                     saveState['auto'] === 'saved' ? <BookmarkCheck className="w-4 h-4" /> :
                     <Bookmark className="w-4 h-4" />}
                    {saveState['auto'] === 'saved' ? 'Enregistrée' : 'Enregistrer'}
                  </button>
                </div>

              </motion.div>
            )}
          </AnimatePresence>

        </div>
        )} {/* end sidebarTab === 'generate' */}

        </div>{/* end scrollable content area */}
      </aside>

      {/* ── Map — toujours visible ── */}
      <main className="flex-1 min-h-0 relative z-10">
        <MapPanel
          villages={
            rebalanceMapData
              ? rebalanceMapData.stopsA.map(s => ({ name: s.name, postalCode: s.postalCode, lat: s.lat, lng: s.lng, order: s.order }))
              : (sidebarTab === 'generate' && routeInputMode === 'auto' && !mapSavedTour) ? routeData?.villages
              : undefined
          }
          correctedStops={
            rebalanceMapData
              ? rebalanceMapData.stopsB.map(s => ({ name: s.name, postalCode: s.postalCode, lat: s.lat, lng: s.lng, order: s.order, status: 'matched' as const, originalInput: s.name }))
              : (sidebarTab === 'saved' && mapSavedTour)
              ? mapSavedTour.stops.map(s => ({ name: s.name, postalCode: s.postalCode, lat: s.lat, lng: s.lng, order: s.order, status: 'matched' as const, originalInput: s.name }))
              : sidebarTab === 'correct' ? correctedResult?.stops
              : (sidebarTab === 'generate' && routeInputMode === 'manual') ? manualRouteResult?.stops
              : undefined
          }
          onCommuneSelect={handleMapCommuneSelect}
          tourInfo={
            rebalanceMapData
              ? { name: rebalanceMapData.tourA.name, totalDistance: calcRebalanceDist(rebalanceMapData.stopsA), mode: rebalanceMapData.tourA.mode } as TourInfo
              : (sidebarTab === 'saved' && mapSavedTour)
              ? { name: mapSavedTour.name, totalDistance: mapSavedTour.totalDistance, mode: mapSavedTour.mode } as TourInfo
              : sidebarTab === 'correct' && correctedResult
              ? { name: 'Tournée corrigée IA', totalDistance: correctedResult.totalDistance, mode: 'corrected' } as TourInfo
              : sidebarTab === 'generate' && routeInputMode === 'manual' && manualRouteResult
              ? { name: 'Tournée manuelle', totalDistance: manualRouteResult.totalDistance, mode: 'manual' } as TourInfo
              : sidebarTab === 'generate' && routeInputMode === 'auto' && routeData
              ? { name: 'Tournée générée', totalDistance: Math.round(routeData.totalDistance), mode: 'generated' } as TourInfo
              : undefined
          }
          correctedTourInfo={
            rebalanceMapData
              ? { name: rebalanceMapData.tourB.name, totalDistance: calcRebalanceDist(rebalanceMapData.stopsB), mode: rebalanceMapData.tourB.mode } as TourInfo
              : undefined
          }
          endPoint={
            rebalanceMapData ? null
            : (sidebarTab === 'saved' && mapSavedTour) ? (mapSavedTour.endPoint ?? null)
            : sidebarTab === 'generate' || sidebarTab === 'correct' ? effectiveEndPoint
            : null
          }
          departurePoint={
            selectedDepot && (sidebarTab === 'generate' || sidebarTab === 'correct') && !rebalanceMapData
              ? { lat: selectedDepot.lat, lng: selectedDepot.lng, name: selectedDepot.name }
              : null
          }
          departureRoadType={departureRoadType}
        />
      </main>

      {/* ── Save name prompt modal ── */}
      <AnimatePresence>
        {saveNamePrompt && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4"
            onClick={() => setSaveNamePrompt(null)}
          >
            <motion.div
              initial={{ scale: 0.92, opacity: 0, y: 12 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.95, opacity: 0, y: 8 }}
              transition={{ type: 'spring', stiffness: 350, damping: 28 }}
              onClick={e => e.stopPropagation()}
              className="bg-white rounded-2xl shadow-2xl p-6 w-full max-w-sm flex flex-col gap-4"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-100 flex items-center justify-center shrink-0">
                  <Bookmark className="w-5 h-5 text-amber-600" />
                </div>
                <div>
                  <p className="font-bold text-foreground">Enregistrer la tournée</p>
                  <p className="text-xs text-muted-foreground">Donnez un nom à cette tournée</p>
                </div>
              </div>

              <input
                autoFocus
                type="text"
                value={saveNameValue}
                onChange={e => setSaveNameValue(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') confirmSave(); if (e.key === 'Escape') setSaveNamePrompt(null); }}
                placeholder={saveNamePrompt.defaultName}
                className="w-full rounded-xl border-2 border-border focus:border-primary focus:ring-4 focus:ring-primary/10 px-4 py-3 text-sm font-medium text-foreground outline-none transition-all"
              />

              <div className="flex gap-2">
                <button
                  onClick={() => setSaveNamePrompt(null)}
                  className="flex-1 py-3 rounded-xl border-2 border-border text-sm font-semibold text-muted-foreground hover:bg-secondary/60 transition-all"
                >
                  Annuler
                </button>
                <button
                  onClick={confirmSave}
                  className="flex-1 py-3 rounded-xl bg-amber-500 text-white text-sm font-bold hover:bg-amber-600 shadow-lg shadow-amber-200 transition-all"
                >
                  Enregistrer
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

    </div>
  );
}

function SettingsIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg {...props} xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}
