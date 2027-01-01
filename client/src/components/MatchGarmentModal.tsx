import React, { useEffect, useState } from 'react';
import { X, Search, Plus, Sparkles, Loader2 } from 'lucide-react';
import { api } from '../api/client';
import { ImageLightbox } from './ImageLightbox';
import {
  CATEGORY_LABELS,
  type Garment,
  type GeneratedOutfit,
  type OccasionType,
} from '../types';

interface MatchGarmentModalProps {
  outfit: GeneratedOutfit;
  occasion: OccasionType;
  initialCategory?: string;
  replaceGarmentId?: string | null;
  onClose: () => void;
  onAddGarment: (garment: Garment, replaceId?: string | null) => void;
}

const QUICK_SEARCHES = [
  { label: 'Camicie', query: '', category: 'shirt' },
  { label: 'Maglie / T-shirt', query: '', category: 'top' },
  { label: 'Pantaloni', query: '', category: 'trousers' },
  { label: 'Gonne', query: '', category: 'skirt' },
  { label: 'Capispalla', query: '', category: 'outerwear' },
  { label: 'Scarpe', query: '', category: 'shoes' },
  { label: 'Accessori', query: '', category: 'accessory' },
  { label: 'Tutti', query: '', category: 'all' },
];

export const MatchGarmentModal: React.FC<MatchGarmentModalProps> = ({
  outfit,
  occasion,
  initialCategory = 'all',
  replaceGarmentId = null,
  onClose,
  onAddGarment,
}) => {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState(initialCategory);
  const [loading, setLoading] = useState(true);
  const [matches, setMatches] = useState<
    Array<{ garment: Garment; matchScore: number; reason: string }>
  >([]);
  const [error, setError] = useState<string | null>(null);
  const [zoomed, setZoomed] = useState<Garment | null>(null);

  const runSearch = async (q: string, cat: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.suggestMatchForOutfit({
        garmentIds: outfit.items.map((i) => i.garment.id),
        mode: outfit.mode,
        occasion,
        query: q,
        category: cat,
        limit: 16,
      });
      setMatches(res.matches);
    } catch (err) {
      setError((err as Error).message || 'Errore nella ricerca abbinamenti');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      runSearch(query, category);
    }, 180);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, category, outfit.items.length]);

  return (
    <div className="fixed inset-0 z-50 bg-stone-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white w-full max-w-2xl max-h-[90vh] rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-stone-200">
          <div>
            <h2 className="text-base font-semibold text-stone-900 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-600" />
              {replaceGarmentId
                ? 'Sfoglia capi disponibili per sostituire'
                : 'Cerca capo da abbinare'}
            </h2>
            <p className="text-xs text-stone-500">
              Abbinamento per <strong>{outfit.name}</strong> ({outfit.items.length} capi attuali)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full hover:bg-stone-100 text-stone-500 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Capi già presenti nell'outfit */}
        <div className="px-5 py-2.5 bg-stone-50 border-b border-stone-200 flex items-center gap-2 overflow-x-auto no-scrollbar">
          <span className="text-[11px] font-medium text-stone-500 shrink-0">
            Nell&apos;outfit:
          </span>
          {outfit.items.map(({ garment }) => (
            <span
              key={garment.id}
              className="inline-flex items-center gap-1.5 pl-1 pr-2.5 py-0.5 rounded-full bg-white border border-stone-200 text-xs text-stone-800 shrink-0"
            >
              <img
                src={garment.thumbUrl}
                alt={garment.title}
                className="w-5 h-5 rounded-full object-cover"
              />
              {garment.title}
            </span>
          ))}
        </div>

        {/* Ricerca + chip rapidi */}
        <div className="p-4 border-b border-stone-100 space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cerca es. camicia, blazer, scarpe, bianco, jeans..."
              className="w-full pl-10 pr-4 py-2.5 rounded-2xl border border-stone-200 focus:border-stone-900 focus:outline-none text-sm"
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {QUICK_SEARCHES.map((chip) => {
              const active =
                query === chip.query && category === chip.category;
              return (
                <button
                  key={chip.label}
                  type="button"
                  onClick={() => {
                    setQuery(chip.query);
                    setCategory(chip.category);
                  }}
                  className={`px-3 py-1 rounded-full text-xs font-medium transition cursor-pointer ${
                    active
                      ? 'bg-stone-900 text-white'
                      : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                  }`}
                >
                  {chip.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Risultati ordinati per affinità */}
        <div className="overflow-y-auto flex-1 p-4">
          {error && (
            <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl p-3">
              {error}
            </div>
          )}

          {loading ? (
            <div className="py-12 flex items-center justify-center gap-2 text-xs text-stone-500">
              <Loader2 className="w-4 h-4 animate-spin text-amber-600" />
              Calcolo abbinamenti migliori dal tuo guardaroba...
            </div>
          ) : matches.length === 0 ? (
            <div className="py-10 text-center space-y-1.5">
              <p className="text-sm font-medium text-stone-800">
                Nessun capo corrispondente trovato nel guardaroba
              </p>
              <p className="text-xs text-stone-500">
                Prova a cambiare parola chiave o carica prima il capo che vuoi abbinare.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {matches.map(({ garment, matchScore, reason }) => (
                <div
                  key={garment.id}
                  className="flex gap-3 p-2.5 rounded-2xl border border-stone-200 hover:border-stone-300 bg-white transition"
                >
                  <img
                    src={garment.thumbUrl}
                    alt={garment.title}
                    onClick={() => setZoomed(garment)}
                    title="Clicca per ingrandire"
                    className="w-16 h-20 rounded-xl object-cover bg-stone-100 shrink-0 cursor-zoom-in hover:opacity-90 transition"
                  />
                  <div className="min-w-0 flex-1 flex flex-col">
                    <div className="flex items-start justify-between gap-1.5">
                      <p className="text-xs font-semibold text-stone-900 truncate">
                        {garment.title}
                      </p>
                      <span className="shrink-0 px-2 py-0.5 rounded-full bg-stone-900 text-amber-300 text-[10px] font-bold">
                        {matchScore}%
                      </span>
                    </div>
                    <p className="text-[11px] text-stone-500 truncate">
                      {CATEGORY_LABELS[garment.category] || garment.category}
                      {garment.colors[0] ? ` • ${garment.colors[0].name}` : ''}
                    </p>
                    <p className="text-[10px] text-stone-400 line-clamp-1 mt-0.5">
                      {reason}
                    </p>

                    <button
                      type="button"
                      onClick={() => {
                        onAddGarment(garment, replaceGarmentId);
                        onClose();
                      }}
                      className="mt-auto pt-1.5 inline-flex items-center justify-center gap-1 py-1.5 px-2.5 rounded-xl bg-amber-50 hover:bg-stone-900 hover:text-white text-amber-950 text-[11px] font-medium transition cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      {replaceGarmentId
                        ? 'Usa questo capo'
                        : "Aggiungi all'outfit"}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {zoomed && (
        <ImageLightbox
          src={zoomed.imageUrl}
          title={zoomed.title}
          subtitle={`${CATEGORY_LABELS[zoomed.category] || zoomed.category}${zoomed.colors[0] ? ` • ${zoomed.colors[0].name}` : ''}`}
          onClose={() => setZoomed(null)}
        />
      )}
    </div>
  );
};
