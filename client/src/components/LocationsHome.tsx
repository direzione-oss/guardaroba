import React, { useRef, useState } from 'react';
import {
  Home,
  Waves,
  Mountain,
  Luggage,
  MapPin,
  Plus,
  ArrowRight,
  Layers,
  Camera,
  Smartphone,
  ImagePlus,
  Trash2,
  Loader2,
  Pencil,
  Check,
  X,
  Users,
  Share2,
} from 'lucide-react';
import { api } from '../api/client';
import { DEFAULT_LOCATIONS, type Garment } from '../types';

export interface SavedLocationMeta {
  id: string;
  name: string;
  imageUrl: string | null;
}

export interface SharedWithMeLocation {
  shareId: string;
  ownerId: string;
  ownerName: string;
  locationName: string;
  permission: 'view' | 'edit';
  garmentCount: number;
  coverUrl: string | null;
}

interface LocationsHomeProps {
  userName: string;
  garments: Garment[];
  savedLocations: SavedLocationMeta[];
  sharedWithMe: SharedWithMeLocation[];
  myShareCount: number;
  onEnterLocation: (location: string) => void;
  onEnterSharedLocation: (item: SharedWithMeLocation) => void;
  onOpenShareModal: (initialLocation?: string) => void;
  onLeaveShared: (shareId: string) => void;
  onLocationsChanged: () => void;
  onOpenCaptureForLocation: (location: string) => void;
  onOpenPhoneForLocation: (location: string) => void;
}

function getLocationTheme(name: string): {
  icon: React.ReactNode;
  gradient: string;
  badge: string;
} {
  const lower = name.toLowerCase();
  if (/(mare|spiagg|costa|sardegn|sicili|isola|lago|piscin)/.test(lower)) {
    return {
      icon: <Waves className="w-5 h-5" />,
      gradient: 'from-sky-600 via-cyan-600 to-teal-500',
      badge: 'Mare & Relax',
    };
  }
  if (/(montagn|chalet|neve|sci|alpi|baita|collina)/.test(lower)) {
    return {
      icon: <Mountain className="w-5 h-5" />,
      gradient: 'from-emerald-800 via-teal-800 to-slate-800',
      badge: 'Montagna',
    };
  }
  if (/(viagg|valig|trolley|weekend|trasfert|vacanz)/.test(lower)) {
    return {
      icon: <Luggage className="w-5 h-5" />,
      gradient: 'from-amber-600 via-orange-600 to-rose-600',
      badge: 'In viaggio',
    };
  }
  if (/(casa|bergamo|milan|roma|appartament|residenz)/.test(lower)) {
    return {
      icon: <Home className="w-5 h-5" />,
      gradient: 'from-stone-900 via-stone-800 to-amber-900',
      badge: 'Residenza',
    };
  }
  return {
    icon: <MapPin className="w-5 h-5" />,
    gradient: 'from-indigo-800 via-slate-800 to-stone-900',
    badge: 'Ambiente',
  };
}

