import React, { useState } from 'react';
import {
  X,
  Check,
  Archive,
  Trash2,
  CalendarCheck,
  Sparkles,
  Plus,
} from 'lucide-react';
import { api } from '../api/client';
import { ImageLightbox } from './ImageLightbox';
import {
  CATEGORY_LABELS,
  DEFAULT_LOCATIONS,
  OCCASIONS,
  PATTERN_LABELS,
  SEASONS,
  STATUS_LABELS,
  type Garment,
  type GarmentCategory,
  type GarmentPattern,
  type GarmentStatus,
  type GarmentWeight,
} from '../types';

interface GarmentDetailModalProps {
  garment: Garment;
  onClose: () => void;
  onUpdated: (g: Garment) => void;
  onDeleted: (id: string) => void;
  onUseInStudio: (g: Garment) => void;
}

export const GarmentDetailModal: React.FC<GarmentDetailModalProps> = ({
  garment,
  onClose,
  onUpdated,
  onDeleted,
  onUseInStudio,
}) => {
  const [title, setTitle] = useState(garment.title);
  const [category, setCategory] = useState<GarmentCategory>(garment.category);
  const [subcategory, setSubcategory] = useState(garment.subcategory);
  const [pattern, setPattern] = useState<GarmentPattern>(garment.pattern);
  const [fabric, setFabric] = useState(garment.fabric);
  const [weight, setWeight] = useState<GarmentWeight>(garment.weight);
  const [formality, setFormality] = useState(garment.formality);
  const [status, setStatus] = useState<GarmentStatus>(garment.status);
  const [location, setLocation] = useState(garment.location || 'Casa Bergamo');
  const [seasons, setSeasons] = useState<string[]>(garment.seasons);
  const [occasions, setOccasions] = useState<string[]>(garment.occasions);
  const [colors, setColors] = useState(garment.colors);
  const [newHex, setNewHex] = useState('#2B3A67');
  const [notes, setNotes] = useState(garment.notes);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [zoomOpen, setZoomOpen] = useState(false);

  const toggleItem = (list: string[], val: string, setter: (v: string[]) => void) => {
    setter(list.includes(val) ? list.filter((x) => x !== val) : [...list, val]);
  };

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    try {
      const { garment: updated } = await api.updateGarment(garment.id, {
        title,
        category,
        subcategory,
        pattern,
        fabric,
        weight,
        formality,
        status,
        location: location.trim() || 'Casa',
        seasons,
        occasions,
        colors,
        notes,
      });
      onUpdated(updated);
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleWear = async () => {
    setSaving(true);
    try {
      const { garment: updated } = await api.markGarmentWorn(garment.id);
      onUpdated(updated);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleArchive = async () => {
    setSaving(true);
    try {
      const nextStatus: GarmentStatus =
        status === 'archiviato' ? 'disponibile' : 'archiviato';
      const { garment: updated } = await api.updateGarment(garment.id, {
        status: nextStatus,
      });
      onUpdated(updated);
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!window.confirm('Eliminare definitivamente questo capo e la sua foto?')) {
      return;
    }
    setSaving(true);
    try {
      await api.deleteGarment(garment.id);
      onDeleted(garment.id);
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-stone-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white w-full max-w-3xl max-h-[92vh] rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col">
        <div className="flex items-center justify-between px-5 py-4 border-b border-stone-200">
          <div>
            <h2 className="text-base font-semibold text-stone-900">
              Scheda Capo
            </h2>
            <p className="text-xs text-stone-500">
              Indossato {garment.wearCount} volte
              {garment.lastWornAt
                ? ` • Ultima volta: ${new Date(garment.lastWornAt).toLocaleDateString('it-IT')}`
                : ' • Mai registrato'}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-full hover:bg-stone-100 text-stone-500 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="overflow-y-auto p-5 grid grid-cols-1 md:grid-cols-5 gap-5">
          {/* Colonna immagine + azioni rapide */}
          <div className="md:col-span-2 space-y-3">
            <div className="aspect-[4/5] rounded-2xl overflow-hidden bg-stone-100 border border-stone-200">
              <img
                src={garment.imageUrl}
                alt={garment.title}
                onClick={() => setZoomOpen(true)}
                title="Clicca per ingrandire a schermo intero"
                className="w-full h-full object-cover cursor-zoom-in hover:scale-[1.02] transition-transform"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleWear}
                disabled={saving}
                className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-medium transition cursor-pointer"
              >
                <CalendarCheck className="w-3.5 h-3.5" />
                Indossato oggi
              </button>
              <button
                type="button"
                onClick={() => {
                  onUseInStudio(garment);
                  onClose();
                }}
                className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-medium transition cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Abbina capo
              </button>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleArchive}
                disabled={saving}
                className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl border border-stone-200 hover:bg-stone-50 text-stone-700 text-xs font-medium cursor-pointer"
              >
                <Archive className="w-3.5 h-3.5" />
                {status === 'archiviato' ? 'Ripristina' : 'Archivia / Nascondi'}
              </button>
              <button
                type="button"
                onClick={handleDelete}
                disabled={saving}
                className="p-2 rounded-xl border border-red-200 text-red-600 hover:bg-red-50 cursor-pointer"
                title="Elimina definitivamente"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Colonna editor tag */}
          <div className="md:col-span-3 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-stone-600 mb-1">
                  Nome capo
                </label>
                <input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-stone-200 text-sm focus:border-stone-900 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-600 mb-1">
                  Stato
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as GarmentStatus)}
                  className="w-full px-3 py-2 rounded-xl border border-stone-200 text-sm bg-white"
                >
                  {Object.entries(STATUS_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-stone-600 mb-1">
                  Categoria
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as GarmentCategory)}
                  className="w-full px-3 py-2 rounded-xl border border-stone-200 text-sm bg-white"
                >
                  {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-600 mb-1">
                  Sottocategoria
                </label>
                <input
                  value={subcategory}
                  onChange={(e) => setSubcategory(e.target.value)}
                  placeholder="Es. Blazer, Chino, Sneakers"
                  className="w-full px-3 py-2 rounded-xl border border-stone-200 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-stone-600 mb-1">
                  Pattern
                </label>
                <select
                  value={pattern}
                  onChange={(e) => setPattern(e.target.value as GarmentPattern)}
                  className="w-full px-2.5 py-2 rounded-xl border border-stone-200 text-sm bg-white"
                >
                  {Object.entries(PATTERN_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-600 mb-1">
                  Tessuto
                </label>
                <input
                  value={fabric}
                  onChange={(e) => setFabric(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl border border-stone-200 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-600 mb-1">
                  Peso
                </label>
                <select
                  value={weight}
                  onChange={(e) => setWeight(e.target.value as GarmentWeight)}
                  className="w-full px-2.5 py-2 rounded-xl border border-stone-200 text-sm bg-white"
                >
                  <option value="leggero">Leggero</option>
                  <option value="medio">Medio</option>
                  <option value="pesante">Pesante</option>
                </select>
              </div>
            </div>

            <div>
              <div className="flex justify-between items-center mb-1">
                <label className="text-xs font-medium text-stone-600">
                  Formalità: {formality}/5
                </label>
                <span className="text-[11px] text-stone-400">
                  1 Casual • 3 Smart • 5 Elegante
                </span>
              </div>
              <input
                type="range"
                min={1}
                max={5}
                value={formality}
                onChange={(e) => setFormality(Number(e.target.value))}
                className="w-full accent-stone-900"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-stone-600 mb-1.5">
                Colori dominanti
              </label>
              <div className="flex flex-wrap items-center gap-2">
                {colors.map((c, idx) => (
                  <span
                    key={`${c.hex}-${idx}`}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-stone-200 text-xs bg-stone-50"
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-full border border-stone-300"
                      style={{ backgroundColor: c.hex }}
                    />
                    {c.name}
                    <button
                      type="button"
                      onClick={() =>
                        setColors(colors.filter((_, i) => i !== idx))
                      }
                      className="text-stone-400 hover:text-stone-800 ml-0.5 cursor-pointer"
                    >
                      ×
                    </button>
                  </span>
                ))}
                <div className="inline-flex items-center gap-1">
                  <input
                    type="color"
                    value={newHex}
                    onChange={(e) => setNewHex(e.target.value)}
                    className="w-7 h-7 rounded cursor-pointer border-0"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setColors([...colors, { hex: newHex, name: newHex }])
                    }
                    className="p-1.5 rounded-lg border border-stone-200 hover:bg-stone-100 text-stone-700 cursor-pointer"
                    title="Aggiungi colore"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-stone-600 mb-1.5">
                  Stagioni
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {SEASONS.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => toggleItem(seasons, s, setSeasons)}
                      className={`px-2.5 py-1 rounded-lg text-xs capitalize transition cursor-pointer ${
                        seasons.includes(s)
                          ? 'bg-stone-900 text-white'
                          : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-stone-600 mb-1.5">
                  Occasioni
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {OCCASIONS.map((o) => (
                    <button
                      key={o}
                      type="button"
                      onClick={() => toggleItem(occasions, o, setOccasions)}
                      className={`px-2.5 py-1 rounded-lg text-xs capitalize transition cursor-pointer ${
                        occasions.includes(o)
                          ? 'bg-amber-600 text-white'
                          : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                      }`}
                    >
                      {o}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-stone-600 mb-1">
                Luogo del guardaroba (casa, mare, montagna, viaggio...)
              </label>
              <input
                list="wardrobe-locations-detail"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Es. Casa Bergamo, Casa al mare, In viaggio..."
                className="w-full px-3 py-2 rounded-xl border border-stone-200 text-sm focus:border-stone-900 focus:outline-none"
              />
              <datalist id="wardrobe-locations-detail">
                {DEFAULT_LOCATIONS.map((loc) => (
                  <option key={loc} value={loc} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="block text-xs font-medium text-stone-600 mb-1">
                Note
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Es. Vestibilità slim, lavare a 30°..."
                className="w-full px-3 py-2 rounded-xl border border-stone-200 text-sm"
              />
            </div>

            {error && (
              <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                {error}
              </div>
            )}
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-stone-200 bg-stone-50 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-sm text-stone-600 hover:bg-stone-200/70 cursor-pointer"
          >
            Annulla
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="px-5 py-2 rounded-xl text-sm font-medium bg-stone-900 hover:bg-stone-800 text-white flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
          >
            <Check className="w-4 h-4" />
            {saving ? 'Salvataggio...' : 'Salva modifiche'}
          </button>
        </div>
      </div>

      {zoomOpen && (
        <ImageLightbox
          src={garment.imageUrl}
          title={title}
          subtitle={`${CATEGORY_LABELS[category]}${subcategory ? ` • ${subcategory}` : ''}`}
          onClose={() => setZoomOpen(false)}
        />
      )}
    </div>
  );
};
