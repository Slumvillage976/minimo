import { useState, useRef, useCallback, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Upload,
  ClipboardPaste,
  Sparkles,
  Loader2,
  CheckCircle2,
  AlertCircle,
  XCircle,
  FileText,
  RotateCcw,
  MapPin,
  Flag,
  Navigation,
  Pencil,
  Bookmark,
  BookmarkCheck,
  ArrowRight,
  RefreshCw,
  ShieldCheck,
  TriangleAlert,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type { CorrectedStop } from '@workspace/api-client-react/src/generated/api.schemas';

interface CorrectTourResult {
  stops: CorrectedStop[];
  totalDistance: number;
  unmatched: string[];
  parsedCount: number;
  matchedCount: number;
}

interface SubstitutionItem {
  stopIndex: number;
  original: { name: string; postalCode: string; lat: number; lng: number };
  replacement: { name: string; postalCode: string; lat: number; lng: number };
  alternatives: Array<{ name: string; postalCode: string; improvement_km: number }>;
  detour_km: number;
  improvement_km: number;
  raison: string;
}

interface SubstitutionResult {
  substitutions: SubstitutionItem[];
  stops: CorrectedStop[];
  totalDistance: number;
  origDistance: number;
  improvement: number;
  message?: string;
}

interface TourCorrectorPanelProps {
  onResult: (result: CorrectTourResult) => void;
  result: CorrectTourResult | null;
  onEdit?: (stopNames: string[]) => void;
  onSave?: () => void;
  saveState?: string;
  externalDepartureName?: string;
}

const BASE_URL = import.meta.env.BASE_URL ?? '/';

async function callCorrectTour(rawText: string, departureCity?: string): Promise<CorrectTourResult> {
  const url = `${BASE_URL}api/correct-tour`.replace('//', '/');
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rawText, departureCity: departureCity?.trim() || undefined }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as any).message || `Erreur ${res.status}`);
  }
  return res.json();
}

async function callSubstituteTour(stops: CorrectedStop[]): Promise<SubstitutionResult> {
  const url = `${BASE_URL}api/tours/substitute`.replace('//', '/');
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ stops }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as any).message || `Erreur ${res.status}`);
  }
  return res.json();
}

const PLACEHOLDER = `Exemples de formats acceptés :

Bordeaux
Libourne
Saint-Émilion
Pomerol
Fronsac
Blaye`;

