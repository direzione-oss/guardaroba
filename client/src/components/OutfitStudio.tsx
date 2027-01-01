import React, { useEffect, useState } from 'react';
import {
  Sparkles,
  Palette,
  Flame,
  Thermometer,
  Lock,
  Heart,
  Bookmark,
  SkipForward,
  EyeOff,
  Trash2,
  AlertCircle,
  RefreshCw,
  MapPin,
  X,
  Share2,
  MessageCircle,
  Link2Off,
  Plus,
  ChevronLeft,
  ChevronRight,
  Box,
} from 'lucide-react';
import { api } from '../api/client';
import { Avatar3DModal, type Avatar3DItem } from './Avatar3DModal';
import { ImageLightbox } from './ImageLightbox';
import { MatchGarmentModal } from './MatchGarmentModal';
import {
  CATEGORY_LABELS,
  type GapAnalysisItem,
  type Garment,
  type GeneratedOutfit,
  type OccasionType,
  type OutfitMode,
  type SavedOutfit,
} from '../types';

interface OutfitStudioProps {
  garments: Garment[];
  lockedIds: string[];
  onToggleLock: (g: Garment) => void;
  onClearLocks: () => void;
  savedOutfits: SavedOutfit[];
  onSavedOutfitsChange: () => void;
}

