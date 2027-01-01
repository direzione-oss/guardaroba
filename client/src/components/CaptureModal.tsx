import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Upload,
  X,
  Wand2,
  Crop as CropIcon,
  Check,
  Sparkles,
  AlertTriangle,
  Layers,
  Trash2,
} from 'lucide-react';
import { api } from '../api/client';
import {
  CATEGORY_LABELS,
  DEFAULT_LOCATIONS,
  OCCASIONS,
  PATTERN_LABELS,
  SEASONS,
  type ColorSwatch,
  type Garment,
  type GarmentCategory,
  type GarmentPattern,
  type GarmentWeight,
} from '../types';
import { processImageClientSide, type CropRect } from '../utils/imageProcessing';

interface QueuedItem {
  localId: string;
  file: Blob;
  filename: string;
  previewUrl: string;
  title: string;
  category: GarmentCategory;
  subcategory: string;
  colors: ColorSwatch[];
  pattern: GarmentPattern;
  fabric: string;
  weight: GarmentWeight;
  formality: number;
  seasons: string[];
  occasions: string[];
  removeBgClient: boolean;
  removeBgServer: boolean;
  cropPreset: 'full' | 'portrait' | 'square' | 'center';
  analyzing: boolean;
  saving: boolean;
  saved: boolean;
  duplicateWarning: string | null;
  error: string | null;
}

const CROP_PRESETS: Record<QueuedItem['cropPreset'], CropRect> = {
  full: { x: 0, y: 0, w: 1, h: 1 },
  portrait: { x: 0.1, y: 0.04, w: 0.8, h: 0.92 },
  square: { x: 0.12, y: 0.12, w: 0.76, h: 0.76 },
  center: { x: 0.18, y: 0.15, w: 0.64, h: 0.7 },
};

interface CaptureModalProps {
  defaultLocation?: string;
  onClose: () => void;
  onGarmentCreated: (g: Garment) => void;
  serverBgRemovalAvailable: boolean;
  aiVisionAvailable: boolean;
}

