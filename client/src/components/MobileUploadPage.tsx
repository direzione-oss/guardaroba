import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Image as ImageIcon,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Shirt,
} from 'lucide-react';
import { api } from '../api/client';
import type { Garment, UserUsage } from '../types';
import { processImageClientSide } from '../utils/imageProcessing';

interface MobileUploadPageProps {
  token: string;
}

export const MobileUploadPage: React.FC<MobileUploadPageProps> = ({ token }) => {
  const [ownerName, setOwnerName] = useState('');
  const [targetLocation, setTargetLocation] = useState('Casa');
  const [usage, setUsage] = useState<UserUsage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploadingCount, setUploadingCount] = useState(0);
  const [uploaded, setUploaded] = useState<Garment[]>([]);
  const [lastError, setLastError] = useState<string | null>(null);

  const cameraRef = useRef<HTMLInputElement | null>(null);
  const galleryRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    api
      .getMobileUploadSession(token)
      .then((res) => {
        setOwnerName(res.ownerName);
        setTargetLocation(res.location || 'Casa');
        setUsage(res.usage);
      })
      .catch((err) =>
        setError((err as Error).message || 'Sessione di caricamento non valida')
      );
  }, [token]);

  const handleFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    setLastError(null);
    setUploadingCount((c) => c + files.length);

    for (const file of files) {
      try {
        // Ridimensiona rapidamente sul telefono per upload fulmineo anche in 4G
        const optimized = await processImageClientSide(file, {});
        const { garment } = await api.uploadViaMobileToken(
          token,
          optimized,
          file.name
        );
        setUploaded((prev) => [garment, ...prev]);
        setUsage((prev) =>
          prev ? { ...prev, garmentCount: prev.garmentCount + 1 } : prev
        );
      } catch (err) {
        setLastError((err as Error).message || 'Errore durante il caricamento');
      } finally {
        setUploadingCount((c) => Math.max(0, c - 1));
      }
    }
  };

  if (error) {
    return (
      <div className="min-h-screen bg-stone-50 flex items-center justify-center p-5">
        <div className="bg-white rounded-3xl border border-stone-200 p-7 max-w-sm w-full text-center space-y-3">
          <AlertCircle className="w-10 h-10 text-red-500 mx-auto" />
          <h1 className="text-base font-semibold text-stone-900">{error}</h1>
          <p className="text-xs text-stone-500">
            Torna su Guardaroba dal computer o accedi direttamente dal telefono per generare un nuovo QR Code.
          </p>
          <a
            href="/"
            className="inline-block px-4 py-2.5 rounded-xl bg-stone-900 text-white text-xs font-medium"
          >
            Apri Guardaroba
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-stone-50 pb-10">
      <div className="bg-stone-900 text-white px-5 py-6">
        <div className="flex items-center gap-2 text-amber-300 text-xs font-semibold">
          <Shirt className="w-4 h-4" />
          Guardaroba • Caricamento rapido
        </div>
        <h1 className="text-xl font-semibold mt-1">
          Ciao {ownerName || '...'}!
        </h1>
        <p className="text-xs text-stone-300 mt-1">
          Destinazione: <strong className="text-amber-300">{targetLocation}</strong> — Scatta le foto dei tuoi capi o selezionale dalla galleria.
        </p>
        {usage && (
          <p className="text-[11px] text-stone-400 mt-2">
            Spazio usato: {usage.garmentCount} / {usage.maxGarments} capi
          </p>
        )}
      </div>

      <div className="max-w-md mx-auto px-4 -mt-4 space-y-4">
        <input
          ref={cameraRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={handleFiles}
        />
        <input
          ref={galleryRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={handleFiles}
        />

        {/* Pulsanti giganti pensati per l'uso con una mano davanti all'armadio */}
        <div className="bg-white rounded-3xl border border-stone-200 shadow-lg p-4 space-y-3">
          <button
            type="button"
            onClick={() => cameraRef.current?.click()}
            className="w-full py-4 rounded-2xl bg-stone-900 active:scale-[0.99] text-white font-semibold text-sm flex items-center justify-center gap-2.5 shadow cursor-pointer"
          >
            <Camera className="w-5 h-5 text-amber-400" />
            Scatta foto capo
          </button>

          <button
            type="button"
            onClick={() => galleryRef.current?.click()}
            className="w-full py-3.5 rounded-2xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-950 font-medium text-sm flex items-center justify-center gap-2 cursor-pointer"
          >
            <ImageIcon className="w-5 h-5 text-amber-600" />
            Carica più foto dalla galleria
          </button>

          {uploadingCount > 0 && (
            <div className="flex items-center justify-center gap-2 text-xs text-stone-600 py-1">
              <Loader2 className="w-4 h-4 animate-spin text-amber-600" />
              Invio e auto-tagging in corso ({uploadingCount} in coda)...
            </div>
          )}

          {lastError && (
            <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
              {lastError}
            </div>
          )}
        </div>

        {/* Lista capi appena caricati */}
        {uploaded.length > 0 && (
          <div className="space-y-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-stone-500 px-1">
              Caricati in questa sessione ({uploaded.length})
            </h2>
            <div className="space-y-2">
              {uploaded.map((g) => (
                <div
                  key={g.id}
                  className="bg-white rounded-2xl border border-stone-200 p-3 flex items-center gap-3"
                >
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-stone-900 truncate">
                      {g.title}
                    </p>
                    <p className="text-xs text-stone-500 truncate">
                      {g.category} • {g.colors.map((c) => c.name).join(', ')}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
