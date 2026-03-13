import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  Map as MapIcon, 
  MapPin, 
  Route, 
  Loader2, 
  ChevronDown, 
  Navigation,
  Globe2,
  Flag,
  ArrowRight
} from 'lucide-react';
import { 
  useGetRegions, 
  useGetDepartements, 
  useGetCommunes, 
  useGenerateRoute 
} from '@workspace/api-client-react';
import { MapPanel } from '@/components/MapPanel';
import { cn } from '@/lib/utils';
import type { GenerateRouteRequestMode } from '@workspace/api-client-react/src/generated/api.schemas';

export default function RouteGenerator() {
  // Form State
  const [selectedRegion, setSelectedRegion] = useState<string>('');
  const [selectedDept, setSelectedDept] = useState<string>('');
  const [selectedCommune, setSelectedCommune] = useState<string>('');
  const [villageCount, setVillageCount] = useState<number>(10);
  const [mode, setMode] = useState<GenerateRouteRequestMode>('logical');

  // Queries
  const { data: regionsData, isLoading: isLoadingRegions } = useGetRegions();
  
  const { data: deptsData, isLoading: isLoadingDepts } = useGetDepartements(
    { region: selectedRegion },
    { query: { enabled: !!selectedRegion } }
  );

  const { data: communesData, isLoading: isLoadingCommunes } = useGetCommunes(
    { departement: selectedDept },
    { query: { enabled: !!selectedDept } }
  );

  // Mutation
  const { mutate: generateRoute, data: routeData, isPending: isGenerating, error } = useGenerateRoute();

  const handleGenerate = () => {
    if (!selectedCommune || !selectedDept) return;
    generateRoute({
      data: {
        startCommune: selectedCommune,
        departement: selectedDept,
        villageCount,
        mode
      }
    });
  };

  const handleRegionChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    setSelectedRegion(e.target.value);
    setSelectedDept('');
    setSelectedCommune('');
  };

  const handleDeptChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    setSelectedDept(e.target.value);
    setSelectedCommune('');
  };

  return (
    <div className="flex flex-col lg:flex-row h-screen w-full overflow-hidden bg-background">
      
      {/* Sidebar Panel */}
      <aside className="w-full lg:w-[420px] xl:w-[480px] shrink-0 border-r border-border/60 bg-white/90 backdrop-blur-2xl shadow-[8px_0_30px_-15px_rgba(0,0,0,0.1)] z-20 flex flex-col h-[50vh] lg:h-screen overflow-y-auto">
        
        {/* Header */}
        <div className="p-6 lg:p-8 border-b border-border/50 bg-white/50 sticky top-0 z-10 backdrop-blur-md">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-primary to-primary/80 flex items-center justify-center shadow-lg shadow-primary/20">
              <Route className="w-5 h-5 text-white" />
            </div>
            <h1 className="text-2xl font-bold font-display text-foreground">Minimo</h1>
          </div>
          <p className="text-sm text-muted-foreground font-medium">
            Planification logistique territoriale intelligente.
          </p>
        </div>

        <div className="p-6 lg:p-8 flex flex-col gap-8">
          {/* Section 1: Configuration Form */}
          <div className="flex flex-col gap-5">
            <h2 className="text-lg font-display font-semibold text-foreground flex items-center gap-2">
              <Globe2 className="w-5 h-5 text-primary" />
              Zone de recherche
            </h2>

            {/* Region Select */}
            <div className="space-y-2">
              <label className="text-sm font-semibold text-foreground/80 ml-1">Région</label>
              <div className="relative">
                <select
                  value={selectedRegion}
                  onChange={handleRegionChange}
                  disabled={isLoadingRegions}
                  className="w-full appearance-none bg-secondary/50 border-2 border-transparent hover:border-border focus:border-primary focus:bg-white focus:ring-4 focus:ring-primary/10 rounded-xl px-4 py-3.5 text-foreground font-medium transition-all outline-none disabled:opacity-50 cursor-pointer"
                >
                  <option value="">Sélectionnez une région...</option>
                  {regionsData?.regions.map(r => (
                    <option key={r.code} value={r.code}>{r.nom}</option>
                  ))}
                </select>
                <ChevronDown className="absolute right-4 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground pointer-events-none" />
              </div>
            </div>

            {/* Department Select */}
            <div className="space-y-2">
              <label className="text-sm font-semibold text-foreground/80 ml-1">Département</label>
              <div className="relative">
                <select
                  value={selectedDept}
                  onChange={handleDeptChange}
                  disabled={!selectedRegion || isLoadingDepts}
                  className="w-full appearance-none bg-secondary/50 border-2 border-transparent hover:border-border focus:border-primary focus:bg-white focus:ring-4 focus:ring-primary/10 rounded-xl px-4 py-3.5 text-foreground font-medium transition-all outline-none disabled:opacity-50 cursor-pointer"
                >
                  <option value="">Sélectionnez un département...</option>
                  {deptsData?.departements.map(d => (
                    <option key={d.code} value={d.code}>{d.code} - {d.nom}</option>
                  ))}
                </select>
                {isLoadingDepts ? (
                  <Loader2 className="absolute right-4 top-1/2 -translate-y-1/2 w-5 h-5 text-primary animate-spin" />
                ) : (
                  <ChevronDown className="absolute right-4 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground pointer-events-none" />
                )}
              </div>
            </div>

            {/* Commune Select */}
            <div className="space-y-2">
              <label className="text-sm font-semibold text-foreground/80 ml-1">Point de départ</label>
              <div className="relative">
                <select
                  value={selectedCommune}
                  onChange={(e) => setSelectedCommune(e.target.value)}
                  disabled={!selectedDept || isLoadingCommunes}
                  className="w-full appearance-none bg-secondary/50 border-2 border-transparent hover:border-border focus:border-primary focus:bg-white focus:ring-4 focus:ring-primary/10 rounded-xl px-4 py-3.5 text-foreground font-medium transition-all outline-none disabled:opacity-50 cursor-pointer"
                >
                  <option value="">Sélectionnez une commune...</option>
                  {communesData?.communes.map((c, i) => (
                    <option key={`${c.codePostal}-${i}`} value={c.nom}>{c.nom} ({c.codePostal})</option>
                  ))}
                </select>
                {isLoadingCommunes ? (
                  <Loader2 className="absolute right-4 top-1/2 -translate-y-1/2 w-5 h-5 text-primary animate-spin" />
                ) : (
                  <ChevronDown className="absolute right-4 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground pointer-events-none" />
                )}
              </div>
            </div>
          </div>

          <hr className="border-border/50" />

          {/* Section 2: Parameters */}
          <div className="flex flex-col gap-6">
            <h2 className="text-lg font-display font-semibold text-foreground flex items-center gap-2">
              <SettingsIcon className="w-5 h-5 text-primary" />
              Paramètres du parcours
            </h2>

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
              />
            </div>

            {/* Mode Toggle */}
            <div className="space-y-2">
              <label className="text-sm font-semibold text-foreground/80 ml-1">Algorithme de tracé</label>
              <div className="flex bg-secondary/50 p-1.5 rounded-xl border border-border/50">
                <button
                  onClick={() => setMode('logical')}
                  className={cn(
                    "flex-1 py-2.5 px-4 rounded-lg text-sm font-semibold transition-all duration-200",
                    mode === 'logical' 
                      ? "bg-white text-primary shadow-sm ring-1 ring-black/5" 
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  Logique (Proximité)
                </button>
                <button
                  onClick={() => setMode('random')}
                  className={cn(
                    "flex-1 py-2.5 px-4 rounded-lg text-sm font-semibold transition-all duration-200",
                    mode === 'random' 
                      ? "bg-white text-primary shadow-sm ring-1 ring-black/5" 
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  Aléatoire
                </button>
              </div>
            </div>

            {/* Error Message */}
            {error && (
              <div className="p-4 rounded-xl bg-destructive/10 border border-destructive/20 text-destructive text-sm font-medium flex items-start gap-3">
                <div className="mt-0.5 font-bold">!</div>
                <div>
                  Erreur lors de la génération. {(error as any)?.message || 'Veuillez réessayer.'}
                </div>
              </div>
            )}

            {/* Submit Button */}
            <button
              onClick={handleGenerate}
              disabled={!selectedCommune || isGenerating}
              className="w-full mt-2 group relative overflow-hidden px-6 py-4 rounded-xl font-bold text-white shadow-lg shadow-primary/25 bg-gradient-to-r from-primary to-primary/80 hover:shadow-xl hover:shadow-primary/30 hover:-translate-y-0.5 active:translate-y-0 active:shadow-md disabled:opacity-50 disabled:cursor-not-allowed disabled:transform-none transition-all duration-300"
            >
              <div className="relative z-10 flex items-center justify-center gap-2">
                {isGenerating ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    Génération en cours...
                  </>
                ) : (
                  <>
                    <MapIcon className="w-5 h-5 group-hover:rotate-12 transition-transform" />
                    Générer la tournée
                  </>
                )}
              </div>
            </button>
          </div>

          {/* Section 3: Results (Animated) */}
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
                      <div className="text-2xl font-bold text-foreground">
                        {routeData.villages.length}
                      </div>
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
                        transition={{ delay: i * 0.05 + 0.2 }}
                        key={`${v.postalCode}-${i}`} 
                        className="relative z-10 flex items-center gap-4 group"
                      >
                        <div className={cn(
                          "w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shadow-md border-2 transition-transform group-hover:scale-110",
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
                          {i < routeData.villages.length - 1 && (
                            <div className="absolute right-8 -bottom-3 text-muted-foreground/40 hidden lg:block">
                              <ArrowRight className="w-4 h-4 rotate-90" />
                            </div>
                          )}
                        </div>
                      </motion.div>
                    ))}
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </aside>

      {/* Main Map Area */}
      <main className="flex-1 relative bg-slate-100 z-10 shadow-[-10px_0_30px_rgba(0,0,0,0.05)]">
        {routeData ? (
          <MapPanel villages={routeData.villages} />
        ) : (
          <div className="h-full w-full flex flex-col items-center justify-center p-8 bg-[url('https://www.transparenttextures.com/patterns/cubes.png')] bg-repeat text-center relative">
            <div className="absolute inset-0 bg-gradient-to-br from-slate-50/90 to-slate-100/95 backdrop-blur-[2px]"></div>
            
            <motion.div 
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ duration: 0.5 }}
              className="relative z-10 max-w-md"
            >
              <div className="w-24 h-24 mx-auto mb-6 rounded-3xl bg-white shadow-xl shadow-black/5 flex items-center justify-center border border-border/50">
                <Navigation className="w-10 h-10 text-primary/60" />
              </div>
              <h2 className="text-3xl font-display font-bold text-foreground mb-3">
                Votre carte apparaîtra ici
              </h2>
              <p className="text-muted-foreground leading-relaxed">
                Sélectionnez une région, un département et un point de départ pour générer un parcours optimisé.
              </p>
            </motion.div>
          </div>
        )}
      </main>

    </div>
  );
}

function SettingsIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg
      {...props}
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}