export const OutfitStudio: React.FC<OutfitStudioProps> = ({
  garments,
  lockedIds,
  onToggleLock,
  onClearLocks,
  savedOutfits,
  onSavedOutfitsChange,
}) => {
  const [subTab, setSubTab] = useState<'genera' | 'salvati' | 'gap'>('genera');
  const [mode, setMode] = useState<OutfitMode>('intonato');
  const [occasion, setOccasion] = useState<OccasionType>('tutti');
  const [temperature, setTemperature] = useState<string>('');
  const [antiRepeatDays, setAntiRepeatDays] = useState<number>(10);
  const [loading, setLoading] = useState(false);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [generated, setGenerated] = useState<GeneratedOutfit[]>([]);
  const [gaps, setGaps] = useState<GapAnalysisItem[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  const [showLockPicker, setShowLockPicker] = useState(false);
  const [matchingState, setMatchingState] = useState<{
    outfitId: string;
    initialCategory?: string;
    replaceGarmentId?: string | null;
  } | null>(null);
  const [lightbox, setLightbox] = useState<{
    src: string;
    title: string;
    subtitle?: string;
  } | null>(null);
  const [avatar3D, setAvatar3D] = useState<{
    title: string;
    subtitle?: string;
    items: Avatar3DItem[];
  } | null>(null);

  const handleAddOrReplaceGarment = (
    outfitId: string,
    garment: Garment,
    replaceId?: string | null
  ) => {
    setGenerated((prev) =>
      prev.map((o) => {
        if (o.id !== outfitId) return o;
        if (replaceId) {
          return {
            ...o,
            items: o.items.map((i) =>
              i.garment.id === replaceId
                ? { slot: garment.category, garment }
                : i
            ),
          };
        }
        if (o.items.some((i) => i.garment.id === garment.id)) return o;
        return {
          ...o,
          items: [...o.items, { slot: garment.category, garment }],
        };
      })
    );
    showToast(
      replaceId
        ? `Capo sostituito con "${garment.title}"`
        : `"${garment.title}" aggiunto all'outfit!`
    );
  };

  const handleCycleGarment = (
    outfitId: string,
    currentGarment: Garment,
    direction: 1 | -1
  ) => {
    const pool = garments.filter(
      (g) => g.status === 'disponibile' && g.category === currentGarment.category
    );
    if (pool.length <= 1) return;
    const idx = pool.findIndex((g) => g.id === currentGarment.id);
    const nextIdx = (idx + direction + pool.length) % pool.length;
    const nextGarment = pool[nextIdx];
    if (!nextGarment || nextGarment.id === currentGarment.id) return;

    setGenerated((prev) =>
      prev.map((o) => {
        if (o.id !== outfitId) return o;
        return {
          ...o,
          items: o.items.map((i) =>
            i.garment.id === currentGarment.id
              ? { slot: nextGarment.category, garment: nextGarment }
              : i
          ),
        };
      })
    );
  };

  const handleRemoveGarmentFromGenerated = (
    outfitId: string,
    garmentId: string
  ) => {
    setGenerated((prev) =>
      prev.map((o) => {
        if (o.id !== outfitId || o.items.length <= 1) return o;
        return {
          ...o,
          items: o.items.filter((i) => i.garment.id !== garmentId),
        };
      })
    );
  };

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2600);
  };

  const handleGenerate = async () => {
    setLoading(true);
    try {
      const tempNum =
        temperature.trim() !== '' && Number.isFinite(Number(temperature))
          ? Number(temperature)
          : null;
      const res = await api.generateOutfits({
        mode,
        occasion,
        temperatureC: tempNum,
        lockedGarmentIds: lockedIds,
        antiRepeatDays,
        limit: 6,
      });
      setGenerated(res.outfits);
    } catch (err) {
      showToast((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const loadGaps = async () => {
    try {
      const res = await api.gapAnalysis();
      setGaps(res.gaps);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadGaps();
    if (garments.length >= 2) {
      handleGenerate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [garments.length]);

  const fetchLocalWeather = () => {
    if (!navigator.geolocation) {
      showToast('Geolocalizzazione non disponibile: inserisci i °C manualmente.');
      return;
    }
    setWeatherLoading(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const { latitude, longitude } = pos.coords;
          const r = await fetch(
            `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current=temperature_2m`
          );
          const data = await r.json();
          const t = data?.current?.temperature_2m;
          if (typeof t === 'number') {
            setTemperature(String(Math.round(t)));
            showToast(`Temperatura rilevata: ${Math.round(t)}°C`);
          }
        } catch {
          showToast('Impossibile leggere il meteo, inserisci la temperatura manualmente.');
        } finally {
          setWeatherLoading(false);
        }
      },
      () => {
        setWeatherLoading(false);
        showToast('Permesso posizione negato.');
      }
    );
  };

  const handleSaveOutfit = async (outfit: GeneratedOutfit) => {
    try {
      await api.saveOutfit({
        name: outfit.name,
        mode: outfit.mode,
        occasion: outfit.occasion,
        score: outfit.score,
        explanation: outfit.explanation,
        items: outfit.items.map((i) => ({
          garmentId: i.garment.id,
          slot: i.slot,
        })),
      });
      onSavedOutfitsChange();
      showToast('Outfit salvato nei preferiti!');
    } catch (err) {
      showToast((err as Error).message);
    }
  };

  const handleFeedback = async (
    outfit: GeneratedOutfit,
    action: 'like' | 'skip' | 'hide'
  ) => {
    try {
      await api.sendFeedback({
        garmentIds: outfit.items.map((i) => i.garment.id),
        mode: outfit.mode,
        action,
      });
      if (action === 'skip' || action === 'hide') {
        setGenerated((prev) => prev.filter((o) => o.id !== outfit.id));
        showToast(
          action === 'hide'
            ? 'Abbinamento nascosto per le prossime generazioni'
            : 'Saltato: preferenze aggiornate'
        );
      } else {
        showToast('Like registrato! Il motore apprende i tuoi gusti.');
      }
    } catch (err) {
      showToast((err as Error).message);
    }
  };

  const handleDeleteSaved = async (id: string) => {
    if (!window.confirm('Eliminare questo outfit salvato?')) return;
    await api.deleteOutfit(id);
    onSavedOutfitsChange();
  };

  const ensureShareUrl = async (outfitId: string): Promise<string> => {
    const res = await api.shareOutfit(outfitId);
    onSavedOutfitsChange();
    return `${window.location.origin}${res.sharePath}`;
  };

  const handleShareSaved = async (
    outfit: SavedOutfit,
    channel: 'whatsapp' | 'copy'
  ) => {
    try {
      const url = await ensureShareUrl(outfit.id);
      if (channel === 'whatsapp') {
        const text = `Guarda questo outfit che ho creato su Guardaroba: "${outfit.name}"\n${url}`;
        window.open(
          `https://wa.me/?text=${encodeURIComponent(text)}`,
          '_blank',
          'noopener,noreferrer'
        );
      } else {
        if (navigator.share) {
          await navigator.share({ title: outfit.name, url }).catch(async () => {
            await navigator.clipboard.writeText(url);
          });
        } else {
          await navigator.clipboard.writeText(url);
        }
        showToast('Link pubblico copiato negli appunti!');
      }
    } catch (err) {
      showToast((err as Error).message);
    }
  };

  const handleSaveAndShareWhatsApp = async (outfit: GeneratedOutfit) => {
    try {
      const saved = await api.saveOutfit({
        name: outfit.name,
        mode: outfit.mode,
        occasion: outfit.occasion,
        score: outfit.score,
        explanation: outfit.explanation,
        items: outfit.items.map((i) => ({
          garmentId: i.garment.id,
          slot: i.slot,
        })),
      });
      const share = await api.shareOutfit(saved.outfit.id);
      onSavedOutfitsChange();
      const url = `${window.location.origin}${share.sharePath}`;
      const text = `Guarda questo outfit su Guardaroba: "${outfit.name}"\n${url}`;
      window.open(
        `https://wa.me/?text=${encodeURIComponent(text)}`,
        '_blank',
        'noopener,noreferrer'
      );
      showToast('Outfit salvato e pronto su WhatsApp!');
    } catch (err) {
      showToast((err as Error).message);
    }
  };

  const handleRevokeShare = async (outfitId: string) => {
    await api.revokeShareOutfit(outfitId);
    onSavedOutfitsChange();
    showToast('Condivisione pubblica revocata');
  };

  const lockedGarments = garments.filter((g) => lockedIds.includes(g.id));
  const availableGarments = garments.filter((g) => g.status === 'disponibile');

  return (
    <div className="space-y-5">
      {toast && (
        <div className="fixed bottom-20 sm:bottom-6 right-4 z-50 bg-stone-900 text-white text-xs px-4 py-2.5 rounded-xl shadow-lg">
          {toast}
        </div>
      )}

      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex bg-white p-1 rounded-2xl border border-stone-200">
          {(
            [
              ['genera', 'Generatore'],
              ['salvati', `Salvati (${savedOutfits.length})`],
              ['gap', `Gap Analysis (${gaps.length})`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSubTab(id)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-medium transition cursor-pointer ${
                subTab === id
                  ? 'bg-stone-900 text-white'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: GENERATORE */}
      {subTab === 'genera' && (
        <div className="space-y-5">
          {/* Pannello controlli */}
          <div className="bg-white rounded-3xl border border-stone-200 p-4 sm:p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Modalità Intonato vs Moda */}
              <button
                type="button"
                onClick={() => setMode('intonato')}
                className={`p-3.5 rounded-2xl border text-left transition cursor-pointer ${
                  mode === 'intonato'
                    ? 'border-stone-900 bg-stone-900 text-white'
                    : 'border-stone-200 hover:border-stone-300 bg-stone-50/50'
                }`}
              >
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <Palette className="w-4 h-4 text-amber-400" />
                  Intonato / Armonico
                </div>
                <p
                  className={`text-[11px] mt-1 ${
                    mode === 'intonato' ? 'text-stone-300' : 'text-stone-500'
                  }`}
                >
                  Monocromo, colori analoghi, neutri + accento, basso contrasto.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setMode('moda')}
                className={`p-3.5 rounded-2xl border text-left transition cursor-pointer ${
                  mode === 'moda'
                    ? 'border-stone-900 bg-stone-900 text-white'
                    : 'border-stone-200 hover:border-stone-300 bg-stone-50/50'
                }`}
              >
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <Flame className="w-4 h-4 text-amber-400" />
                  Moda / Editoriale
                </div>
                <p
                  className={`text-[11px] mt-1 ${
                    mode === 'moda' ? 'text-stone-300' : 'text-stone-500'
                  }`}
                >
                  Contrasto controllato, layering con capispalla, pezzo statement.
                </p>
              </button>
            </div>

            {/* Occasione, Meteo, Anti-ripetizione */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-stone-600 mb-1">
                  Occasione & Contesto
                </label>
                <select
                  value={occasion}
                  onChange={(e) => setOccasion(e.target.value as OccasionType)}
                  className="w-full px-3 py-2 rounded-xl border border-stone-200 text-sm bg-white"
                >
                  <option value="tutti">Qualsiasi occasione</option>
                  <option value="ufficio">Ufficio / Smart</option>
                  <option value="casual">Casual / Tempo libero</option>
                  <option value="sera">Sera / Elegante</option>
                  <option value="viaggio">Viaggio / Comodo</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-stone-600 mb-1">
                  Temperatura (°C, opzionale)
                </label>
                <div className="flex gap-1.5">
                  <div className="relative flex-1">
                    <Thermometer className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="number"
                      value={temperature}
                      onChange={(e) => setTemperature(e.target.value)}
                      placeholder="Es. 18"
                      className="w-full pl-9 pr-3 py-2 rounded-xl border border-stone-200 text-sm"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={fetchLocalWeather}
                    disabled={weatherLoading}
                    title="Usa meteo locale (Open-Meteo)"
                    className="px-2.5 py-2 rounded-xl border border-stone-200 hover:bg-stone-100 text-stone-700 text-xs flex items-center gap-1 cursor-pointer"
                  >
                    <MapPin className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div>
                <div className="flex justify-between items-center mb-1">
                  <label className="text-xs font-medium text-stone-600">
                    Anti-ripetizione
                  </label>
                  <span className="text-xs font-semibold text-stone-900">
                    {antiRepeatDays === 0 ? 'Off' : `${antiRepeatDays} gg`}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={30}
                  value={antiRepeatDays}
                  onChange={(e) => setAntiRepeatDays(Number(e.target.value))}
                  className="w-full accent-stone-900 mt-1.5"
                />
              </div>
            </div>

            {/* Capi bloccati */}
            <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-stone-100">
              <button
                type="button"
                onClick={() => setShowLockPicker((v) => !v)}
                className="px-3 py-1.5 rounded-xl border border-stone-200 hover:bg-stone-50 text-xs font-medium text-stone-700 flex items-center gap-1.5 cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5 text-amber-600" />
                Blocca capo ({lockedGarments.length})
              </button>

              {lockedGarments.map((g) => (
                <span
                  key={g.id}
                  className="inline-flex items-center gap-1.5 pl-1.5 pr-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-xs text-amber-950"
                >
                  <img
                    src={g.thumbUrl}
                    alt={g.title}
                    className="w-5 h-5 rounded-full object-cover"
                  />
                  {g.title}
                  <button
                    type="button"
                    onClick={() => onToggleLock(g)}
                    className="text-amber-700 hover:text-amber-950 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}

              {lockedGarments.length > 0 && (
                <button
                  type="button"
                  onClick={onClearLocks}
                  className="text-xs text-stone-400 hover:text-stone-700 cursor-pointer"
                >
                  Sblocca tutti
                </button>
              )}

              <button
                type="button"
                onClick={handleGenerate}
                disabled={loading}
                className="ml-auto px-5 py-2.5 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`}
                />
                {loading ? 'Generazione...' : 'Genera abbinamenti'}
              </button>
            </div>

            {showLockPicker && (
              <div className="bg-stone-50 rounded-2xl p-3 border border-stone-200 max-h-52 overflow-y-auto">
                <p className="text-[11px] text-stone-500 mb-2">
                  Seleziona uno o più capi da cui partire (es. scarpe o blazer):
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {availableGarments.map((g) => {
                    const locked = lockedIds.includes(g.id);
                    return (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => onToggleLock(g)}
                        className={`flex items-center gap-2 p-1.5 rounded-xl border text-left text-xs transition cursor-pointer ${
                          locked
                            ? 'bg-amber-100 border-amber-400 text-amber-950'
                            : 'bg-white border-stone-200 hover:border-stone-300'
                        }`}
                      >
                        <img
                          src={g.thumbUrl}
                          alt={g.title}
                          className="w-8 h-10 rounded-lg object-cover shrink-0"
                        />
                        <span className="truncate font-medium">{g.title}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Risultati outfit generati */}
          {generated.length === 0 ? (
            <div className="bg-white rounded-3xl border border-stone-200 p-10 text-center">
              <Sparkles className="w-8 h-8 text-amber-500 mx-auto mb-2" />
              <p className="text-sm font-medium text-stone-800">
                Nessun outfit generabile con i capi attuali
              </p>
              <p className="text-xs text-stone-500 mt-1">
                Assicurati di avere almeno 1 top + 1 pantalone/gonna (oppure 1
                abito) con stato &quot;Disponibile&quot;.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {generated.map((outfit) => (
                <div
                  key={outfit.id}
                  className="bg-white rounded-3xl border border-stone-200 overflow-hidden shadow-xs hover:shadow-md transition flex flex-col"
                >
                  <div className="p-4 border-b border-stone-100 flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-stone-900">
                        {outfit.name}
                      </h3>
                      <p className="text-xs text-stone-500 mt-0.5">
                        {outfit.explanation}
                      </p>
                    </div>
                    <span className="shrink-0 px-2.5 py-1 rounded-full bg-stone-900 text-amber-300 text-xs font-bold">
                      {outfit.score}%
                    </span>
                  </div>

                  {/* Griglia visiva capi dell'outfit */}
                  <div className="p-4 grid grid-cols-3 sm:grid-cols-4 gap-2.5 bg-stone-50/60 flex-1">
                    {outfit.items.map(({ slot, garment }) => (
                      <div
                        key={garment.id}
                        className="group/item bg-white rounded-xl border border-stone-200/80 overflow-hidden"
                      >
                        <div className="aspect-[4/5] bg-stone-100 relative">
                          <img
                            src={garment.thumbUrl}
                            alt={garment.title}
                            onClick={() =>
                              setLightbox({
                                src: garment.imageUrl,
                                title: garment.title,
                                subtitle: `${CATEGORY_LABELS[slot as keyof typeof CATEGORY_LABELS] || slot}${garment.colors[0] ? ` • ${garment.colors[0].name}` : ''}`,
                              })
                            }
                            title="Clicca per ingrandire"
                            className="w-full h-full object-cover cursor-zoom-in hover:scale-[1.03] transition-transform"
                          />
                          {lockedIds.includes(garment.id) && (
                            <span className="absolute top-1 left-1 bg-amber-500 text-white p-1 rounded-full">
                              <Lock className="w-2.5 h-2.5" />
                            </span>
                          )}
                          {outfit.items.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                handleRemoveGarmentFromGenerated(
                                  outfit.id,
                                  garment.id
                                )
                              }
                              title="Rimuovi capo dall'outfit"
                              className="absolute top-1 right-1 w-5 h-5 rounded-full bg-stone-900/75 text-white flex items-center justify-center opacity-0 group-hover/item:opacity-100 transition cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                        <div className="p-1.5 space-y-1">
                          <p className="text-[10px] font-medium text-stone-800 truncate">
                            {garment.title}
                          </p>
                          <p className="text-[9px] text-stone-400 truncate">
                            {CATEGORY_LABELS[slot as keyof typeof CATEGORY_LABELS] || slot}
                          </p>
                          {(() => {
                            const pool = availableGarments.filter(
                              (g) => g.category === garment.category
                            );
                            if (pool.length <= 1) return null;
                            const pos =
                              pool.findIndex((g) => g.id === garment.id) + 1;
                            return (
                              <div className="flex items-center justify-between gap-0.5 pt-1 border-t border-stone-100">
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleCycleGarment(outfit.id, garment, -1)
                                  }
                                  title="Capo precedente"
                                  className="p-0.5 rounded hover:bg-stone-100 text-stone-600 cursor-pointer"
                                >
                                  <ChevronLeft className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setMatchingState({
                                      outfitId: outfit.id,
                                      initialCategory: garment.category,
                                      replaceGarmentId: garment.id,
                                    })
                                  }
                                  title="Sfoglia tutti i capi disponibili in questa categoria"
                                  className="text-[10px] font-medium text-amber-800 hover:underline cursor-pointer"
                                >
                                  Sfoglia {pos}/{pool.length}
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleCycleGarment(outfit.id, garment, 1)
                                  }
                                  title="Capo successivo"
                                  className="p-0.5 rounded hover:bg-stone-100 text-stone-600 cursor-pointer"
                                >
                                  <ChevronRight className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            );
                          })()}
                        </div>
                      </div>
                    ))}

                    {/* Tile rapida per cercare e aggiungere un capo da abbinare (es. camicia) */}
                    <button
                      type="button"
                      onClick={() => setMatchingState({ outfitId: outfit.id })}
                      className="min-h-[120px] rounded-xl border-2 border-dashed border-stone-300 hover:border-amber-500 hover:bg-amber-50/50 bg-white/70 flex flex-col items-center justify-center gap-1.5 p-2 text-stone-500 hover:text-amber-900 transition cursor-pointer"
                    >
                      <span className="w-8 h-8 rounded-full bg-stone-100 flex items-center justify-center">
                        <Plus className="w-4 h-4" />
                      </span>
                      <span className="text-[10px] font-semibold text-center leading-tight">
                        Abbina capo
                      </span>
                    </button>
                  </div>

                  {/* Tag + Azioni feedback */}
                  <div className="px-4 py-3 border-t border-stone-100 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap gap-1">
                      {outfit.tags.map((tag) => (
                        <span
                          key={tag}
                          className="text-[10px] px-2 py-0.5 rounded-full bg-stone-100 text-stone-600 font-medium"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          setAvatar3D({
                            title: outfit.name,
                            subtitle: outfit.explanation,
                            items: outfit.items,
                          })
                        }
                        title="Visualizza outfit su Avatar 3D 360°"
                        className="px-2.5 py-1.5 rounded-xl bg-indigo-50 border border-indigo-200 hover:bg-indigo-600 hover:text-white text-indigo-900 text-xs font-medium flex items-center gap-1 transition cursor-pointer"
                      >
                        <Box className="w-3.5 h-3.5" />
                        3D
                      </button>
                      <button
                        type="button"
                        onClick={() => setMatchingState({ outfitId: outfit.id })}
                        className="px-2.5 py-1.5 rounded-xl bg-amber-50 border border-amber-200 hover:bg-amber-100 text-amber-950 text-xs font-medium flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Abbina
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSaveOutfit(outfit)}
                        className="px-2.5 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-medium flex items-center gap-1 cursor-pointer"
                      >
                        <Bookmark className="w-3.5 h-3.5" />
                        Salva
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSaveAndShareWhatsApp(outfit)}
                        title="Salva e condividi su WhatsApp"
                        className="p-1.5 rounded-xl bg-emerald-50 border border-emerald-200 hover:bg-emerald-600 hover:text-white text-emerald-700 cursor-pointer transition"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleFeedback(outfit, 'like')}
                        title="Mi piace"
                        className="p-1.5 rounded-xl border border-stone-200 hover:bg-rose-50 hover:text-rose-600 text-stone-600 cursor-pointer"
                      >
                        <Heart className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleFeedback(outfit, 'skip')}
                        title="Salta"
                        className="p-1.5 rounded-xl border border-stone-200 hover:bg-stone-100 text-stone-600 cursor-pointer"
                      >
                        <SkipForward className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleFeedback(outfit, 'hide')}
                        title="Nascondi questa combinazione"
                        className="p-1.5 rounded-xl border border-stone-200 hover:bg-stone-100 text-stone-500 cursor-pointer"
                      >
                        <EyeOff className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: OUTFIT SALVATI */}
      {subTab === 'salvati' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {savedOutfits.length === 0 ? (
            <div className="md:col-span-2 bg-white rounded-3xl border border-stone-200 p-10 text-center text-sm text-stone-500">
              Non hai ancora salvato nessun outfit. Generane uno e premi &quot;Salva&quot; per poterlo anche pianificare nel calendario.
            </div>
          ) : (
            savedOutfits.map((outfit) => (
              <div
                key={outfit.id}
                className="bg-white rounded-3xl border border-stone-200 overflow-hidden"
              >
                <div className="p-4 border-b border-stone-100 flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-semibold text-stone-900">
                      {outfit.name}
                    </h3>
                    <p className="text-xs text-stone-500 capitalize">
                      {outfit.mode} • {outfit.occasion} • Score {outfit.score}%
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteSaved(outfit.id)}
                    className="p-2 rounded-xl text-stone-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
                <div className="p-4 grid grid-cols-4 gap-2 bg-stone-50/50">
                  {outfit.items.map(({ garment }) => (
                    <div
                      key={garment.id}
                      className="rounded-xl overflow-hidden border border-stone-200 bg-white"
                    >
                      <img
                        src={garment.thumbUrl}
                        alt={garment.title}
                        onClick={() =>
                          setLightbox({
                            src: garment.imageUrl,
                            title: garment.title,
                            subtitle: garment.colors.map((c) => c.name).join(', '),
                          })
                        }
                        title="Clicca per ingrandire"
                        className="w-full aspect-[4/5] object-cover cursor-zoom-in hover:scale-[1.03] transition-transform"
                      />
                      <p className="text-[10px] p-1 truncate text-stone-700">
                        {garment.title}
                      </p>
                    </div>
                  ))}
                </div>
                <div className="px-4 py-2.5 border-t border-stone-100 bg-white flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setAvatar3D({
                        title: outfit.name,
                        subtitle: `${outfit.mode} • ${outfit.occasion}`,
                        items: outfit.items,
                      })
                    }
                    className="px-2.5 py-1.5 rounded-xl bg-indigo-50 border border-indigo-200 hover:bg-indigo-600 hover:text-white text-indigo-900 text-xs font-medium flex items-center gap-1 transition cursor-pointer"
                  >
                    <Box className="w-3.5 h-3.5" />
                    3D 360°
                  </button>
                  <button
                    type="button"
                    onClick={() => handleShareSaved(outfit, 'whatsapp')}
                    className="px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium flex items-center gap-1 cursor-pointer"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    WhatsApp
                  </button>
                  <button
                    type="button"
                    onClick={() => handleShareSaved(outfit, 'copy')}
                    className="px-2.5 py-1.5 rounded-xl border border-stone-200 hover:bg-stone-100 text-stone-700 text-xs font-medium flex items-center gap-1 cursor-pointer"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    Copia link
                  </button>
                  {outfit.shareToken && (
                    <button
                      type="button"
                      onClick={() => handleRevokeShare(outfit.id)}
                      title="Disattiva link pubblico"
                      className="ml-auto px-2.5 py-1.5 rounded-xl text-xs text-stone-500 hover:text-red-600 hover:bg-red-50 flex items-center gap-1 cursor-pointer"
                    >
                      <Link2Off className="w-3.5 h-3.5" />
                      Revoca link
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB 3: GAP ANALYSIS */}
      {subTab === 'gap' && (
        <div className="space-y-3">
          {gaps.length === 0 ? (
            <div className="bg-emerald-50 border border-emerald-200 rounded-3xl p-6 text-center text-sm text-emerald-900">
              Ottimo lavoro! Il tuo guardaroba è ben bilanciato senza lacune evidenti.
            </div>
          ) : (
            gaps.map((gap, idx) => (
              <div
                key={idx}
                className="bg-white rounded-2xl border border-stone-200 p-4 flex items-start gap-3"
              >
                <span
                  className={`p-2 rounded-xl shrink-0 ${
                    gap.severity === 'alta'
                      ? 'bg-red-50 text-red-600'
                      : gap.severity === 'media'
                        ? 'bg-amber-50 text-amber-600'
                        : 'bg-sky-50 text-sky-600'
                  }`}
                >
                  <AlertCircle className="w-5 h-5" />
                </span>
                <div>
                  <div className="flex items-center gap-2">
                    <h4 className="text-sm font-semibold text-stone-900">
                      {gap.title}
                    </h4>
                    <span className="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full bg-stone-100 text-stone-600 font-semibold">
                      Priorità {gap.severity}
                    </span>
                  </div>
                  <p className="text-xs text-stone-600 mt-1">{gap.suggestion}</p>
                </div>
              </div>
            ))
          )}
        </div>
      )}
      {/* Modale ricerca/sfoglia capo da abbinare o sostituire */}
      {matchingState &&
        generated.find((o) => o.id === matchingState.outfitId) && (
          <MatchGarmentModal
            outfit={generated.find((o) => o.id === matchingState.outfitId)!}
            occasion={occasion}
            initialCategory={matchingState.initialCategory}
            replaceGarmentId={matchingState.replaceGarmentId}
            onClose={() => setMatchingState(null)}
            onAddGarment={(g, replaceId) =>
              handleAddOrReplaceGarment(matchingState.outfitId, g, replaceId)
            }
          />
        )}

      {lightbox && (
        <ImageLightbox
          src={lightbox.src}
          title={lightbox.title}
          subtitle={lightbox.subtitle}
          onClose={() => setLightbox(null)}
        />
      )}

      {avatar3D && (
        <Avatar3DModal
          title={avatar3D.title}
          subtitle={avatar3D.subtitle}
          items={avatar3D.items}
          onClose={() => setAvatar3D(null)}
        />
      )}
    </div>
  );
};
