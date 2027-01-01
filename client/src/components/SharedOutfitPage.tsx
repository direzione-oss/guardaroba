import React, { useEffect, useState } from 'react';
import { Shirt, Share2, MessageCircle, Copy, Check, ArrowLeft, Box } from 'lucide-react';
import { api } from '../api/client';
import { CATEGORY_LABELS, type SharedOutfitView } from '../types';
import { Avatar3DModal } from './Avatar3DModal';
import { ImageLightbox } from './ImageLightbox';

interface SharedOutfitPageProps {
  token: string;
}

export const SharedOutfitPage: React.FC<SharedOutfitPageProps> = ({ token }) => {
  const [outfit, setOutfit] = useState<SharedOutfitView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [zoomed, setZoomed] = useState<{ src: string; title: string } | null>(
    null
  );
  const [avatar3DOpen, setAvatar3DOpen] = useState(false);

  useEffect(() => {
    api
      .getSharedOutfit(token)
      .then((res) => setOutfit(res.outfit))
      .catch((err) =>
        setError((err as Error).message || 'Outfit condiviso non trovato')
      );
  }, [token]);

  const currentUrl = window.location.href;

  const handleCopy = async () => {
    await navigator.clipboard.writeText(currentUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleWhatsApp = () => {
    const text = `Guarda questo outfit su Guardaroba: "${outfit?.name || 'Look'}"\n${currentUrl}`;
    window.open(
      `https://wa.me/?text=${encodeURIComponent(text)}`,
      '_blank',
      'noopener,noreferrer'
    );
  };

  const handleNativeShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: outfit?.name || 'Outfit Guardaroba',
          text: outfit?.explanation || 'Guarda questo abbinamento!',
          url: currentUrl,
        });
      } catch {
        // annullato
      }
    } else {
      handleCopy();
    }
  };

  return (
    <div className="min-h-screen bg-stone-50 py-8 px-4">
      <div className="max-w-3xl mx-auto space-y-5">
        <div className="flex items-center justify-between">
          <a
            href="/"
            className="inline-flex items-center gap-2 text-xs font-medium text-stone-600 hover:text-stone-900"
          >
            <ArrowLeft className="w-4 h-4" />
            Vai a Guardaroba
          </a>
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-800">
            <Shirt className="w-4 h-4 text-amber-600" />
            Look condiviso
          </div>
        </div>

        {error && (
          <div className="bg-white rounded-3xl border border-stone-200 p-10 text-center">
            <p className="text-sm font-semibold text-stone-900">{error}</p>
            <p className="text-xs text-stone-500 mt-1">
              Il proprietario potrebbe aver revocato la condivisione di questo look.
            </p>
            <a
              href="/"
              className="inline-block mt-4 px-4 py-2 rounded-xl bg-stone-900 text-white text-xs font-medium"
            >
              Apri Guardaroba
            </a>
          </div>
        )}

        {!error && !outfit && (
          <div className="bg-white rounded-3xl border border-stone-200 p-10 text-center text-sm text-stone-500">
            Caricamento outfit...
          </div>
        )}

        {outfit && (
          <div className="bg-white rounded-3xl border border-stone-200 shadow-lg shadow-stone-200/50 overflow-hidden">
            <div className="bg-stone-900 text-white p-6 flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-[11px] uppercase tracking-wider text-amber-300 font-semibold">
                  Look di {outfit.ownerName} • {outfit.mode}
                  {outfit.occasion && outfit.occasion !== 'tutti'
                    ? ` · ${outfit.occasion}`
                    : ''}
                </p>
                <h1 className="text-xl font-semibold mt-1">{outfit.name}</h1>
                {outfit.explanation && (
                  <p className="text-xs text-stone-300 mt-1.5 max-w-xl">
                    {outfit.explanation}
                  </p>
                )}
              </div>
              <span className="px-3 py-1 rounded-full bg-amber-400/20 border border-amber-400/30 text-amber-300 text-sm font-bold">
                {outfit.score}%
              </span>
            </div>

            <div className="p-5 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5 bg-stone-50/70">
              {outfit.items.map(({ slot, garment }) => (
                <div
                  key={garment.id}
                  className="bg-white rounded-2xl border border-stone-200 overflow-hidden"
                >
                  <div className="aspect-[4/5] bg-stone-100 relative">
                    <img
                      src={garment.thumbUrl}
                      alt={garment.title}
                      onClick={() =>
                        setZoomed({ src: garment.imageUrl, title: garment.title })
                      }
                      title="Clicca per ingrandire"
                      className="w-full h-full object-cover cursor-zoom-in hover:scale-[1.03] transition-transform"
                    />
                    <div className="absolute bottom-2 left-2 flex gap-1">
                      {garment.colors.slice(0, 3).map((c, idx) => (
                        <span
                          key={`${c.hex}-${idx}`}
                          title={c.name}
                          style={{ backgroundColor: c.hex }}
                          className="w-3.5 h-3.5 rounded-full border border-white shadow-xs"
                        />
                      ))}
                    </div>
                  </div>
                  <div className="p-2.5">
                    <p className="text-xs font-semibold text-stone-900 truncate">
                      {garment.title}
                    </p>
                    <p className="text-[11px] text-stone-500 truncate">
                      {CATEGORY_LABELS[slot as keyof typeof CATEGORY_LABELS] || slot}
                      {garment.fabric ? ` • ${garment.fabric}` : ''}
                    </p>
                  </div>
                </div>
              ))}
            </div>

            <div className="p-4 border-t border-stone-200 bg-white flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setAvatar3DOpen(true)}
                  className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                >
                  <Box className="w-4 h-4" />
                  Vedi in 3D 360°
                </button>
                <button
                  type="button"
                  onClick={handleWhatsApp}
                  className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                >
                  <MessageCircle className="w-4 h-4" />
                  Invia su WhatsApp
                </button>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="px-3.5 py-2 rounded-xl border border-stone-200 hover:bg-stone-100 text-stone-800 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                >
                  {copied ? (
                    <Check className="w-4 h-4 text-emerald-600" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                  {copied ? 'Link copiato!' : 'Copia link'}
                </button>
                {'share' in navigator && (
                  <button
                    type="button"
                    onClick={handleNativeShare}
                    className="px-3.5 py-2 rounded-xl border border-stone-200 hover:bg-stone-100 text-stone-800 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                  >
                    <Share2 className="w-4 h-4" />
                    Condividi
                  </button>
                )}
              </div>

              <a
                href="/"
                className="text-xs font-medium text-amber-700 hover:underline"
              >
                Crea il tuo Guardaroba →
              </a>
            </div>
          </div>
        )}
      </div>

      {zoomed && (
        <ImageLightbox
          src={zoomed.src}
          title={zoomed.title}
          onClose={() => setZoomed(null)}
        />
      )}

      {avatar3DOpen && outfit && (
        <Avatar3DModal
          title={outfit.name}
          subtitle={`Look di ${outfit.ownerName}`}
          items={outfit.items}
          onClose={() => setAvatar3DOpen(false)}
        />
      )}
    </div>
  );
};
