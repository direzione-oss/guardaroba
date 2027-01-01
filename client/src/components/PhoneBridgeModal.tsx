import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  X,
  Smartphone,
  Copy,
  Check,
  MessageCircle,
  RefreshCw,
  MapPin,
} from 'lucide-react';
import { api } from '../api/client';
import { DEFAULT_LOCATIONS } from '../types';

interface PhoneBridgeModalProps {
  defaultLocation?: string;
  publicBaseUrl?: string | null;
  onClose: () => void;
  onSyncGarments: () => void;
}

export const PhoneBridgeModal: React.FC<PhoneBridgeModalProps> = ({
  defaultLocation,
  publicBaseUrl,
  onClose,
  onSyncGarments,
}) => {
  const [uploadUrl, setUploadUrl] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [location, setLocation] = useState(
    defaultLocation && defaultLocation !== 'all'
      ? defaultLocation
      : 'Casa Bergamo'
  );
  const [ttlMinutes, setTtlMinutes] = useState(45);
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const createSession = async (targetLoc = location) => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.createMobileUploadSession(targetLoc.trim() || 'Casa');
      const base = (publicBaseUrl || window.location.origin).replace(/\/$/, '');
      const fullUrl = `${base}${res.uploadPath}`;
      setUploadUrl(fullUrl);
      setTtlMinutes(res.ttlMinutes);
      const qr = await QRCode.toDataURL(fullUrl, {
        width: 240,
        margin: 2,
        color: { dark: '#1c1917', light: '#ffffff' },
      });
      setQrDataUrl(qr);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    createSession();
    // Auto-sync ogni 6 secondi mentre il modale è aperto così vedi arrivare i capi dal telefono
    const interval = setInterval(() => {
      onSyncGarments();
    }, 6000);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleCopy = async () => {
    if (!uploadUrl) return;
    await navigator.clipboard.writeText(uploadUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSendToWhatsApp = () => {
    if (!uploadUrl) return;
    const text = `Apri questo link dal cellulare per scattare e caricare subito i capi nel tuo Guardaroba:\n${uploadUrl}`;
    window.open(
      `https://wa.me/?text=${encodeURIComponent(text)}`,
      '_blank',
      'noopener,noreferrer'
    );
  };

  return (
    <div className="fixed inset-0 z-50 bg-stone-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white w-full max-w-md rounded-3xl shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-stone-200">
          <div className="flex items-center gap-2">
            <Smartphone className="w-5 h-5 text-amber-600" />
            <h2 className="text-base font-semibold text-stone-900">
              Carica foto dal cellulare
            </h2>
          </div>
          <button
            onClick={() => {
              onSyncGarments();
              onClose();
            }}
            className="p-2 rounded-full hover:bg-stone-100 text-stone-500 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 text-center space-y-4">
          <p className="text-xs text-stone-600">
            Inquadra il QR Code con la fotocamera del telefono (oppure invialo a
            te stesso su WhatsApp): potrai scattare e caricare foto in raffica
            senza rifare il login.
          </p>

          <div className="flex items-center gap-2 bg-stone-50 p-2 rounded-2xl border border-stone-200 text-left">
            <MapPin className="w-4 h-4 text-amber-600 shrink-0 ml-1" />
            <input
              list="qr-locations"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="Luogo (es. Casa Bergamo, Casa al mare)"
              className="flex-1 bg-transparent text-xs text-stone-800 focus:outline-none"
            />
            <datalist id="qr-locations">
              {DEFAULT_LOCATIONS.map((loc) => (
                <option key={loc} value={loc} />
              ))}
            </datalist>
            <button
              type="button"
              onClick={() => createSession(location)}
              className="px-2.5 py-1 rounded-xl bg-stone-900 text-white text-[11px] font-medium cursor-pointer shrink-0"
            >
              Applica
            </button>
          </div>

          {loading && (
            <div className="h-60 flex items-center justify-center text-xs text-stone-400">
              Generazione QR sicuro...
            </div>
          )}

          {error && (
            <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl p-3">
              {error}
            </div>
          )}

          {!loading && qrDataUrl && (
            <div className="inline-block p-3 bg-white rounded-2xl border border-stone-200 shadow-xs">
              <img
                src={qrDataUrl}
                alt="QR Code caricamento mobile"
                className="w-52 h-52"
              />
            </div>
          )}

          <p className="text-[11px] text-stone-400">
            Link valido per {ttlMinutes} minuti • I nuovi capi appaiono qui in automatico
          </p>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleSendToWhatsApp}
              disabled={!uploadUrl}
              className="py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <MessageCircle className="w-4 h-4" />
              Invia su WhatsApp
            </button>
            <button
              type="button"
              onClick={handleCopy}
              disabled={!uploadUrl}
              className="py-2.5 px-3 rounded-xl border border-stone-200 hover:bg-stone-100 text-stone-800 text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {copied ? (
                <Check className="w-4 h-4 text-emerald-600" />
              ) : (
                <Copy className="w-4 h-4" />
              )}
              {copied ? 'Copiato!' : 'Copia link'}
            </button>
          </div>

          <button
            type="button"
            onClick={onSyncGarments}
            className="w-full py-2 rounded-xl text-xs text-stone-500 hover:text-stone-900 flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Aggiorna guardaroba ora
          </button>
        </div>
      </div>
    </div>
  );
};
