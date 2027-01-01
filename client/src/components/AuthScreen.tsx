import React, { useState } from 'react';
import { Shirt, Lock, Mail, User as UserIcon, ArrowRight, KeyRound } from 'lucide-react';
import { api } from '../api/client';
import type { User, UserUsage } from '../types';

interface AuthScreenProps {
  inviteRequired: boolean;
  onSuccess: (user: User, usage: UserUsage) => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  inviteRequired,
  onSuccess,
}) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res =
        mode === 'login'
          ? await api.login(email, password)
          : await api.register(email, password, name, inviteCode);
      onSuccess(res.user, res.usage);
    } catch (err) {
      setError((err as Error).message || 'Errore di autenticazione');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-stone-100 via-stone-50 to-amber-50/40 p-4">
      <div className="w-full max-w-md bg-white rounded-3xl shadow-xl shadow-stone-200/70 border border-stone-200/80 overflow-hidden">
        <div className="bg-stone-900 text-stone-50 px-7 py-8">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-amber-500/20 border border-amber-400/30 text-amber-300 mb-4">
            <Shirt className="w-6 h-6" />
          </div>
          <h1 className="text-2xl font-semibold tracking-tight">Guardaroba</h1>
          <p className="text-sm text-stone-300 mt-1">
            Cataloga i tuoi capi, crea abbinamenti armonici o editoriali e condividi i tuoi look.
          </p>
        </div>

        <div className="p-7">
          <div className="grid grid-cols-2 bg-stone-100 p-1 rounded-xl mb-6">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`py-2 text-sm font-medium rounded-lg transition cursor-pointer ${
                mode === 'login'
                  ? 'bg-white text-stone-900 shadow-sm'
                  : 'text-stone-500 hover:text-stone-800'
              }`}
            >
              Accedi
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className={`py-2 text-sm font-medium rounded-lg transition cursor-pointer ${
                mode === 'register'
                  ? 'bg-white text-stone-900 shadow-sm'
                  : 'text-stone-500 hover:text-stone-800'
              }`}
            >
              Nuovo account
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <>
                <div>
                  <label className="block text-xs font-medium text-stone-600 mb-1.5">
                    Nome
                  </label>
                  <div className="relative">
                    <UserIcon className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Es. Marco"
                      className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-stone-200 focus:border-stone-900 focus:outline-none text-sm"
                    />
                  </div>
                </div>

                {inviteRequired && (
                  <div>
                    <label className="block text-xs font-medium text-stone-600 mb-1.5">
                      Codice invito *
                    </label>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-amber-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        required
                        value={inviteCode}
                        onChange={(e) => setInviteCode(e.target.value)}
                        placeholder="Inserisci il codice invito"
                        className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-amber-300 bg-amber-50/40 focus:border-stone-900 focus:outline-none text-sm"
                      />
                    </div>
                  </div>
                )}
              </>
            )}

            <div>
              <label className="block text-xs font-medium text-stone-600 mb-1.5">
                Email
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nome@esempio.it"
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-stone-200 focus:border-stone-900 focus:outline-none text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-stone-600 mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Almeno 8 caratteri"
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-stone-200 focus:border-stone-900 focus:outline-none text-sm"
                />
              </div>
            </div>

            {error && (
              <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-stone-900 hover:bg-stone-800 disabled:opacity-50 text-white font-medium py-3 rounded-xl text-sm flex items-center justify-center gap-2 transition cursor-pointer"
            >
              {loading
                ? 'Attendere...'
                : mode === 'login'
                  ? 'Entra nel Guardaroba'
                  : 'Crea Account'}
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <p className="text-[11px] text-stone-400 text-center mt-5">
            Multi-utente self-hosted • Ogni guardaroba è privato e isolato
          </p>
        </div>
      </div>
    </div>
  );
};
