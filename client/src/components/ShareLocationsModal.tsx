import React, { useState } from 'react';
import {
  X,
  Users,
  MessageCircle,
  Copy,
  Check,
  Trash2,
  MapPin,
  Plus,
} from 'lucide-react';
import { api } from '../api/client';

export interface MyLocationShare {
  id: string;
  token: string;
  joinPath: string;
  label: string;
  locations: string[];
  permission: 'view' | 'edit';
  createdAt: string;
  members: Array<{ id: string; name: string; email: string }>;
}

interface ShareLocationsModalProps {
  availableLocations: string[];
  initialSelectedLocation?: string;
  myShares: MyLocationShare[];
  publicBaseUrl?: string | null;
  onClose: () => void;
  onSharesChanged: () => void;
}

export const ShareLocationsModal: React.FC<ShareLocationsModalProps> = ({
  availableLocations,
  initialSelectedLocation,
  myShares,
  publicBaseUrl,
  onClose,
  onSharesChanged,
}) => {
  const [label, setLabel] = useState('Famiglia');
  const [selected, setSelected] = useState<string[]>(() =>
    initialSelectedLocation
      ? [initialSelectedLocation]
      : availableLocations.slice(0, 1)
  );
  const [permission, setPermission] = useState<'view' | 'edit'>('view');
  const [creating, setCreating] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const toggleLocation = (loc: string) => {
    setSelected((prev) =>
      prev.includes(loc) ? prev.filter((x) => x !== loc) : [...prev, loc]
    );
  };

  const fullUrl = (joinPath: string) =>
    `${(publicBaseUrl || window.location.origin).replace(/\/$/, '')}${joinPath}`;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selected.length === 0) {
      setError('Seleziona almeno un ambiente da condividere');
      return;
    }
    setCreating(true);
    setError(null);
    try {
      await api.createLocationShare({
        label: label.trim() || 'Famiglia',
        locations: selected,
        permission,
      });
      onSharesChanged();
    } catch (err) {
      setError((err as Error).message || 'Errore creazione condivisione');
    } finally {
      setCreating(false);
    }
  };

  const handleCopy = async (id: string, joinPath: string) => {
    await navigator.clipboard.writeText(fullUrl(joinPath));
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleWhatsApp = (share: MyLocationShare) => {
    const locsList = share.locations.join(', ');
    const url = fullUrl(share.joinPath);
    const text = `Ti invito su Guardaroba! Ho condiviso con te questi ambienti: ${locsList}.\nApri il link per creare il tuo account (o accedere) e vedere i tuoi guardaroba + quelli condivisi:\n${url}`;
    window.open(
      `https://wa.me/?text=${encodeURIComponent(text)}`,
      '_blank',
      'noopener,noreferrer'
    );
  };

  const handleRevoke = async (id: string) => {
    if (
      !window.confirm(
        'Revocare questa condivisione? I parenti collegati non vedranno più questi ambienti.'
      )
    ) {
      return;
    }
    await api.revokeLocationShare(id);
    onSharesChanged();
  };

  return (
    <div className="fixed inset-0 z-50 bg-stone-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white w-full max-w-xl max-h-[92vh] rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-stone-200">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-stone-900">
                Condividi con famiglia e parenti
              </h2>
              <p className="text-xs text-stone-500">
                Scegli quali ambienti condividere: ognuno avrà il proprio
                guardaroba privato + quelli condivisi.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full hover:bg-stone-100 text-stone-500 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="overflow-y-auto p-5 space-y-6">
          {/* Form Nuova Condivisione */}
          <form
            onSubmit={handleCreate}
            className="bg-stone-50 rounded-2xl border border-stone-200 p-4 space-y-4"
          >
            <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-600">
              Crea nuovo invito di condivisione
            </h3>

            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1.5">
                Quali ambienti vuoi condividere?
              </label>
              <div className="flex flex-wrap gap-2">
                {availableLocations.map((loc) => {
                  const active = selected.includes(loc);
                  return (
                    <button
                      key={loc}
                      type="button"
                      onClick={() => toggleLocation(loc)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-medium flex items-center gap-1.5 border transition cursor-pointer ${
                        active
                          ? 'bg-stone-900 text-white border-stone-900'
                          : 'bg-white text-stone-700 border-stone-200 hover:border-stone-400'
                      }`}
                    >
                      <MapPin className="w-3.5 h-3.5" />
                      {loc}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">
                  Nome invito (es. Moglie e Figli)
                </label>
                <input
                  type="text"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="Es. Famiglia, Casa al mare..."
                  className="w-full px-3 py-2 rounded-xl border border-stone-200 bg-white text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">
                  Permesso
                </label>
                <select
                  value={permission}
                  onChange={(e) =>
                    setPermission(e.target.value as 'view' | 'edit')
                  }
                  className="w-full px-3 py-2 rounded-xl border border-stone-200 bg-white text-sm"
                >
                  <option value="view">Sola lettura (consigliato)</option>
                  <option value="edit">Collaborativo</option>
                </select>
              </div>
            </div>

            {error && (
              <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={creating}
              className="w-full py-2.5 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              {creating
                ? 'Generazione link...'
                : 'Genera link invito per questi ambienti'}
            </button>
          </form>

          {/* Elenco Condivisioni Attive */}
          <div className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-500">
              Le tue condivisioni attive ({myShares.length})
            </h3>

            {myShares.length === 0 ? (
              <p className="text-xs text-stone-400 text-center py-4">
                Non hai ancora condiviso nessun ambiente. Crea un invito qui
                sopra e invialo su WhatsApp!
              </p>
            ) : (
              myShares.map((share) => (
                <div
                  key={share.id}
                  className="bg-white rounded-2xl border border-stone-200 p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-stone-900">
                        {share.label}
                      </p>
                      <div className="flex flex-wrap gap-1 mt-1">
                        {share.locations.map((loc) => (
                          <span
                            key={loc}
                            className="text-[11px] px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-900 font-medium"
                          >
                            {loc}
                          </span>
                        ))}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRevoke(share.id)}
                      title="Revoca condivisione"
                      className="p-1.5 rounded-xl text-stone-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  {share.members.length > 0 && (
                    <div className="text-[11px] text-stone-500">
                      Collegati:{' '}
                      <strong className="text-stone-800">
                        {share.members.map((m) => m.name).join(', ')}
                      </strong>
                    </div>
                  )}

                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => handleWhatsApp(share)}
                      className="flex-1 py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <MessageCircle className="w-4 h-4" />
                      Invia su WhatsApp
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCopy(share.id, share.joinPath)}
                      className="flex-1 py-2 px-3 rounded-xl border border-stone-200 hover:bg-stone-100 text-stone-800 text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      {copiedId === share.id ? (
                        <Check className="w-4 h-4 text-emerald-600" />
                      ) : (
                        <Copy className="w-4 h-4" />
                      )}
                      {copiedId === share.id ? 'Link copiato!' : 'Copia link'}
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
