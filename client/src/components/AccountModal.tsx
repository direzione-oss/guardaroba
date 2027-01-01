import React, { useState } from 'react';
import { X, User as UserIcon, Trash2, AlertTriangle, HardDrive } from 'lucide-react';
import { api } from '../api/client';
import type { User, UserUsage } from '../types';

interface AccountModalProps {
  user: User;
  usage: UserUsage;
  onClose: () => void;
  onAccountDeleted: () => void;
}

export const AccountModal: React.FC<AccountModalProps> = ({
  user,
  usage,
  onClose,
  onAccountDeleted,
}) => {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pct = Math.min(
    100,
    Math.round((usage.garmentCount / Math.max(1, usage.maxGarments)) * 100)
  );

  const handleDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await api.deleteAccount(password);
      onAccountDeleted();
    } catch (err) {
      setError((err as Error).message || 'Impossibile eliminare l account');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-stone-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white w-full max-w-md rounded-3xl shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-stone-200">
          <div className="flex items-center gap-2">
            <UserIcon className="w-5 h-5 text-stone-700" />
            <h2 className="text-base font-semibold text-stone-900">
              Il tuo Account
            </h2>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-full hover:bg-stone-100 text-stone-500 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          <div className="bg-stone-50 rounded-2xl p-4 border border-stone-200 space-y-1">
            <p className="text-sm font-semibold text-stone-900">
              {user.name || 'Utente'}
            </p>
            <p className="text-xs text-stone-500">{user.email}</p>
          </div>

          {/* Quota capi */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-stone-700 flex items-center gap-1.5">
                <HardDrive className="w-4 h-4 text-amber-600" />
                Quota Guardaroba
              </span>
              <span className="font-semibold text-stone-900">
                {usage.garmentCount} / {usage.maxGarments} capi
              </span>
            </div>
            <div className="h-2.5 bg-stone-100 rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${
                  pct > 85 ? 'bg-red-500' : 'bg-stone-900'
                }`}
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>

          {/* Zona pericolosa: cancellazione account + pulizia file su disco */}
          <div className="border-t border-stone-200 pt-4">
            {!confirmOpen ? (
              <button
                type="button"
                onClick={() => setConfirmOpen(true)}
                className="w-full py-2.5 px-3 rounded-xl border border-red-200 text-red-700 hover:bg-red-50 text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                Elimina account e tutte le foto
              </button>
            ) : (
              <form
                onSubmit={handleDelete}
                className="bg-red-50 border border-red-200 rounded-2xl p-4 space-y-3"
              >
                <div className="flex items-start gap-2 text-xs text-red-800">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    Questa azione è irreversibile: elimina il tuo profilo, tutti i
                    capi, gli outfit salvati e tutte le immagini dal disco della
                    VPS.
                  </span>
                </div>

                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Inserisci la tua password per confermare"
                  className="w-full px-3 py-2 rounded-xl border border-red-300 bg-white text-xs"
                />

                {error && <p className="text-xs text-red-700">{error}</p>}

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmOpen(false);
                      setPassword('');
                      setError(null);
                    }}
                    className="flex-1 py-2 rounded-xl bg-white border border-stone-200 text-xs text-stone-700 cursor-pointer"
                  >
                    Annulla
                  </button>
                  <button
                    type="submit"
                    disabled={loading}
                    className="flex-1 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                  >
                    {loading ? 'Eliminazione...' : 'Conferma eliminazione'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
