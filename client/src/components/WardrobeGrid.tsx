import React, { useEffect, useState } from 'react';
import {
  Search,
  Plus,
  Copy,
  Archive,
  Sparkles,
  X,
  MapPin,
} from 'lucide-react';
import { api } from '../api/client';
import {
  CATEGORY_LABELS,
  DEFAULT_LOCATIONS,
  OCCASIONS,
  SEASONS,
  STATUS_LABELS,
  type Garment,
} from '../types';
import { GarmentCard } from './GarmentCard';

interface WardrobeGridProps {
  garments: Garment[];
  savedLocationNames: string[];
  activeLocation: string;
  onChangeLocation: (loc: string) => void;
  lockedIds: string[];
  onToggleLock: (g: Garment) => void;
  onSelectGarment: (g: Garment) => void;
  onOpenCapture: () => void;
  onGoToStudioWithLocked: () => void;
  onRefresh: () => void;
}

export const WardrobeGrid: React.FC<WardrobeGridProps> = ({
  garments,
  savedLocationNames,
  activeLocation,
  onChangeLocation,
  lockedIds,
  onToggleLock,
  onSelectGarment,
  onOpenCapture,
  onGoToStudioWithLocked,
  onRefresh,
}) => {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [season, setSeason] = useState('all');
  const [occasion, setOccasion] = useState('all');
  const [status, setStatus] = useState('all');
  const [colorQuery, setColorQuery] = useState('');

  const realLocs = Array.from(
    new Set([
      ...garments.map((g) => g.location).filter(Boolean),
      ...savedLocationNames,
    ])
  );
  const availableLocations =
    realLocs.length > 0 ? realLocs : [...DEFAULT_LOCATIONS];
  const [showArchived, setShowArchived] = useState(false);
  const [duplicates, setDuplicates] = useState<Garment[][]>([]);
  const [showDuplicates, setShowDuplicates] = useState(false);

  useEffect(() => {
    api
      .listDuplicates()
      .then((res) => setDuplicates(res.duplicates))
      .catch(() => {});
  }, [garments.length]);

  const filtered = garments.filter((g) => {
    if (!showArchived && g.status === 'archiviato') return false;
    if (category !== 'all' && g.category !== category) return false;
    if (status !== 'all' && g.status !== status) return false;
    if (
      activeLocation !== 'all' &&
      (g.location || 'Casa').toLowerCase() !== activeLocation.toLowerCase()
    ) {
      return false;
    }
    if (season !== 'all' && !g.seasons.includes(season)) return false;
    if (occasion !== 'all' && !g.occasions.includes(occasion)) return false;
    if (
      colorQuery.trim() &&
      !g.colors.some((c) =>
        c.name.toLowerCase().includes(colorQuery.trim().toLowerCase())
      )
    ) {
      return false;
    }
    if (search.trim()) {
      const t = search.trim().toLowerCase();
      const hay = `${g.title} ${g.subcategory} ${g.fabric} ${g.notes} ${g.colors.map((c) => c.name).join(' ')}`.toLowerCase();
      if (!hay.includes(t)) return false;
    }
    return true;
  });

  const handleDeleteDuplicate = async (id: string) => {
    if (!window.confirm('Eliminare questo capo duplicato?')) return;
    await api.deleteGarment(id);
    onRefresh();
  };

  return (
    <div className="space-y-4">
      {/* Barra superiore ricerca + azioni */}
      <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cerca capo, tessuto, colore, nota..."
            className="w-full pl-10 pr-4 py-2.5 rounded-2xl bg-white border border-stone-200 text-sm focus:border-stone-900 focus:outline-none"
          />
        </div>

        <div className="flex gap-2">
          {duplicates.length > 0 && (
            <button
              type="button"
              onClick={() => setShowDuplicates((v) => !v)}
              className="px-3.5 py-2.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              Duplicati ({duplicates.length})
            </button>
          )}

          <button
            type="button"
            onClick={onOpenCapture}
            className="flex-1 sm:flex-none px-4 py-2.5 rounded-2xl bg-stone-900 hover:bg-stone-800 text-white text-sm font-medium flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Scansiona capi
          </button>
        </div>
      </div>

      {/* Banner capi bloccati per Studio Abbinamenti */}
      {lockedIds.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl px-4 py-2.5 flex items-center justify-between gap-2">
          <span className="text-xs text-amber-950">
            <strong>{lockedIds.length}</strong> capo/i bloccato/i per creare un
            outfit su misura.
          </span>
          <button
            type="button"
            onClick={onGoToStudioWithLocked}
            className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-medium flex items-center gap-1 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Genera abbinamenti
          </button>
        </div>
      )}

      {/* Pannello gestione duplicati */}
      {showDuplicates && duplicates.length > 0 && (
        <div className="bg-white border border-amber-200 rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-stone-900">
              Possibili duplicati rilevati
            </h3>
            <button
              onClick={() => setShowDuplicates(false)}
              className="text-stone-400 hover:text-stone-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          {duplicates.map((group, idx) => (
            <div
              key={idx}
              className="flex flex-wrap gap-3 p-2.5 rounded-xl bg-stone-50 border border-stone-200"
            >
              {group.map((g) => (
                <div
                  key={g.id}
                  className="flex items-center gap-2.5 bg-white p-2 rounded-xl border border-stone-200"
                >
                  <img
                    src={g.thumbUrl}
                    alt={g.title}
                    className="w-11 h-14 object-cover rounded-lg"
                  />
                  <div className="text-xs">
                    <p className="font-medium text-stone-900">{g.title}</p>
                    <button
                      type="button"
                      onClick={() => handleDeleteDuplicate(g.id)}
                      className="text-red-600 hover:underline mt-0.5 cursor-pointer"
                    >
                      Elimina copia
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}

      {/* Pill categorie */}
      <div className="flex gap-1.5 overflow-x-auto pb-1 no-scrollbar">
        <button
          type="button"
          onClick={() => setCategory('all')}
          className={`shrink-0 px-3.5 py-1.5 rounded-full text-xs font-medium transition cursor-pointer ${
            category === 'all'
              ? 'bg-stone-900 text-white'
              : 'bg-white border border-stone-200 text-stone-600 hover:bg-stone-100'
          }`}
        >
          Tutti ({garments.filter((g) => showArchived || g.status !== 'archiviato').length})
        </button>
        {Object.entries(CATEGORY_LABELS).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setCategory(key)}
            className={`shrink-0 px-3.5 py-1.5 rounded-full text-xs font-medium transition cursor-pointer ${
              category === key
                ? 'bg-stone-900 text-white'
                : 'bg-white border border-stone-200 text-stone-600 hover:bg-stone-100'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Filtri secondari */}
      <div className="flex flex-wrap gap-2 items-center">
        <div className="relative inline-flex items-center">
          <MapPin className="w-3.5 h-3.5 text-amber-600 absolute left-2.5 pointer-events-none" />
          <select
            value={activeLocation}
            onChange={(e) => onChangeLocation(e.target.value)}
            className="pl-7 pr-3 py-1.5 rounded-xl bg-white border border-stone-200 text-xs font-medium text-stone-800"
          >
            <option value="all">Tutti i luoghi</option>
            {availableLocations.map((loc) => (
              <option key={loc} value={loc}>
                {loc}
              </option>
            ))}
          </select>
        </div>

        <select
          value={season}
          onChange={(e) => setSeason(e.target.value)}
          className="px-3 py-1.5 rounded-xl bg-white border border-stone-200 text-xs text-stone-700"
        >
          <option value="all">Tutte le stagioni</option>
          {SEASONS.map((s) => (
            <option key={s} value={s}>
              {s.charAt(0).toUpperCase() + s.slice(1)}
            </option>
          ))}
        </select>

        <select
          value={occasion}
          onChange={(e) => setOccasion(e.target.value)}
          className="px-3 py-1.5 rounded-xl bg-white border border-stone-200 text-xs text-stone-700"
        >
          <option value="all">Tutte le occasioni</option>
          {OCCASIONS.map((o) => (
            <option key={o} value={o}>
              {o.charAt(0).toUpperCase() + o.slice(1)}
            </option>
          ))}
        </select>

        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="px-3 py-1.5 rounded-xl bg-white border border-stone-200 text-xs text-stone-700"
        >
          <option value="all">Stato: Attivi</option>
          {Object.entries(STATUS_LABELS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>

        <input
          type="text"
          value={colorQuery}
          onChange={(e) => setColorQuery(e.target.value)}
          placeholder="Filtra colore (es. blu, beige)"
          className="px-3 py-1.5 rounded-xl bg-white border border-stone-200 text-xs text-stone-700 w-44"
        />

        <button
          type="button"
          onClick={() => setShowArchived((v) => !v)}
          className={`ml-auto px-3 py-1.5 rounded-xl text-xs flex items-center gap-1 border cursor-pointer ${
            showArchived
              ? 'bg-stone-800 text-white border-stone-800'
              : 'bg-white text-stone-600 border-stone-200'
          }`}
        >
          <Archive className="w-3.5 h-3.5" />
          Archiviati
        </button>
      </div>

      {/* Griglia capi */}
      {filtered.length === 0 ? (
        <div className="bg-white rounded-3xl border border-stone-200 p-10 text-center">
          <p className="text-sm font-medium text-stone-800">
            Nessun capo trovato con i filtri attuali
          </p>
          <p className="text-xs text-stone-500 mt-1">
            Aggiungi nuovi capi con la scansione guidata o azzera i filtri.
          </p>
          <button
            type="button"
            onClick={onOpenCapture}
            className="mt-4 px-4 py-2 rounded-xl bg-stone-900 text-white text-xs font-medium cursor-pointer"
          >
            + Aggiungi primo capo
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3.5">
          {filtered.map((garment) => (
            <GarmentCard
              key={garment.id}
              garment={garment}
              isLocked={lockedIds.includes(garment.id)}
              onSelect={onSelectGarment}
              onToggleLock={onToggleLock}
            />
          ))}
        </div>
      )}
    </div>
  );
};
