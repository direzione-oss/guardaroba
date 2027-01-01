import React, { useState } from 'react';
import {
  X,
  User as UserIcon,
  Trash2,
  AlertTriangle,
  HardDrive,
  Save,
  Lock,
  Check,
} from 'lucide-react';
import { api } from '../api/client';
import type { User, UserUsage } from '../types';

interface AccountModalProps {
  user: User;
  usage: UserUsage;
  onClose: () => void;
  onUserUpdated: (user: User) => void;
  onAccountDeleted: () => void;
}

function splitFullName(full: string): { firstName: string; lastName: string } {
  const parts = (full || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return { firstName: parts[0] || '', lastName: '' };
  if (parts.length === 2) return { firstName: parts[0], lastName: parts[1] };
  return {
    firstName: parts.slice(0, -1).join(' '),
    lastName: parts[parts.length - 1],
  };
}

export const AccountModal: React.FC<AccountModalProps> = ({
  user,
  usage,
  onClose,
  onUserUpdated,
  onAccountDeleted,
}) => {
  const initial = splitFullName(user.name);
  const [firstName, setFirstName] = useState(initial.firstName);
  const [lastName, setLastName] = useState(initial.lastName);
  const [email, setEmail] = useState(user.email);

  const [showPwdSection, setShowPwdSection] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const pct = Math.min(
    100,
    Math.round((usage.garmentCount / Math.max(1, usage.maxGarments)) * 100)
  );

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError(null);
    setProfileMsg(null);

    const fullName = [firstName.trim(), lastName.trim()]
      .filter(Boolean)
      .join(' ');
    if (!fullName) {
      setProfileError('Inserisci almeno il nome');
      return;
    }

    if (showPwdSection && newPassword) {
      if (newPassword.length < 8) {
        setProfileError('La nuova password deve avere almeno 8 caratteri');
        return;
      }
      if (newPassword !== confirmPassword) {
        setProfileError('Le nuove password non coincidono');
        return;
      }
    }

    setSavingProfile(true);
    try {
      const res = await api.updateProfile({
        name: fullName,
        email: email.trim(),
        ...(showPwdSection && newPassword
          ? { currentPassword, newPassword }
          : {}),
      });
      onUserUpdated(res.user);
      setProfileMsg('Dati account aggiornati!');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setShowPwdSection(false);
    } catch (err) {
      setProfileError(
        (err as Error).message || 'Errore durante il salvataggio'
      );
    } finally {
      setSavingProfile(false);
    }
  };

  const handleDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeleteError(null);
    setDeleting(true);
    try {
      await api.deleteAccount(deletePassword);
      onAccountDeleted();
    } catch (err) {
      setDeleteError((err as Error).message || 'Impossibile eliminare l account');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-stone-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white w-full max-w-md max-h-[92vh] rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col">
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

        <div className="p-5 space-y-5 overflow-y-auto">
          {/* Form Dati Profilo */}
          <form onSubmit={handleSaveProfile} className="space-y-3.5">
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-medium text-stone-600 mb-1">
                  Nome
                </label>
                <input
                  type="text"
                  required
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  placeholder="Es. Gian Carlo"
                  className="w-full px-3 py-2 rounded-xl border border-stone-200 focus:border-stone-900 focus:outline-none text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-600 mb-1">
                  Cognome
                </label>
                <input
                  type="text"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  placeholder="Es. Serra"
                  className="w-full px-3 py-2 rounded-xl border border-stone-200 focus:border-stone-900 focus:outline-none text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-stone-600 mb-1">
                Email
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-stone-200 focus:border-stone-900 focus:outline-none text-sm"
              />
            </div>

            {/* Toggle cambio password */}
            <div>
              <button
                type="button"
                onClick={() => setShowPwdSection((v) => !v)}
                className="text-xs font-medium text-amber-700 hover:text-amber-900 flex items-center gap-1.5 cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" />
                {showPwdSection ? 'Annulla cambio password' : 'Cambia password'}
              </button>

              {showPwdSection && (
                <div className="mt-2.5 p-3 rounded-2xl bg-stone-50 border border-stone-200 space-y-2.5">
                  <input
                    type="password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Password attuale"
                    className="w-full px-3 py-2 rounded-xl border border-stone-200 bg-white text-xs"
                  />
                  <input
                    type="password"
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Nuova password (min. 8 caratteri)"
                    className="w-full px-3 py-2 rounded-xl border border-stone-200 bg-white text-xs"
                  />
                  <input
                    type="password"
                    minLength={8}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Conferma nuova password"
                    className="w-full px-3 py-2 rounded-xl border border-stone-200 bg-white text-xs"
                  />
                </div>
              )}
            </div>

            {profileError && (
              <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                {profileError}
              </div>
            )}

            {profileMsg && (
              <div className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2 flex items-center gap-1.5">
                <Check className="w-4 h-4" />
                {profileMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={savingProfile}
              className="w-full py-2.5 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              {savingProfile ? 'Salvataggio...' : 'Salva modifiche profilo'}
            </button>
          </form>

          {/* Quota capi */}
          <div className="space-y-2 border-t border-stone-200 pt-4">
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
                    Questa azione è irreversibile: elimina il tuo profilo, tutti
                    i capi, gli outfit salvati e tutte le immagini dal disco
                    della VPS.
                  </span>
                </div>

                <input
                  type="password"
                  required
                  value={deletePassword}
                  onChange={(e) => setDeletePassword(e.target.value)}
                  placeholder="Inserisci la tua password per confermare"
                  className="w-full px-3 py-2 rounded-xl border border-red-300 bg-white text-xs"
                />

                {deleteError && (
                  <p className="text-xs text-red-700">{deleteError}</p>
                )}

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmOpen(false);
                      setDeletePassword('');
                      setDeleteError(null);
                    }}
                    className="flex-1 py-2 rounded-xl bg-white border border-stone-200 text-xs text-stone-700 cursor-pointer"
                  >
                    Annulla
                  </button>
                  <button
                    type="submit"
                    disabled={deleting}
                    className="flex-1 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                  >
                    {deleting ? 'Eliminazione...' : 'Conferma eliminazione'}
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
