import React, { useState } from 'react';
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
} from 'lucide-react';
import { DEFAULT_LOCATIONS, type Garment } from '../types';

interface LocationsHomeProps {
  userName: string;
  garments: Garment[];
  customLocations: string[];
  onEnterLocation: (location: string) => void;
  onAddCustomLocation: (name: string) => void;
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
  customLocations,
  onEnterLocation,
  onAddCustomLocation,
  onOpenCaptureForLocation,
  onOpenPhoneForLocation,
}) => {
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState('');

  const activeGarments = garments.filter((g) => g.status !== 'archiviato');

  // Costruisci elenco ordinato: prima ambienti che contengono già capi, poi i preset e i custom
  const locCounts = new Map<string, Garment[]>();
  for (const g of activeGarments) {
    const loc = g.location || 'Casa Bergamo';
    const list = locCounts.get(loc) || [];
    list.push(g);
    locCounts.set(loc, list);
  }

  const allNames = Array.from(
    new Set([
      ...Array.from(locCounts.keys()),
      ...DEFAULT_LOCATIONS,
      ...customLocations,
    ])
  );

  allNames.sort((a, b) => {
    const ca = locCounts.get(a)?.length || 0;
    const cb = locCounts.get(b)?.length || 0;
    if (cb !== ca) return cb - ca;
    return a.localeCompare(b, 'it');
  });

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    onAddCustomLocation(trimmed);
    setNewName('');
    setAdding(false);
    onEnterLocation(trimmed);
  };

  return (
    <div className="space-y-6">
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
            Seleziona un ambiente per aprire il relativo armadio, generare
            abbinamenti con i capi disponibili lì o caricare nuove foto.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onEnterLocation('all')}
          className="shrink-0 px-4 py-2.5 rounded-2xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
        >
          <Layers className="w-4 h-4 text-amber-300" />
          Tutti gli ambienti ({activeGarments.length})
        </button>
      </div>

      {/* Griglia Card Ambienti */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {allNames.map((loc) => {
          const items = locCounts.get(loc) || [];
          const theme = getLocationTheme(loc);
          return (
            <div
              key={loc}
              onClick={() => onEnterLocation(loc)}
              className="group bg-white rounded-3xl border border-stone-200 overflow-hidden shadow-xs hover:shadow-lg hover:border-stone-300 transition cursor-pointer flex flex-col"
            >
              {/* Banner superiore tematico */}
              <div
                className={`bg-gradient-to-br ${theme.gradient} text-white p-5 relative overflow-hidden`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="w-10 h-10 rounded-2xl bg-white/15 backdrop-blur-xs flex items-center justify-center">
                    {theme.icon}
                  </div>
                  <span className="text-[10px] uppercase tracking-wider font-semibold px-2.5 py-1 rounded-full bg-black/20 backdrop-blur-xs">
                    {theme.badge}
                  </span>
                </div>
                <h2 className="text-lg font-semibold mt-4 tracking-tight">
                  {loc}
                </h2>
                <p className="text-xs text-white/80 mt-0.5">
                  {items.length === 0
                    ? 'Nessun capo ancora'
                    : items.length === 1
                      ? '1 capo catalogato'
                      : `${items.length} capi catalogati`}
                </p>
              </div>

              {/* Anteprima miniature capi */}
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
                  <div className="h-20 rounded-2xl border border-dashed border-stone-200 bg-stone-50/70 flex items-center justify-center text-xs text-stone-400">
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
                  </div>

                  <span className="text-xs font-semibold text-stone-900 group-hover:text-amber-700 flex items-center gap-1 transition">
                    Entra
                    <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                  </span>
                </div>
              </div>
            </div>
          );
        })}

        {/* Card Nuovo Ambiente */}
        <div className="bg-white rounded-3xl border-2 border-dashed border-stone-300 hover:border-amber-500 p-5 flex flex-col items-center justify-center text-center min-h-[240px] transition">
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
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setAdding(false);
                    setNewName('');
                  }}
                  className="flex-1 py-2 rounded-xl border border-stone-200 text-xs text-stone-600 cursor-pointer"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2 rounded-xl bg-stone-900 text-white text-xs font-semibold cursor-pointer"
                >
                  Crea ed entra
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