export const LocationsHome: React.FC<LocationsHomeProps> = ({
  userName,
  garments,
  savedLocations,
  sharedWithMe,
  myShareCount,
  onEnterLocation,
  onEnterSharedLocation,
  onOpenShareModal,
  onLeaveShared,
  onLocationsChanged,
  onOpenCaptureForLocation,
  onOpenPhoneForLocation,
}) => {
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState('');
  const [newCoverFile, setNewCoverFile] = useState<File | null>(null);
  const [creating, setCreating] = useState(false);
  const [uploadingFor, setUploadingFor] = useState<string | null>(null);
  const [editingLoc, setEditingLoc] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [hiddenPresets, setHiddenPresets] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('guardaroba_hidden_presets');
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const [error, setError] = useState<string | null>(null);

  const hidePresetIfDefault = (name: string) => {
    if (
      !DEFAULT_LOCATIONS.some((d) => d.toLowerCase() === name.toLowerCase())
    ) {
      return;
    }
    setHiddenPresets((prev) => {
      if (prev.some((x) => x.toLowerCase() === name.toLowerCase())) return prev;
      const next = [...prev, name];
      try {
        localStorage.setItem('guardaroba_hidden_presets', JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const targetLocRef = useRef<string>('');

  const activeGarments = garments.filter((g) => g.status !== 'archiviato');

  const locCounts = new Map<string, Garment[]>();
  for (const g of activeGarments) {
    const loc = g.location || 'Casa Bergamo';
    const list = locCounts.get(loc) || [];
    list.push(g);
    locCounts.set(loc, list);
  }

  const metaByLower = new Map<string, SavedLocationMeta>();
  for (const meta of savedLocations) {
    metaByLower.set(meta.name.toLowerCase(), meta);
  }

  const realNames = Array.from(
    new Set([
      ...Array.from(locCounts.keys()),
      ...savedLocations.map((s) => s.name),
    ])
  );

  // Mostra i preset predefiniti SOLO a utenti nuovi che non hanno ancora ambienti salvati su DB
  const hiddenLower = new Set(hiddenPresets.map((h) => h.toLowerCase()));
  const visibleDefaults =
    realNames.length === 0
      ? DEFAULT_LOCATIONS.filter((d) => !hiddenLower.has(d.toLowerCase()))
      : [];

  const allNames = Array.from(new Set([...realNames, ...visibleDefaults]));

  allNames.sort((a, b) => {
    const ca = locCounts.get(a)?.length || 0;
    const cb = locCounts.get(b)?.length || 0;
    if (cb !== ca) return cb - ca;
    return a.localeCompare(b, 'it');
  });

  const triggerCoverUpload = (locName: string) => {
    targetLocRef.current = locName;
    fileInputRef.current?.click();
  };

  const handleCoverFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    const locName = targetLocRef.current;
    if (!file || !locName) return;

    setUploadingFor(locName);
    setError(null);
    try {
      await api.saveLocation(locName, file);
      onLocationsChanged();
    } catch (err) {
      setError((err as Error).message || 'Errore nel caricamento immagine');
    } finally {
      setUploadingFor(null);
    }
  };

  const handleRemoveCover = async (id: string) => {
    setError(null);
    try {
      await api.deleteLocationImage(id);
      onLocationsChanged();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleRenameSubmit = async (oldName: string) => {
    const trimmed = renameDraft.trim();
    if (!trimmed || trimmed.toLowerCase() === oldName.toLowerCase()) {
      setEditingLoc(null);
      return;
    }
    setError(null);
    try {
      await api.renameLocation(oldName, trimmed);
      hidePresetIfDefault(oldName);
      setEditingLoc(null);
      onLocationsChanged();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleDeleteEnvironment = async (locName: string, itemCount: number) => {
    const fallbackTarget =
      allNames.find((n) => n.toLowerCase() !== locName.toLowerCase()) || 'Casa';
    const msg =
      itemCount > 0
        ? `Eliminare l'ambiente "${locName}"? I ${itemCount} capi presenti verranno spostati automaticamente in "${fallbackTarget}" (nessun capo verrà eliminato).`
        : `Eliminare l'ambiente "${locName}"?`;
    if (!window.confirm(msg)) return;

    setError(null);
    try {
      await api.deleteLocation(locName, fallbackTarget);
      hidePresetIfDefault(locName);
      onLocationsChanged();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    setCreating(true);
    setError(null);
    try {
      await api.saveLocation(trimmed, newCoverFile);
      onLocationsChanged();
      setNewName('');
      setNewCoverFile(null);
      setAdding(false);
      onEnterLocation(trimmed);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Input file nascosto condiviso per caricare foto copertina di qualsiasi ambiente */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleCoverFileChange}
      />

      {error && (
        <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-2xl px-4 py-3">
          {error}
        </div>
      )}

      {/* Hero Benvenuto */}
      <div className="bg-white rounded-3xl border border-stone-200 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-amber-700">
            I tuoi ambienti guardaroba
          </p>
          <h1 className="text-xl sm:text-2xl font-semibold text-stone-900 mt-1">
            Ciao {userName || 'benvenuto'}, in quale casa o valigia entri oggi?
          </h1>
          <p className="text-xs text-stone-500 mt-1">
            Clicca sull&apos;immagine di un ambiente per entrare nel relativo
            armadio, oppure aggiungi una foto copertina per riconoscerlo a colpo
            d&apos;occhio.
          </p>
        </div>

        <div className="flex flex-wrap gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onOpenShareModal()}
            className="px-4 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
          >
            <Users className="w-4 h-4" />
            Condividi con famiglia
            {myShareCount > 0 ? ` (${myShareCount})` : ''}
          </button>

          <button
            type="button"
            onClick={() => onEnterLocation('all')}
            className="px-4 py-2.5 rounded-2xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
          >
            <Layers className="w-4 h-4 text-amber-300" />
            Tutti ({activeGarments.length})
          </button>
        </div>
      </div>

      {/* Griglia Card Ambienti */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {allNames.map((loc) => {
          const items = locCounts.get(loc) || [];
          const meta = metaByLower.get(loc.toLowerCase());
          const theme = getLocationTheme(loc);
          const isUploading = uploadingFor === loc;

          return (
            <div
              key={loc}
              onClick={() => onEnterLocation(loc)}
              className="group bg-white rounded-3xl border border-stone-200 overflow-hidden shadow-xs hover:shadow-lg hover:border-stone-300 transition cursor-pointer flex flex-col"
            >
              {/* Banner superiore: Foto copertina reale oppure gradiente tematico */}
              <div
                className={`relative h-44 overflow-hidden text-white flex flex-col justify-between p-4 ${
                  meta?.imageUrl ? 'bg-stone-900' : `bg-gradient-to-br ${theme.gradient}`
                }`}
              >
                {meta?.imageUrl && (
                  <>
                    <img
                      src={meta.imageUrl}
                      alt={loc}
                      className="absolute inset-0 w-full h-full object-cover group-hover:scale-[1.04] transition-transform duration-500"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-black/20" />
                  </>
                )}

                <div className="relative z-10 flex items-start justify-between gap-2">
                  <div className="w-9 h-9 rounded-2xl bg-black/25 backdrop-blur-xs flex items-center justify-center">
                    {theme.icon}
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={isUploading}
                      onClick={(e) => {
                        e.stopPropagation();
                        triggerCoverUpload(loc);
                      }}
                      title={
                        meta?.imageUrl
                          ? 'Cambia foto ambiente'
                          : 'Aggiungi foto ambiente'
                      }
                      className="px-2.5 py-1 rounded-full bg-black/35 hover:bg-black/60 backdrop-blur-xs text-[11px] font-medium flex items-center gap-1 transition cursor-pointer"
                    >
                      {isUploading ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <ImagePlus className="w-3.5 h-3.5" />
                      )}
                      {meta?.imageUrl ? 'Cambia foto' : 'Aggiungi foto'}
                    </button>

                    {meta?.imageUrl && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleRemoveCover(meta.id);
                        }}
                        title="Rimuovi foto copertina"
                        className="p-1.5 rounded-full bg-black/35 hover:bg-red-600/80 backdrop-blur-xs transition cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="relative z-10">
                  <span className="text-[10px] uppercase tracking-wider font-semibold text-white/80">
                    {theme.badge}
                  </span>
                  {editingLoc === loc ? (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="flex items-center gap-1.5 mt-1"
                    >
                      <input
                        type="text"
                        autoFocus
                        value={renameDraft}
                        onChange={(e) => setRenameDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleRenameSubmit(loc);
                          if (e.key === 'Escape') setEditingLoc(null);
                        }}
                        className="flex-1 min-w-0 px-2.5 py-1 rounded-lg bg-white text-stone-900 text-sm font-semibold focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => handleRenameSubmit(loc)}
                        title="Salva nome"
                        className="p-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-white cursor-pointer"
                      >
                        <Check className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingLoc(null)}
                        title="Annulla"
                        className="p-1.5 rounded-lg bg-black/40 hover:bg-black/60 text-white cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ) : (
                    <h2 className="text-xl font-semibold tracking-tight leading-tight">
                      {loc}
                    </h2>
                  )}
                  <p className="text-xs text-white/85 mt-0.5">
                    {items.length === 0
                      ? 'Nessun capo ancora'
                      : items.length === 1
                        ? '1 capo catalogato'
                        : `${items.length} capi catalogati`}
                  </p>
                </div>
              </div>

              {/* Anteprima miniature capi + azioni rapide */}
              <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                {items.length > 0 ? (
                  <div className="grid grid-cols-4 gap-1.5">
                    {items.slice(0, 4).map((g) => (
                      <div
                        key={g.id}
                        className="aspect-[4/5] rounded-xl overflow-hidden bg-stone-100 border border-stone-200/70"
                      >
                        <img
                          src={g.thumbUrl}
                          alt={g.title}
                          loading="lazy"
                          className="w-full h-full object-cover"
                        />
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="h-16 rounded-2xl border border-dashed border-stone-200 bg-stone-50/70 flex items-center justify-center text-xs text-stone-400">
                    Ambiente pronto per i tuoi capi
                  </div>
                )}

                <div className="flex items-center justify-between pt-1 border-t border-stone-100">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenCaptureForLocation(loc);
                      }}
                      title={`Scansiona capi in ${loc}`}
                      className="p-1.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 cursor-pointer"
                    >
                      <Camera className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenPhoneForLocation(loc);
                      }}
                      title={`Carica dal cellulare in ${loc}`}
                      className="p-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 cursor-pointer"
                    >
                      <Smartphone className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenShareModal(loc);
                      }}
                      title={`Condividi ${loc} con parenti`}
                      className="p-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 cursor-pointer"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setEditingLoc(loc);
                        setRenameDraft(loc);
                      }}
                      title="Rinomina ambiente"
                      className="p-1.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteEnvironment(loc, items.length);
                      }}
                      title="Elimina ambiente"
                      className="p-1.5 rounded-xl bg-red-50 hover:bg-red-100 text-red-600 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <span className="text-xs font-semibold text-stone-900 group-hover:text-amber-700 flex items-center gap-1 transition">
                    Entra nel guardaroba
                    <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                  </span>
                </div>
              </div>
            </div>
          );
        })}

        {/* Card Nuovo Ambiente */}
        <div className="bg-white rounded-3xl border-2 border-dashed border-stone-300 hover:border-amber-500 p-5 flex flex-col items-center justify-center text-center min-h-[260px] transition">
          {!adding ? (
            <button
              type="button"
              onClick={() => setAdding(true)}
              className="flex flex-col items-center gap-2 text-stone-600 hover:text-stone-900 cursor-pointer"
            >
              <span className="w-12 h-12 rounded-2xl bg-stone-100 flex items-center justify-center text-amber-600">
                <Plus className="w-6 h-6" />
              </span>
              <span className="text-sm font-semibold">
                Aggiungi nuovo ambiente
              </span>
              <span className="text-xs text-stone-400 max-w-[220px]">
                Es. Casa al lago, Casa Sardegna, Valigia lavoro, Chalet...
              </span>
            </button>
          ) : (
            <form onSubmit={handleCreate} className="w-full space-y-3 text-left">
              <p className="text-sm font-semibold text-stone-900">
                Nuovo ambiente
              </p>
              <input
                type="text"
                autoFocus
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Es. Casa Sardegna, Valigia Parigi..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 focus:border-stone-900 focus:outline-none text-sm"
              />
              <label className="flex items-center gap-2 px-3 py-2 rounded-xl border border-dashed border-stone-300 hover:border-stone-400 bg-stone-50 text-xs text-stone-600 cursor-pointer">
                <ImagePlus className="w-4 h-4 text-amber-600 shrink-0" />
                <span className="truncate">
                  {newCoverFile
                    ? newCoverFile.name
                    : 'Foto copertina (opzionale)'}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) =>
                    setNewCoverFile(e.target.files?.[0] || null)
                  }
                />
              </label>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setAdding(false);
                    setNewName('');
                    setNewCoverFile(null);
                  }}
                  className="flex-1 py-2 rounded-xl border border-stone-200 text-xs text-stone-600 cursor-pointer"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="flex-1 py-2 rounded-xl bg-stone-900 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                >
                  {creating ? 'Salvataggio...' : 'Crea ed entra'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>

      {/* Sezione Ambienti Condivisi con me da moglie/figli/parenti */}
      {sharedWithMe.length > 0 && (
        <div className="space-y-3 pt-2">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-emerald-600" />
            <h2 className="text-sm font-semibold text-stone-900">
              Ambienti condivisi con me ({sharedWithMe.length})
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {sharedWithMe.map((item) => {
              const theme = getLocationTheme(item.locationName);
              return (
                <div
                  key={`${item.shareId}-${item.locationName}`}
                  onClick={() => onEnterSharedLocation(item)}
                  className="group bg-white rounded-3xl border border-emerald-200/80 overflow-hidden shadow-xs hover:shadow-lg transition cursor-pointer flex flex-col"
                >
                  <div
                    className={`relative h-36 overflow-hidden text-white flex flex-col justify-between p-4 ${
                      item.coverUrl
                        ? 'bg-stone-900'
                        : `bg-gradient-to-br ${theme.gradient}`
                    }`}
                  >
                    {item.coverUrl && (
                      <>
                        <img
                          src={item.coverUrl}
                          alt={item.locationName}
                          className="absolute inset-0 w-full h-full object-cover group-hover:scale-[1.04] transition-transform duration-500"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-black/20" />
                      </>
                    )}
                    <div className="relative z-10 flex items-center justify-between">
                      <span className="text-[10px] font-semibold px-2.5 py-0.5 rounded-full bg-emerald-500/85 text-white">
                        Di {item.ownerName}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (
                            window.confirm(
                              `Rimuovere gli ambienti condivisi da ${item.ownerName}?`
                            )
                          ) {
                            onLeaveShared(item.shareId);
                          }
                        }}
                        title="Abbandona condivisione"
                        className="p-1.5 rounded-full bg-black/35 hover:bg-red-600/80 text-white cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="relative z-10">
                      <h3 className="text-lg font-semibold leading-tight">
                        {item.locationName}
                      </h3>
                      <p className="text-xs text-white/85">
                        {item.garmentCount} capi •{' '}
                        {item.permission === 'edit'
                          ? 'Collaborativo'
                          : 'Sola lettura'}
                      </p>
                    </div>
                  </div>
                  <div className="px-4 py-3 flex items-center justify-between text-xs font-semibold text-stone-800 group-hover:text-emerald-700">
                    <span>Apri guardaroba condiviso</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