export const CaptureModal: React.FC<CaptureModalProps> = ({
  defaultLocation,
  onClose,
  onGarmentCreated,
  serverBgRemovalAvailable,
  aiVisionAvailable,
}) => {
  const [queue, setQueue] = useState<QueuedItem[]>([]);
  const [selectedIdx, setSelectedIdx] = useState<number>(0);
  const [sequentialCamera, setSequentialCamera] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [batchSaving, setBatchSaving] = useState(false);
  const [batchLocation, setBatchLocation] = useState<string>(
    defaultLocation && defaultLocation !== 'all'
      ? defaultLocation
      : 'Casa Bergamo'
  );

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      stopCamera();
      queue.forEach((q) => URL.revokeObjectURL(q.previewUrl));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setSequentialCamera(false);
  };

  const startCamera = async () => {
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError(
        'Fotocamera live non supportata su questo browser: usa "Scatta da smartphone" o "Carica foto".'
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } },
        audio: false,
      });
      streamRef.current = stream;
      setSequentialCamera(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 60);
    } catch {
      setCameraError(
        'Permesso fotocamera negato o dispositivo non trovato. Puoi comunque caricare foto dalla galleria.'
      );
    }
  };

  const enqueueBlobs = async (items: Array<{ blob: Blob; name: string }>) => {
    const newEntries: QueuedItem[] = items.map(({ blob, name }) => ({
      localId: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      file: blob,
      filename: name,
      previewUrl: URL.createObjectURL(blob),
      title: name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ') || 'Nuovo capo',
      category: 'top',
      subcategory: '',
      colors: [{ hex: '#808080', name: 'Neutro' }],
      pattern: 'solido',
      fabric: 'cotone',
      weight: 'medio',
      formality: 3,
      seasons: ['primavera', 'autunno'],
      occasions: ['casual'],
      removeBgClient: false,
      removeBgServer: serverBgRemovalAvailable,
      cropPreset: 'full',
      analyzing: true,
      saving: false,
      saved: false,
      duplicateWarning: null,
      error: null,
    }));

    setQueue((prev) => {
      const next = [...prev, ...newEntries];
      if (prev.length === 0) setSelectedIdx(0);
      return next;
    });

    // Auto-tagging asincrono per ciascun file aggiunto
    for (const entry of newEntries) {
      try {
        const { suggestion } = await api.analyzeGarment(entry.file, entry.filename);
        setQueue((prev) =>
          prev.map((item) =>
            item.localId === entry.localId
              ? {
                  ...item,
                  title: suggestion.title,
                  category: suggestion.category,
                  subcategory: suggestion.subcategory,
                  colors: suggestion.colors,
                  pattern: suggestion.pattern,
                  fabric: suggestion.fabric,
                  weight: suggestion.weight,
                  formality: suggestion.formality,
                  seasons: suggestion.seasons,
                  occasions: suggestion.occasions,
                  analyzing: false,
                }
              : item
          )
        );
      } catch {
        setQueue((prev) =>
          prev.map((item) =>
            item.localId === entry.localId ? { ...item, analyzing: false } : item
          )
        );
      }
    }
  };

  const captureFrameFromVideo = async () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.9)
    );
    if (blob) {
      await enqueueBlobs([
        { blob, name: `scatto-${queue.length + 1}.jpg` },
      ]);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    await enqueueBlobs(files.map((f) => ({ blob: f, name: f.name })));
    e.target.value = '';
  };

  const updateActive = (patch: Partial<QueuedItem>) => {
    const target = queue[selectedIdx];
    if (!target) return;
    setQueue((prev) =>
      prev.map((item, i) => (i === selectedIdx ? { ...item, ...patch } : item))
    );
  };

  const removeQueued = (idx: number) => {
    setQueue((prev) => {
      const target = prev[idx];
      if (target) URL.revokeObjectURL(target.previewUrl);
      const next = prev.filter((_, i) => i !== idx);
      setSelectedIdx(Math.max(0, Math.min(selectedIdx, next.length - 1)));
      return next;
    });
  };

  const saveSingleItem = async (item: QueuedItem): Promise<boolean> => {
    if (item.saved || item.saving) return true;
    setQueue((prev) =>
      prev.map((q) =>
        q.localId === item.localId ? { ...q, saving: true, error: null } : q
      )
    );

    try {
      const processedBlob =
        item.cropPreset !== 'full' || item.removeBgClient
          ? await processImageClientSide(item.file, {
              crop: CROP_PRESETS[item.cropPreset],
              removeUniformBg: item.removeBgClient,
            })
          : item.file;

      const form = new FormData();
      form.append(
        'file',
        processedBlob,
        item.removeBgClient ? 'garment.png' : item.filename || 'garment.jpg'
      );
      form.append('title', item.title);
      form.append('category', item.category);
      form.append('subcategory', item.subcategory);
      form.append('colors', JSON.stringify(item.colors));
      form.append('pattern', item.pattern);
      form.append('fabric', item.fabric);
      form.append('weight', item.weight);
      form.append('formality', String(item.formality));
      form.append('seasons', JSON.stringify(item.seasons));
      form.append('occasions', JSON.stringify(item.occasions));
      form.append('location', batchLocation.trim() || 'Casa');
      form.append('removeBackground', String(item.removeBgServer));

      const res = await api.createGarment(form);
      onGarmentCreated(res.garment);

      setQueue((prev) =>
        prev.map((q) =>
          q.localId === item.localId
            ? {
                ...q,
                saving: false,
                saved: true,
                duplicateWarning: res.possibleDuplicate
                  ? `Possibile duplicato di "${res.possibleDuplicate.title}"`
                  : null,
              }
            : q
        )
      );
      return true;
    } catch (err) {
      setQueue((prev) =>
        prev.map((q) =>
          q.localId === item.localId
            ? { ...q, saving: false, error: (err as Error).message }
            : q
        )
      );
      return false;
    }
  };

  const handleSaveAll = async () => {
    setBatchSaving(true);
    for (const item of queue) {
      if (!item.saved) {
        await saveSingleItem(item);
      }
    }
    setBatchSaving(false);
  };

  const active = queue[selectedIdx];
  const unsavedCount = queue.filter((q) => !q.saved).length;

  return (
    <div className="fixed inset-0 z-50 bg-stone-950/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white w-full max-w-4xl max-h-[94vh] rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-stone-200">
          <div>
            <h2 className="text-base font-semibold text-stone-900 flex items-center gap-2">
              <Camera className="w-4 h-4 text-amber-600" />
              Scansione Guidata Guardaroba
            </h2>
            <p className="text-xs text-stone-500">
              {aiVisionAvailable
                ? 'Auto-tagging AI attivo • '
                : 'Analisi colori locale attiva • '}
              Carica più capi insieme o usa la cattura sequenziale
            </p>
          </div>
          <button
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="p-2 rounded-full hover:bg-stone-100 text-stone-500 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Barra acquisizione */}
        <div className="px-5 py-3 bg-stone-50 border-b border-stone-200 flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={handleFileChange}
          />
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={handleFileChange}
          />

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-medium cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            Upload multiplo
          </button>

          <button
            type="button"
            onClick={() => cameraInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-stone-200 hover:bg-stone-100 text-stone-800 text-xs font-medium cursor-pointer"
          >
            <Camera className="w-3.5 h-3.5" />
            Foto smartphone
          </button>

          <button
            type="button"
            onClick={sequentialCamera ? stopCamera : startCamera}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium cursor-pointer transition ${
              sequentialCamera
                ? 'bg-red-600 text-white'
                : 'bg-amber-100 text-amber-900 hover:bg-amber-200'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            {sequentialCamera
              ? 'Chiudi fotocamera live'
              : 'Cattura sequenziale (raffica)'}
          </button>

          <div className="flex items-center gap-1.5">
            <label className="text-[11px] font-medium text-stone-500">
              Luogo:
            </label>
            <input
              list="capture-locations"
              value={batchLocation}
              onChange={(e) => setBatchLocation(e.target.value)}
              placeholder="Es. Casa Bergamo"
              className="px-2.5 py-1.5 rounded-xl bg-white border border-stone-200 text-xs text-stone-800 w-36"
            />
            <datalist id="capture-locations">
              {DEFAULT_LOCATIONS.map((loc) => (
                <option key={loc} value={loc} />
              ))}
            </datalist>
          </div>

          {queue.length > 0 && (
            <span className="ml-auto text-xs text-stone-500">
              In coda: <strong className="text-stone-900">{queue.length}</strong>{' '}
              ({queue.filter((q) => q.saved).length} salvati)
            </span>
          )}
        </div>

        {/* Body */}
        <div className="overflow-y-auto flex-1 p-5 space-y-5">
          {cameraError && (
            <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2.5">
              {cameraError}
            </div>
          )}

          {/* Live webcam / fotocamera sequenziale */}
          {sequentialCamera && (
            <div className="bg-stone-900 rounded-2xl overflow-hidden relative">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full max-h-72 object-cover"
              />
              <div className="absolute bottom-3 inset-x-0 flex justify-center">
                <button
                  type="button"
                  onClick={captureFrameFromVideo}
                  className="px-5 py-2.5 rounded-full bg-white text-stone-900 font-semibold text-xs shadow-lg hover:scale-105 transition flex items-center gap-2 cursor-pointer"
                >
                  <Camera className="w-4 h-4 text-amber-600" />
                  Scatta e aggiungi alla coda ({queue.length})
                </button>
              </div>
            </div>
          )}

          {/* Stato vuoto */}
          {queue.length === 0 && !sequentialCamera && (
            <div
              onClick={() => fileInputRef.current?.click()}
              className="border-2 border-dashed border-stone-300 hover:border-stone-400 rounded-3xl p-10 text-center cursor-pointer transition bg-stone-50/50"
            >
              <div className="w-14 h-14 mx-auto rounded-2xl bg-stone-900 text-white flex items-center justify-center mb-3">
                <Upload className="w-6 h-6" />
              </div>
              <h3 className="text-sm font-semibold text-stone-900">
                Trascina o seleziona le foto dei tuoi capi
              </h3>
              <p className="text-xs text-stone-500 mt-1 max-w-md mx-auto">
                Puoi selezionare 5-10 foto insieme oppure usare la modalità
                cattura sequenziale per svuotare l&apos;armadio per blocchi (es.
                prima tutte le camicie, poi i pantaloni).
              </p>
            </div>
          )}

          {/* Strip coda miniature */}
          {queue.length > 0 && (
            <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
              {queue.map((item, idx) => (
                <button
                  key={item.localId}
                  type="button"
                  onClick={() => setSelectedIdx(idx)}
                  className={`relative shrink-0 w-16 h-20 rounded-xl overflow-hidden border-2 transition cursor-pointer ${
                    idx === selectedIdx
                      ? 'border-stone-900 ring-2 ring-stone-900/20'
                      : 'border-stone-200 opacity-75 hover:opacity-100'
                  }`}
                >
                  <img
                    src={item.previewUrl}
                    alt={item.title}
                    className="w-full h-full object-cover"
                  />
                  {item.saved && (
                    <span className="absolute inset-0 bg-emerald-600/60 flex items-center justify-center text-white">
                      <Check className="w-5 h-5" />
                    </span>
                  )}
                  {item.analyzing && (
                    <span className="absolute inset-0 bg-stone-900/50 flex items-center justify-center text-white text-[10px]">
                      AI...
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}

          {/* Editor rapido capo selezionato */}
          {active && (
            <div className="grid grid-cols-1 md:grid-cols-5 gap-5 border border-stone-200 rounded-2xl p-4 bg-white">
              {/* Preview + Crop + Rimozione sfondo */}
              <div className="md:col-span-2 space-y-3">
                <div className="aspect-[4/5] rounded-2xl overflow-hidden bg-stone-100 relative border border-stone-200">
                  <img
                    src={active.previewUrl}
                    alt={active.title}
                    className="w-full h-full object-cover transition-transform"
                    style={{
                      transform:
                        active.cropPreset === 'center'
                          ? 'scale(1.35)'
                          : active.cropPreset === 'square'
                            ? 'scale(1.18)'
                            : active.cropPreset === 'portrait'
                              ? 'scale(1.08)'
                              : 'scale(1)',
                    }}
                  />
                  {active.saved && (
                    <span className="absolute top-2.5 left-2.5 bg-emerald-600 text-white text-[11px] font-medium px-2.5 py-1 rounded-full flex items-center gap-1">
                      <Check className="w-3 h-3" /> Salvato
                    </span>
                  )}
                </div>

                {/* Preset Crop rapido */}
                <div>
                  <label className="text-[11px] font-medium text-stone-500 flex items-center gap-1 mb-1.5">
                    <CropIcon className="w-3.5 h-3.5" /> Ritaglio rapido
                  </label>
                  <div className="grid grid-cols-4 gap-1">
                    {(
                      [
                        ['full', 'Intero'],
                        ['portrait', '4:5'],
                        ['square', '1:1'],
                        ['center', 'Zoom'],
                      ] as const
                    ).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => updateActive({ cropPreset: key })}
                        className={`py-1.5 rounded-lg text-[11px] font-medium cursor-pointer ${
                          active.cropPreset === key
                            ? 'bg-stone-900 text-white'
                            : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Rimozione sfondo opzionale */}
                <label className="flex items-center gap-2 text-xs text-stone-700 bg-stone-50 p-2.5 rounded-xl border border-stone-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={active.removeBgClient}
                    onChange={(e) =>
                      updateActive({ removeBgClient: e.target.checked })
                    }
                    className="accent-stone-900"
                  />
                  <Wand2 className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  <span>Rimuovi sfondo uniforme (client)</span>
                </label>

                {serverBgRemovalAvailable && (
                  <label className="flex items-center gap-2 text-xs text-stone-700 bg-stone-50 p-2.5 rounded-xl border border-stone-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={active.removeBgServer}
                      onChange={(e) =>
                        updateActive({ removeBgServer: e.target.checked })
                      }
                      className="accent-stone-900"
                    />
                    <Sparkles className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    <span>Rimozione sfondo VPS (rembg)</span>
                  </label>
                )}

                <button
                  type="button"
                  onClick={() => removeQueued(selectedIdx)}
                  className="w-full py-1.5 rounded-xl text-xs text-red-600 hover:bg-red-50 flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Rimuovi dalla coda
                </button>
              </div>

              {/* Campi tag rapidi */}
              <div className="md:col-span-3 space-y-3">
                {active.duplicateWarning && (
                  <div className="flex items-center gap-2 text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                    {active.duplicateWarning}
                  </div>
                )}

                {active.error && (
                  <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                    {active.error}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-stone-600 mb-1">
                    Titolo capo
                  </label>
                  <input
                    value={active.title}
                    onChange={(e) => updateActive({ title: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-stone-200 text-sm"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-stone-600 mb-1">
                      Categoria
                    </label>
                    <select
                      value={active.category}
                      onChange={(e) =>
                        updateActive({
                          category: e.target.value as GarmentCategory,
                        })
                      }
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
                      value={active.subcategory}
                      onChange={(e) =>
                        updateActive({ subcategory: e.target.value })
                      }
                      placeholder="Es. Camicia, Jeans, Mocassini"
                      className="w-full px-3 py-2 rounded-xl border border-stone-200 text-sm"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-xs font-medium text-stone-600 mb-1">
                      Pattern
                    </label>
                    <select
                      value={active.pattern}
                      onChange={(e) =>
                        updateActive({
                          pattern: e.target.value as GarmentPattern,
                        })
                      }
                      className="w-full px-2.5 py-2 rounded-xl border border-stone-200 text-xs bg-white"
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
                      value={active.fabric}
                      onChange={(e) => updateActive({ fabric: e.target.value })}
                      className="w-full px-2.5 py-2 rounded-xl border border-stone-200 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-stone-600 mb-1">
                      Peso
                    </label>
                    <select
                      value={active.weight}
                      onChange={(e) =>
                        updateActive({
                          weight: e.target.value as GarmentWeight,
                        })
                      }
                      className="w-full px-2.5 py-2 rounded-xl border border-stone-200 text-xs bg-white"
                    >
                      <option value="leggero">Leggero</option>
                      <option value="medio">Medio</option>
                      <option value="pesante">Pesante</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-stone-600 mb-1">
                    Formalità: <strong>{active.formality}/5</strong>
                  </label>
                  <input
                    type="range"
                    min={1}
                    max={5}
                    value={active.formality}
                    onChange={(e) =>
                      updateActive({ formality: Number(e.target.value) })
                    }
                    className="w-full accent-stone-900"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-stone-600 mb-1">
                    Colori rilevati
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {active.colors.map((c, idx) => (
                      <span
                        key={`${c.hex}-${idx}`}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-stone-200 text-xs bg-stone-50"
                      >
                        <span
                          className="w-3.5 h-3.5 rounded-full border border-stone-300"
                          style={{ backgroundColor: c.hex }}
                        />
                        {c.name}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-stone-600 mb-1">
                      Stagioni
                    </label>
                    <div className="flex flex-wrap gap-1">
                      {SEASONS.map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() =>
                            updateActive({
                              seasons: active.seasons.includes(s)
                                ? active.seasons.filter((x) => x !== s)
                                : [...active.seasons, s],
                            })
                          }
                          className={`px-2 py-1 rounded-lg text-[11px] capitalize cursor-pointer ${
                            active.seasons.includes(s)
                              ? 'bg-stone-900 text-white'
                              : 'bg-stone-100 text-stone-600'
                          }`}
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-stone-600 mb-1">
                      Occasioni
                    </label>
                    <div className="flex flex-wrap gap-1">
                      {OCCASIONS.map((o) => (
                        <button
                          key={o}
                          type="button"
                          onClick={() =>
                            updateActive({
                              occasions: active.occasions.includes(o)
                                ? active.occasions.filter((x) => x !== o)
                                : [...active.occasions, o],
                            })
                          }
                          className={`px-2 py-1 rounded-lg text-[11px] capitalize cursor-pointer ${
                            active.occasions.includes(o)
                              ? 'bg-amber-600 text-white'
                              : 'bg-stone-100 text-stone-600'
                          }`}
                        >
                          {o}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {!active.saved && (
                  <button
                    type="button"
                    disabled={active.saving}
                    onClick={() => saveSingleItem(active)}
                    className="w-full py-2.5 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-medium disabled:opacity-50 cursor-pointer"
                  >
                    {active.saving ? 'Salvataggio su VPS...' : 'Salva questo capo'}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-stone-200 bg-stone-50 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="px-4 py-2 rounded-xl text-sm text-stone-600 hover:bg-stone-200/70 cursor-pointer"
          >
            Chiudi
          </button>

          {unsavedCount > 0 && (
            <button
              type="button"
              disabled={batchSaving}
              onClick={handleSaveAll}
              className="px-5 py-2 rounded-xl text-sm font-medium bg-amber-600 hover:bg-amber-700 text-white flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              <Check className="w-4 h-4" />
              {batchSaving
                ? 'Salvataggio blocco...'
                : `Salva tutti (${unsavedCount})`}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
