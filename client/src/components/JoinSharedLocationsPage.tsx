import React, { useEffect, useState } from 'react';
import {
  Shirt,
  Users,
  MapPin,
  ArrowRight,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { api } from '../api/client';
import type { User } from '../types';

interface JoinSharedLocationsPageProps {
  token: string;
}

export const JoinSharedLocationsPage: React.FC<JoinSharedLocationsPageProps> = ({
  token,
}) => {
  const [invite, setInvite] = useState<{
    ownerName: string;
    label: string;
    locations: string[];
    permission: 'view' | 'edit';
  } | null>(null);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [mode, setMode] = useState<'register' | 'login'>('register');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    Promise.all([
      api.getLocationShareInvite(token).then((r) => setInvite(r.invite)),
      api
        .me()
        .then((r) => setCurrentUser(r.user))
        .catch(() => setCurrentUser(null)),
    ])
      .catch((err) =>
        setError((err as Error).message || 'Invito non valido o revocato')
      )
      .finally(() => setChecking(false));
  }, [token]);

  const handleAcceptLoggedIn = async () => {
    setSubmitting(true);
    setError(null);
    try {
      await api.acceptLocationShareInvite(token);
      window.location.href = '/';
    } catch (err) {
      setError((err as Error).message);
      setSubmitting(false);
    }
  };

  const handleAuthAndJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      if (mode === 'register') {
        await api.register(email, password, name, '', token);
      } else {
        await api.login(email, password);
        await api.acceptLocationShareInvite(token);
      }
      window.location.href = '/';
    } catch (err) {
      setError((err as Error).message || 'Errore di accesso');
      setSubmitting(false);
    }
  };

  if (checking) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-stone-50 text-sm text-stone-500">
        Verifica invito Guardaroba...
      </div>
    );
  }

  if (!invite) {
    return (
      <div className="min-h-screen bg-stone-50 flex items-center justify-center p-4">
        <div className="bg-white rounded-3xl border border-stone-200 p-8 max-w-md w-full text-center space-y-3">
          <AlertCircle className="w-10 h-10 text-red-500 mx-auto" />
          <h1 className="text-base font-semibold text-stone-900">
            {error || 'Link di invito non valido'}
          </h1>
          <a
            href="/"
            className="inline-block px-4 py-2.5 rounded-xl bg-stone-900 text-white text-xs font-medium"
          >
            Vai a Guardaroba
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-stone-100 via-stone-50 to-amber-50/40 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-3xl shadow-xl border border-stone-200 overflow-hidden">
        <div className="bg-stone-900 text-white p-6">
          <div className="inline-flex items-center gap-2 text-amber-300 text-xs font-semibold">
            <Users className="w-4 h-4" />
            Invito Famiglia • Guardaroba
          </div>
          <h1 className="text-xl font-semibold mt-2">
            {invite.ownerName} ha condiviso con te i suoi ambienti
          </h1>
          <div className="flex flex-wrap gap-1.5 mt-3">
            {invite.locations.map((loc) => (
              <span
                key={loc}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/15 text-xs font-medium"
              >
                <MapPin className="w-3 h-3 text-amber-300" />
                {loc}
              </span>
            ))}
          </div>
          <p className="text-xs text-stone-300 mt-3">
            Avrai il tuo guardaroba personale privato, potrai creare i tuoi
            ambienti e vedere quelli condivisi da {invite.ownerName}.
          </p>
        </div>

        <div className="p-6">
          {currentUser ? (
            <div className="space-y-4 text-center">
              <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center justify-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                Accesso effettuato come{' '}
                <strong>{currentUser.name || currentUser.email}</strong>
              </div>
              {error && (
                <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl p-3">
                  {error}
                </div>
              )}
              <button
                type="button"
                disabled={submitting}
                onClick={handleAcceptLoggedIn}
                className="w-full py-3 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
              >
                {submitting
                  ? 'Collegamento...'
                  : 'Accetta invito ed entra negli ambienti'}
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-2 bg-stone-100 p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => setMode('register')}
                  className={`py-2 text-xs font-medium rounded-lg cursor-pointer ${
                    mode === 'register'
                      ? 'bg-white text-stone-900 shadow-xs'
                      : 'text-stone-500'
                  }`}
                >
                  Crea il tuo account
                </button>
                <button
                  type="button"
                  onClick={() => setMode('login')}
                  className={`py-2 text-xs font-medium rounded-lg cursor-pointer ${
                    mode === 'login'
                      ? 'bg-white text-stone-900 shadow-xs'
                      : 'text-stone-500'
                  }`}
                >
                  Ho già un account
                </button>
              </div>

              <form onSubmit={handleAuthAndJoin} className="space-y-3">
                {mode === 'register' && (
                  <div>
                    <label className="block text-xs font-medium text-stone-600 mb-1">
                      Il tuo Nome
                    </label>
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Es. Laura, Luca..."
                      className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 text-sm"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-stone-600 mb-1">
                    Email
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="tua@email.it"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-stone-600 mb-1">
                    Password
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Almeno 8 caratteri"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 text-sm"
                  />
                </div>

                {error && (
                  <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                >
                  <Shirt className="w-4 h-4 text-amber-300" />
                  {submitting
                    ? 'Attendere...'
                    : mode === 'register'
                      ? 'Registrati e accedi agli ambienti'
                      : 'Accedi e collega gli ambienti'}
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