export function TourCorrectorPanel({ onResult, result, onEdit, onSave, saveState, externalDepartureName }: TourCorrectorPanelProps) {
  const [text, setText] = useState('');
  const [departureCity, setDepartureCity] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Sync internal departureCity with external depot when prop changes
  useEffect(() => {
    if (externalDepartureName !== undefined) {
      setDepartureCity(externalDepartureName);
    }
  }, [externalDepartureName]);

  // Substitution engine state
  const [subLoading, setSubLoading] = useState(false);
  const [subError, setSubError] = useState<string | null>(null);
  const [subResult, setSubResult] = useState<SubstitutionResult | null>(null);
  const [rejectedSubs, setRejectedSubs] = useState<Set<number>>(new Set());
  const [subApplied, setSubApplied] = useState(false);

  const handleFileUpload = useCallback((file: File) => {
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = (e) => {
      const content = e.target?.result as string;
      setText(content);
    };
    reader.readAsText(file, 'utf-8');
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (file) handleFileUpload(file);
  }, [handleFileUpload]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) handleFileUpload(file);
  };

  const handleSubmit = async () => {
    if (!text.trim()) return;
    setIsLoading(true);
    setError(null);
    setSubResult(null);
    setRejectedSubs(new Set());
    setSubApplied(false);
    try {
      const data = await callCorrectTour(text, departureCity);
      onResult(data);
    } catch (err: any) {
      setError(err.message || 'Une erreur est survenue.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleReset = () => {
    setText('');
    setDepartureCity('');
    setFileName(null);
    setError(null);
    setSubResult(null);
    setRejectedSubs(new Set());
    setSubApplied(false);
    setSubError(null);
    onResult({ stops: [], totalDistance: 0, unmatched: [], parsedCount: 0, matchedCount: 0 });
  };

  const handleAnalyzeSubs = async () => {
    if (!result?.stops?.length) return;
    setSubLoading(true);
    setSubError(null);
    setSubResult(null);
    setRejectedSubs(new Set());
    setSubApplied(false);
    try {
      const data = await callSubstituteTour(result.stops);
      setSubResult(data);
    } catch (err: any) {
      setSubError(err.message || 'Erreur lors de l\'analyse de substitution.');
    } finally {
      setSubLoading(false);
    }
  };

  const toggleReject = (idx: number) => {
    setRejectedSubs(prev => {
      const next = new Set(prev);
      next.has(idx) ? next.delete(idx) : next.add(idx);
      return next;
    });
  };

  const handleApplySubs = () => {
    if (!subResult || !result) return;
    const acceptedSubs = subResult.substitutions.filter((_, i) => !rejectedSubs.has(i));
    if (acceptedSubs.length === 0) return;

    // If all substitutions accepted, use the backend-computed corrected stops + distance directly
    if (rejectedSubs.size === 0) {
      onResult({
        ...result,
        stops: subResult.stops as CorrectedStop[],
        totalDistance: subResult.totalDistance,
      });
      setSubApplied(true);
      setSubResult(null);
      return;
    }

    // Partial acceptance: apply accepted substitutions client-side
    const newStops = result.stops.map((s) => {
      const sub = acceptedSubs.find((sub) => sub.stopIndex === s.order - 1);
      if (sub) {
        return {
          ...s,
          name: sub.replacement.name,
          postalCode: sub.replacement.postalCode,
          lat: sub.replacement.lat,
          lng: sub.replacement.lng,
          status: 'fuzzy' as const,
          originalInput: s.name,
        };
      }
      return s;
    });

    // Approximate new distance: subtract each accepted improvement
    const totalImprovement = acceptedSubs.reduce((sum, s) => sum + s.improvement_km, 0);
    const newDist = Math.max(0, Math.round((result.totalDistance - totalImprovement) * 10) / 10);

    onResult({
      ...result,
      stops: newStops,
      totalDistance: newDist,
    });
    setSubApplied(true);
    setSubResult(null);
  };

  const statusIcon = (status: string) => {
    if (status === 'matched') return <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />;
    if (status === 'fuzzy') return <AlertCircle className="w-3.5 h-3.5 text-amber-500 shrink-0" />;
    return <XCircle className="w-3.5 h-3.5 text-red-400 shrink-0" />;
  };

  const statusBadge = (status: string) => cn(
    "text-xs px-2 py-0.5 rounded-md font-medium shrink-0",
    status === 'matched' ? "bg-emerald-50 text-emerald-700 border border-emerald-200" :
    status === 'fuzzy' ? "bg-amber-50 text-amber-700 border border-amber-200" :
    "bg-red-50 text-red-600 border border-red-200"
  );

  const statusLabel = (status: string) =>
    status === 'matched' ? 'Exact' :
    status === 'fuzzy' ? 'Approx.' : 'Inconnu';

  return (
    <div className="flex flex-col gap-6">

      {/* Intro */}
      <div className="bg-gradient-to-br from-violet-50 to-indigo-50 rounded-2xl p-4 border border-violet-100">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-violet-500 to-indigo-500 flex items-center justify-center shadow-md shrink-0">
            <Sparkles className="w-4 h-4 text-white" />
          </div>
          <div>
            <p className="font-bold text-violet-900 text-sm">Correction IA de tournée</p>
            <p className="text-xs text-violet-600 mt-1 leading-relaxed">
              Collez une liste de communes ou importez un fichier texte. L'IA identifie les communes, corrige les fautes et optimise l'ordre.
            </p>
          </div>
        </div>
      </div>

      {/* Input zone */}
      {!result?.stops.length && (
        <>
          {/* Ville de départ — affiché seulement si aucun dépôt externe n'est défini */}
          {externalDepartureName === undefined && (
            <div className="flex flex-col gap-2">
              <label className="text-sm font-bold text-foreground flex items-center gap-2">
                <Navigation className="w-4 h-4 text-violet-500" />
                Ville de départ
                <span className="text-xs font-normal text-muted-foreground ml-1">(optionnel)</span>
              </label>
              <div className="relative">
                <input
                  type="text"
                  value={departureCity}
                  onChange={e => setDepartureCity(e.target.value)}
                  placeholder="Ex : Bordeaux, Lyon, Paris..."
                  className="w-full rounded-xl border-2 border-transparent bg-secondary/50 focus:border-violet-400 focus:bg-white focus:ring-4 focus:ring-violet-100 pl-4 pr-10 py-3 text-sm text-foreground placeholder:text-muted-foreground/50 outline-none transition-all"
                />
                {departureCity && (
                  <button
                    onClick={() => setDepartureCity('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                  >
                    <XCircle className="w-4 h-4" />
                  </button>
                )}
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Si renseignée, cette commune sera toujours placée en première position dans l'itinéraire optimisé.
              </p>
            </div>
          )}

          {/* File drop zone */}
          <div
            onDragOver={e => e.preventDefault()}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            className="border-2 border-dashed border-border hover:border-violet-400 hover:bg-violet-50/40 rounded-xl p-4 flex items-center gap-3 cursor-pointer transition-all group"
          >
            <div className="w-9 h-9 rounded-lg bg-secondary group-hover:bg-violet-100 flex items-center justify-center transition-colors shrink-0">
              {fileName
                ? <FileText className="w-4 h-4 text-violet-600" />
                : <Upload className="w-4 h-4 text-muted-foreground group-hover:text-violet-600 transition-colors" />
              }
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-foreground">
                {fileName ? fileName : 'Importer un fichier'}
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">
                {fileName ? 'Cliquer pour changer' : '.txt, .csv, .text — glisser-déposer accepté'}
              </p>
            </div>
            {fileName && (
              <button
                onClick={e => { e.stopPropagation(); setFileName(null); setText(''); }}
                className="text-muted-foreground hover:text-foreground transition-colors"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            )}
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept=".txt,.csv,.text,text/plain,text/csv"
            onChange={handleFileChange}
            className="hidden"
          />

          {/* Divider */}
          <div className="flex items-center gap-3">
            <div className="flex-1 h-px bg-border" />
            <span className="text-xs text-muted-foreground font-medium flex items-center gap-1.5">
              <ClipboardPaste className="w-3 h-3" /> ou coller directement
            </span>
            <div className="flex-1 h-px bg-border" />
          </div>

          {/* Text area */}
          <textarea
            value={text}
            onChange={e => setText(e.target.value)}
            placeholder={PLACEHOLDER}
            rows={9}
            className="w-full resize-none rounded-xl border-2 border-transparent bg-secondary/50 focus:border-violet-400 focus:bg-white focus:ring-4 focus:ring-violet-100 p-4 text-sm text-foreground font-mono placeholder:text-muted-foreground/50 outline-none transition-all"
          />

          <p className="text-xs text-muted-foreground -mt-3 text-right">
            {text.trim().split('\n').filter(Boolean).length} lignes saisies
          </p>

          {/* Error */}
          {error && (
            <div className="flex items-start gap-2 p-3 rounded-xl bg-destructive/8 border border-destructive/20 text-destructive text-sm">
              <XCircle className="w-4 h-4 mt-0.5 shrink-0" />
              {error}
            </div>
          )}

          {/* Submit */}
          <button
            onClick={handleSubmit}
            disabled={!text.trim() || isLoading}
            className="w-full flex items-center justify-center gap-2 py-4 rounded-xl font-bold text-white bg-gradient-to-r from-violet-600 to-indigo-600 shadow-lg shadow-violet-200 hover:shadow-xl hover:shadow-violet-300 hover:-translate-y-0.5 active:translate-y-0 disabled:opacity-50 disabled:cursor-not-allowed disabled:transform-none transition-all duration-300"
          >
            {isLoading ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" />
                Analyse IA en cours...
              </>
            ) : (
              <>
                <Sparkles className="w-5 h-5" />
                Analyser et corriger la tournée
              </>
            )}
          </button>
        </>
      )}

      {/* Results */}
      <AnimatePresence>
        {result && result.stops.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.35 }}
            className="flex flex-col gap-5"
          >
            {/* Stats */}
            <div className="grid grid-cols-3 gap-2">
              <div className="bg-white border border-border rounded-xl p-3 text-center">
                <div className="text-xl font-bold text-foreground">{result.parsedCount}</div>
                <div className="text-xs text-muted-foreground mt-0.5">Détectées</div>
              </div>
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-center">
                <div className="text-xl font-bold text-emerald-700">{result.matchedCount}</div>
                <div className="text-xs text-emerald-600 mt-0.5">Trouvées</div>
              </div>
              <div className={cn(
                "rounded-xl p-3 text-center border",
                result.unmatched.length > 0
                  ? "bg-amber-50 border-amber-200"
                  : "bg-gray-50 border-gray-200"
              )}>
                <div className={cn("text-xl font-bold", result.unmatched.length > 0 ? "text-amber-700" : "text-gray-400")}>
                  {result.unmatched.length}
                </div>
                <div className={cn("text-xs mt-0.5", result.unmatched.length > 0 ? "text-amber-600" : "text-gray-400")}>
                  Non trouvées
                </div>
              </div>
            </div>

            {/* Distance */}
            <div className="bg-primary/5 border border-primary/10 rounded-xl px-4 py-3 flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-primary">
                <Flag className="w-4 h-4" />
                Distance optimisée
              </div>
              <span className="font-bold text-primary text-lg">{result.totalDistance} km</span>
            </div>

            {/* Unmatched */}
            {result.unmatched.length > 0 && (
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-3">
                <p className="text-xs font-bold text-amber-700 mb-2 flex items-center gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5" />
                  Communes non trouvées ({result.unmatched.length})
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {result.unmatched.map((n, i) => (
                    <span key={i} className="text-xs px-2 py-0.5 bg-amber-100 text-amber-700 rounded-md border border-amber-200">
                      {n}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Stop list */}
            <div className="flex flex-col gap-1">
              <h4 className="text-sm font-bold text-foreground mb-2 flex items-center gap-2">
                <MapPin className="w-4 h-4 text-violet-500" />
                Itinéraire corrigé
              </h4>
              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {result.stops.map((stop, i) => (
                  <div key={i} className="flex items-center gap-3 bg-white border border-border/60 rounded-xl px-3 py-2.5 shadow-sm">
                    <div className={cn(
                      "w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold border-2 shrink-0",
                      i === 0 ? "bg-primary text-white border-white" :
                      i === result.stops.length - 1 ? "bg-sky-500 text-white border-white" :
                      "bg-white text-gray-600 border-gray-200"
                    )}>
                      {i === 0 ? '⚑' : i === result.stops.length - 1 ? '★' : stop.order}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-semibold text-foreground truncate">{stop.name}</div>
                      {stop.status === 'fuzzy' && stop.originalInput !== stop.name && (
                        <div className="text-xs text-muted-foreground truncate">← {stop.originalInput}</div>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {statusIcon(stop.status)}
                      <span className={statusBadge(stop.status)}>{statusLabel(stop.status)}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* ── Village Substitution Engine ── */}
            {result.stops.length >= 3 && (
              <div className="flex flex-col gap-3">

                {/* Trigger button */}
                {!subResult && !subLoading && !subApplied && (
                  <button
                    onClick={handleAnalyzeSubs}
                    className="w-full flex items-center justify-center gap-2 py-3 rounded-xl border-2 border-dashed border-orange-300 text-sm font-semibold text-orange-600 hover:bg-orange-50 hover:border-orange-500 transition-all"
                  >
                    <RefreshCw className="w-4 h-4" />
                    Analyser les substitutions de villages
                  </button>
                )}

                {/* Applied confirmation */}
                {subApplied && !subResult && (
                  <div className="flex items-center gap-2 px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 text-sm font-semibold text-emerald-700">
                    <ShieldCheck className="w-4 h-4 shrink-0" />
                    Substitutions appliquées — itinéraire mis à jour.
                    <button
                      onClick={() => { setSubApplied(false); }}
                      className="ml-auto text-xs underline text-emerald-600 hover:text-emerald-800"
                    >
                      Réanalyser
                    </button>
                  </div>
                )}

                {/* Loading */}
                {subLoading && (
                  <div className="flex items-center gap-3 px-4 py-3 rounded-xl bg-orange-50 border border-orange-200">
                    <Loader2 className="w-4 h-4 animate-spin text-orange-500 shrink-0" />
                    <span className="text-sm text-orange-700 font-medium">Analyse géographique IA en cours…</span>
                  </div>
                )}

                {/* Sub error */}
                {subError && (
                  <div className="flex items-start gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-600">
                    <XCircle className="w-4 h-4 mt-0.5 shrink-0" />
                    {subError}
                  </div>
                )}

                {/* No substitutions — all good */}
                {subResult && subResult.substitutions.length === 0 && (
                  <motion.div
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="flex items-start gap-3 px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200"
                  >
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 mt-0.5 shrink-0" />
                    <div>
                      <p className="text-sm font-semibold text-emerald-800">Tournée cohérente</p>
                      <p className="text-xs text-emerald-600 mt-0.5">{subResult.message ?? 'Aucun village isolé détecté.'}</p>
                    </div>
                  </motion.div>
                )}

                {/* Substitution list */}
                {subResult && subResult.substitutions.length > 0 && (
                  <motion.div
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="flex flex-col gap-3"
                  >
                    {/* Header */}
                    <div className="flex items-center justify-between">
                      <h4 className="text-sm font-bold text-foreground flex items-center gap-2">
                        <TriangleAlert className="w-4 h-4 text-orange-500" />
                        {subResult.substitutions.length} substitution{subResult.substitutions.length > 1 ? 's' : ''} proposée{subResult.substitutions.length > 1 ? 's' : ''}
                      </h4>
                      <span className="text-xs text-muted-foreground">
                        Gain total : <span className="font-bold text-emerald-600">−{subResult.improvement} km</span>
                      </span>
                    </div>

                    {/* Each substitution */}
                    <div className="flex flex-col gap-2">
                      {subResult.substitutions.map((sub, idx) => {
                        const rejected = rejectedSubs.has(idx);
                        return (
                          <div
                            key={idx}
                            className={cn(
                              "rounded-xl border-2 p-3 transition-all",
                              rejected
                                ? "border-gray-200 bg-gray-50 opacity-60"
                                : "border-orange-200 bg-orange-50"
                            )}
                          >
                            {/* Stop name swap */}
                            <div className="flex items-center gap-2 mb-2 flex-wrap">
                              <span className={cn("text-sm font-semibold", rejected ? "line-through text-gray-400" : "line-through text-red-500")}>
                                {sub.original.name}
                              </span>
                              <ArrowRight className={cn("w-3.5 h-3.5 shrink-0", rejected ? "text-gray-400" : "text-orange-400")} />
                              <span className={cn("text-sm font-bold", rejected ? "text-gray-400" : "text-emerald-700")}>
                                {sub.replacement.name}
                              </span>
                              <span className={cn(
                                "text-xs px-1.5 py-0.5 rounded-md font-semibold ml-auto",
                                rejected ? "bg-gray-100 text-gray-400" : "bg-emerald-100 text-emerald-700"
                              )}>
                                −{sub.improvement_km} km
                              </span>
                            </div>

                            {/* Justification */}
                            {sub.raison && (
                              <p className={cn("text-xs mb-2 leading-relaxed", rejected ? "text-gray-400" : "text-orange-700")}>
                                {sub.raison}
                              </p>
                            )}

                            {/* Détour info */}
                            <div className="flex items-center justify-between">
                              <span className="text-xs text-muted-foreground">
                                Détour actuel : <span className="font-semibold text-red-500">+{sub.detour_km} km</span>
                              </span>
                              <button
                                onClick={() => toggleReject(idx)}
                                className={cn(
                                  "text-xs px-2.5 py-1 rounded-lg font-medium border transition-all",
                                  rejected
                                    ? "border-gray-300 text-gray-500 hover:border-orange-300 hover:text-orange-600"
                                    : "border-red-200 text-red-500 hover:bg-red-50 hover:border-red-400"
                                )}
                              >
                                {rejected ? '↩ Réactiver' : '✕ Refuser'}
                              </button>
                            </div>

                            {/* Alternatives (if any) */}
                            {!rejected && sub.alternatives.length > 0 && (
                              <div className="mt-2 pt-2 border-t border-orange-200">
                                <p className="text-xs text-muted-foreground mb-1">Autres candidats :</p>
                                <div className="flex flex-wrap gap-1">
                                  {sub.alternatives.map((alt, ai) => (
                                    <span key={ai} className="text-xs px-2 py-0.5 bg-white border border-orange-200 text-orange-700 rounded-md">
                                      {alt.name} <span className="text-emerald-600 font-medium">−{alt.improvement_km} km</span>
                                    </span>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {/* Apply button */}
                    {subResult.substitutions.length > rejectedSubs.size && (
                      <button
                        onClick={handleApplySubs}
                        className="w-full flex items-center justify-center gap-2 py-3 rounded-xl font-bold text-white text-sm bg-gradient-to-r from-orange-500 to-amber-500 shadow-md hover:shadow-lg hover:-translate-y-0.5 active:translate-y-0 transition-all"
                      >
                        <ShieldCheck className="w-4 h-4" />
                        Appliquer {subResult.substitutions.length - rejectedSubs.size} substitution{subResult.substitutions.length - rejectedSubs.size > 1 ? 's' : ''}
                      </button>
                    )}

                    {/* Re-analyze link */}
                    <button
                      onClick={() => setSubResult(null)}
                      className="text-xs text-center text-muted-foreground hover:text-violet-600 transition-colors"
                    >
                      Fermer l'analyse
                    </button>
                  </motion.div>
                )}
              </div>
            )}

            {/* Actions: Modifier + Enregistrer */}
            <div className="flex gap-2">
              {onEdit && (
                <button
                  onClick={() => onEdit(result.stops.map(s => s.name))}
                  className="flex-1 flex items-center justify-center gap-2 py-3 rounded-xl border-2 border-dashed border-primary/30 text-sm font-semibold text-primary hover:bg-primary/5 hover:border-primary/60 transition-all"
                >
                  <Pencil className="w-4 h-4" />
                  Modifier
                </button>
              )}
              {onSave && (
                <button
                  disabled={saveState === 'saving' || saveState === 'saved'}
                  onClick={onSave}
                  className={cn(
                    "flex-1 flex items-center justify-center gap-2 py-3 rounded-xl border-2 text-sm font-semibold transition-all",
                    saveState === 'saved'
                      ? "border-emerald-300 text-emerald-600 bg-emerald-50"
                      : "border-dashed border-amber-300 text-amber-600 hover:bg-amber-50 hover:border-amber-500 disabled:opacity-50"
                  )}
                >
                  {saveState === 'saving' ? <Loader2 className="w-4 h-4 animate-spin" /> :
                   saveState === 'saved' ? <BookmarkCheck className="w-4 h-4" /> :
                   <Bookmark className="w-4 h-4" />}
                  {saveState === 'saved' ? 'Enregistrée' : 'Enregistrer'}
                </button>
              )}
            </div>

            {/* Reset */}
            <button
              onClick={handleReset}
              className="w-full flex items-center justify-center gap-2 py-3 rounded-xl text-sm font-semibold text-muted-foreground border-2 border-dashed border-border hover:border-violet-300 hover:text-violet-600 hover:bg-violet-50 transition-all"
            >
              <RotateCcw className="w-4 h-4" />
              Nouvelle analyse
            </button>
          </motion.div>
        )}
      </AnimatePresence>

    </div>
  );
}
