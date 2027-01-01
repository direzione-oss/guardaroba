import React, { useEffect, useState } from 'react';
import { ArrowLeft, Search, Users, MapPin } from 'lucide-react';
import { api } from '../api/client';
import { CATEGORY_LABELS, type Garment } from '../types';
import { ImageLightbox } from './ImageLightbox';

interface SharedLocationWardrobeViewProps {
  shareId: string;
  locationName: string;
  ownerName: string;
  onBack: () => void;
}

export const SharedLocationWardrobeView: React.FC<
  SharedLocationWardrobeViewProps
> = ({ shareId, locationName, ownerName, onBack }) => {
  const [garments, setGarments] = useState<Garment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [category, setCategory] = useState('all');
  const [search, setSearch] = useState('');
  const [zoomed, setZoomed] = useState<Garment | null>(null);

  useEffect(() => {
    setLoading(true);
    api
      .getSharedLocationGarments(shareId, locationName)
      .then((res) => setGarments(res.garments))
      .catch((err) => setError((err as Error).message))
      .finally(() => setLoading(false));
  }, [shareId, locationName]);

  const filtered = garments.filter((g) => {
    if (category !== 'all' && g.category !== category) return false;
    if (search.trim()) {
      const t = search.trim().toLowerCase();
      const hay = `${g.title} ${g.subcategory} ${g.fabric} ${g.colors.map((c) => c.name).join(' ')}`.toLowerCase();
      if (!hay.includes(t)) return false;
    }
    return true;
  });

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-3xl border border-stone-200 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="p-2 rounded-xl border border-stone-200 hover:bg-stone-100 text-stone-700 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-semibold text-stone-900 flex items-center gap-1.5">
                <MapPin className="w-4 h-4 text-amber-600" />
                {locationName}
              </h2>
              <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-900 font-medium inline-flex items-center gap-1">
                <Users className="w-3 h-3" />
                Condiviso da {ownerName}
              </span>
            </div>
            <p className="text-xs text-stone-500 mt-0.5">
              {garments.length} capi disponibili in questo ambiente condiviso
            </p>
          </div>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cerca capo o colore..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-stone-200 text-xs"
          />
        </div>
      </div>

      <div className="flex gap-1.5 overflow-x-auto pb-1 no-scrollbar">
        <button
          type="button"
          onClick={() => setCategory('all')}
          className={`shrink-0 px-3.5 py-1.5 rounded-full text-xs font-medium cursor-pointer ${
            category === 'all'
              ? 'bg-stone-900 text-white'
              : 'bg-white border border-stone-200 text-stone-600'
          }`}
        >
          Tutti ({garments.length})
        </button>
        {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setCategory(k)}
            className={`shrink-0 px-3.5 py-1.5 rounded-full text-xs font-medium cursor-pointer ${
              category === k
                ? 'bg-stone-900 text-white'
                : 'bg-white border border-stone-200 text-stone-600'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-2xl p-4 text-xs text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="bg-white rounded-3xl border border-stone-200 p-10 text-center text-sm text-stone-500">
          Caricamento capi condivisi...
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white rounded-3xl border border-stone-200 p-10 text-center text-sm text-stone-500">
          Nessun capo trovato in questo ambiente condiviso.
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3.5">
          {filtered.map((g) => (
            <div
              key={g.id}
              onClick={() => setZoomed(g)}
              className="bg-white rounded-2xl border border-stone-200 overflow-hidden cursor-zoom-in hover:shadow-md transition"
            >
              <div className="aspect-[4/5] bg-stone-100 relative">
                <img
                  src={g.thumbUrl}
                  alt={g.title}
                  loading="lazy"
                  className="w-full h-full object-cover"
                />
                <div className="absolute bottom-2 left-2 flex gap-1">
                  {g.colors.slice(0, 3).map((c, idx) => (
                    <span
                      key={`${c.hex}-${idx}`}
                      style={{ backgroundColor: c.hex }}
                      className="w-3.5 h-3.5 rounded-full border border-white shadow-xs"
                    />
                  ))}
                </div>
              </div>
              <div className="p-2.5">
                <p className="text-xs font-semibold text-stone-900 truncate">
                  {g.title}
                </p>
                <p className="text-[11px] text-stone-500 truncate">
                  {CATEGORY_LABELS[g.category] || g.category}
                </p>
              </div>
            </div>
          ))}
        </div>
      )}

      {zoomed && (
        <ImageLightbox
          src={zoomed.imageUrl}
          title={zoomed.title}
          subtitle={`${CATEGORY_LABELS[zoomed.category]} • Condiviso da ${ownerName}`}
          onClose={() => setZoomed(null)}
        />
      )}
    </div>
  );
};
