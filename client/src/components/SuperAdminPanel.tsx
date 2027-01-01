import React, { useEffect, useState } from 'react';
import {
  Shield,
  Users,
  Smartphone,
  Share2,
  Sliders,
  RefreshCw,
  LogOut,
  Ban,
  CheckCircle2,
  Trash2,
  Link2Off,
  Save,
  ExternalLink,
  Cpu,
  MapPin,
  UserMinus,
} from 'lucide-react';
import { api } from '../api/client';
import type { AdminOverview } from '../types';

export const SuperAdminPanel: React.FC = () => {
  const [data, setData] = useState<AdminOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Stato form connessioni & accessi
  const [registrationsEnabled, setRegistrationsEnabled] = useState(true);
  const [inviteCode, setInviteCode] = useState('');
  const [maxGarmentsPerUser, setMaxGarmentsPerUser] = useState(500);
  const [aiVisionEndpoint, setAiVisionEndpoint] = useState('');
  const [aiVisionModel, setAiVisionModel] = useState('');
  const [newAiApiKey, setNewAiApiKey] = useState('');
  const [bgRemovalUrl, setBgRemovalUrl] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2800);
  };

  const loadOverview = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.adminOverview();
      setData(res);
      setRegistrationsEnabled(res.settings.registrationsEnabled);
      setInviteCode(res.settings.inviteCode);
      setMaxGarmentsPerUser(res.settings.maxGarmentsPerUser);
      setAiVisionEndpoint(res.settings.aiVisionEndpoint);
      setAiVisionModel(res.settings.aiVisionModel);
      setBgRemovalUrl(res.settings.bgRemovalUrl);
    } catch (err) {
      setError((err as Error).message || 'Impossibile caricare il pannello SuperAdmin');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOverview();
  }, []);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await api.adminUpdateSettings({
        registrationsEnabled,
        inviteCode,
        maxGarmentsPerUser: Number(maxGarmentsPerUser),
        aiVisionEndpoint,
        aiVisionModel,
        ...(newAiApiKey.trim() ? { aiVisionApiKey: newAiApiKey.trim() } : {}),
        bgRemovalUrl,
      });
      setNewAiApiKey('');
      await loadOverview();
      showToast('Impostazioni e connessioni aggiornate live!');
    } catch (err) {
      showToast((err as Error).message);
    } finally {
      setSavingSettings(false);
    }
  };

  const handleRevokeUserSessions = async (userId: string, email: string) => {
    await api.adminUpdateUser(userId, { revokeSessions: true });
    await loadOverview();
    showToast(`Sessioni revocate per ${email}`);
  };

  const handleToggleUserActive = async (
    userId: string,
    email: string,
    currentActive: boolean
  ) => {
    await api.adminUpdateUser(userId, { isActive: !currentActive });
    await loadOverview();
    showToast(
      currentActive ? `Account ${email} sospeso` : `Account ${email} riattivato`
    );
  };

  const handleDeleteUser = async (userId: string, email: string) => {
    if (
      !window.confirm(
        `Eliminare definitivamente l'utente ${email}, tutti i suoi capi e le foto su disco?`
      )
    ) {
      return;
    }
    await api.adminDeleteUser(userId);
    await loadOverview();
    showToast(`Utente ${email} eliminato`);
  };

  const handleRevokeMobile = async (token: string) => {
    await api.adminRevokeMobileSession(token);
    await loadOverview();
    showToast('Connessione QR mobile revocata');
  };

  const handleRevokeShare = async (outfitId: string) => {
    await api.adminRevokeSharedOutfit(outfitId);
    await loadOverview();
    showToast('Link condiviso revocato');
  };

  const handleDisconnectMember = async (
    shareId: string,
    userId: string,
    email: string
  ) => {
    await api.adminDisconnectLocationMember(shareId, userId);
    await loadOverview();
    showToast(`${email} scollegato dall'ambiente`);
  };

  const handleRevokeLocationShare = async (shareId: string) => {
    await api.adminRevokeLocationShare(shareId);
    await loadOverview();
    showToast('Invito condivisione ambienti revocato');
  };

  if (loading && !data) {
    return (
      <div className="bg-white rounded-3xl border border-stone-200 p-10 text-center text-sm text-stone-500">
        Caricamento console SuperAdmin...
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-red-50 border border-red-200 rounded-3xl p-6 text-sm text-red-700">
        {error}
      </div>
    );
  }

  if (!data) return null;

  return (
    <div className="space-y-6">
      {toast && (
        <div className="fixed bottom-20 sm:bottom-6 right-4 z-50 bg-stone-900 text-white text-xs px-4 py-2.5 rounded-xl shadow-lg">
          {toast}
        </div>
      )}

      {/* Header SuperAdmin */}
      <div className="bg-stone-900 text-white rounded-3xl p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-amber-500/20 border border-amber-400/30 text-amber-300 flex items-center justify-center">
            <Shield className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-lg font-semibold">Console SuperAdmin</h1>
            <p className="text-xs text-stone-300">
              Gestione utenti, sessioni attive, connessioni QR/condivisioni e API AI
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={loadOverview}
          className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Aggiorna
        </button>
      </div>

      {/* KPI */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: 'Utenti totali', val: data.stats.totalUsers },
          { label: 'Utenti attivi', val: data.stats.activeUsers },
          { label: 'Capi su VPS', val: data.stats.totalGarments },
          { label: 'Outfit salvati', val: data.stats.totalOutfits },
          { label: 'QR Mobile attivi', val: data.stats.activeMobileSessions },
          { label: 'Link condivisi', val: data.stats.activeSharedLinks },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="bg-white rounded-2xl border border-stone-200 p-3.5"
          >
            <p className="text-[11px] text-stone-500">{kpi.label}</p>
            <p className="text-2xl font-bold text-stone-900 mt-1">{kpi.val}</p>
          </div>
        ))}
      </div>

      {/* Utenti & Gestione Sessioni */}
      <section className="bg-white rounded-3xl border border-stone-200 overflow-hidden">
        <div className="px-5 py-4 border-b border-stone-200 flex items-center gap-2">
          <Users className="w-4 h-4 text-amber-600" />
          <h2 className="text-sm font-semibold text-stone-900">
            Utenti e Sessioni ({data.users.length})
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-stone-50 text-stone-500 border-b border-stone-200">
              <tr>
                <th className="px-4 py-3 font-medium">Utente</th>
                <th className="px-4 py-3 font-medium">Stato</th>
                <th className="px-4 py-3 font-medium">Capi / Outfit</th>
                <th className="px-4 py-3 font-medium">Ultimo accesso</th>
                <th className="px-4 py-3 font-medium text-right">Azioni connessione</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {data.users.map((u) => (
                <tr key={u.id} className="hover:bg-stone-50/70">
                  <td className="px-4 py-3">
                    <div className="font-semibold text-stone-900 flex items-center gap-1.5">
                      {u.name || u.email.split('@')[0]}
                      {u.isSuperAdmin && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-bold">
                          SUPERADMIN
                        </span>
                      )}
                    </div>
                    <div className="text-stone-500">{u.email}</div>
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium ${
                        u.isActive
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-red-50 text-red-700'
                      }`}
                    >
                      {u.isActive ? 'Attivo' : 'Sospeso'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-stone-700">
                    {u.garmentCount} capi • {u.outfitCount} outfit
                  </td>
                  <td className="px-4 py-3 text-stone-500">
                    {u.lastLoginAt
                      ? new Date(u.lastLoginAt).toLocaleString('it-IT')
                      : 'Mai'}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleRevokeUserSessions(u.id, u.email)}
                        title="Disconnetti tutte le sessioni attive"
                        className="px-2.5 py-1.5 rounded-lg border border-stone-200 hover:bg-stone-100 text-stone-700 flex items-center gap-1 cursor-pointer"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        Disconnetti
                      </button>
                      {!u.isSuperAdmin && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              handleToggleUserActive(u.id, u.email, u.isActive)
                            }
                            className={`px-2.5 py-1.5 rounded-lg border flex items-center gap-1 cursor-pointer ${
                              u.isActive
                                ? 'border-amber-200 text-amber-800 hover:bg-amber-50'
                                : 'border-emerald-200 text-emerald-800 hover:bg-emerald-50'
                            }`}
                          >
                            {u.isActive ? (
                              <>
                                <Ban className="w-3.5 h-3.5" /> Sospendi
                              </>
                            ) : (
                              <>
                                <CheckCircle2 className="w-3.5 h-3.5" /> Riattiva
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteUser(u.id, u.email)}
                            title="Elimina account e foto"
                            className="p-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Ambienti e Account Collegati */}
      <section className="bg-white rounded-3xl border border-stone-200 overflow-hidden">
        <div className="px-5 py-4 border-b border-stone-200 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <MapPin className="w-4 h-4 text-amber-600" />
            <h2 className="text-sm font-semibold text-stone-900">
              Ambienti & Account Collegati ({data.locationsOverview?.length || 0})
            </h2>
          </div>
          <span className="text-xs text-stone-500">
            {data.stats.activeLocationShares || 0} inviti famiglia attivi
          </span>
        </div>

        <div className="p-4 space-y-3">
          {!data.locationsOverview || data.locationsOverview.length === 0 ? (
            <p className="text-xs text-stone-400 text-center py-4">
              Nessun ambiente registrato al momento.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {data.locationsOverview.map((loc) => (
                <div
                  key={`${loc.ownerId}-${loc.locationName}`}
                  className="rounded-2xl border border-stone-200 bg-stone-50/60 p-3.5 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-stone-900 flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-amber-600" />
                        {loc.locationName}
                      </p>
                      <p className="text-[11px] text-stone-500">
                        Proprietario:{' '}
                        <strong className="text-stone-800">
                          {loc.ownerName}
                        </strong>{' '}
                        ({loc.ownerEmail})
                      </p>
                    </div>
                    <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-white border border-stone-200 text-stone-700 shrink-0">
                      {loc.garmentCount} capi
                    </span>
                  </div>

                  <div className="pt-2 border-t border-stone-200/70">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-stone-500 mb-1.5">
                      Account collegati ({loc.connectedAccounts.length})
                    </p>
                    {loc.connectedAccounts.length === 0 ? (
                      <p className="text-[11px] text-stone-400">
                        Solo proprietario (non condiviso)
                      </p>
                    ) : (
                      <div className="space-y-1.5">
                        {loc.connectedAccounts.map((acc) => (
                          <div
                            key={`${acc.shareId}-${acc.userId}`}
                            className="flex items-center justify-between gap-2 bg-white px-2.5 py-1.5 rounded-xl border border-stone-200 text-xs"
                          >
                            <div className="min-w-0">
                              <span className="font-medium text-stone-900">
                                {acc.userName}
                              </span>{' '}
                              <span className="text-stone-500 text-[11px]">
                                ({acc.userEmail})
                              </span>
                              <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 font-medium">
                                {acc.permission === 'edit'
                                  ? 'Collaborativo'
                                  : 'Sola lettura'}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                handleDisconnectMember(
                                  acc.shareId,
                                  acc.userId,
                                  acc.userEmail
                                )
                              }
                              title="Scollega questo account dall'ambiente"
                              className="p-1 rounded-lg text-stone-400 hover:text-red-600 hover:bg-red-50 cursor-pointer shrink-0"
                            >
                              <UserMinus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {data.locationShares && data.locationShares.length > 0 && (
            <div className="pt-3 border-t border-stone-200 space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                Link invito famiglia attivi ({data.locationShares.length})
              </p>
              {data.locationShares.map((sh) => (
                <div
                  key={sh.id}
                  className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-white border border-stone-200 text-xs"
                >
                  <div>
                    <span className="font-semibold text-stone-900">
                      {sh.label}
                    </span>{' '}
                    <span className="text-stone-500">
                      di {sh.ownerName} • Ambienti:{' '}
                      <strong>{sh.locations.join(', ')}</strong> •{' '}
                      {sh.members.length} collegati
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRevokeLocationShare(sh.id)}
                    className="px-2.5 py-1 rounded-lg bg-red-50 text-red-700 hover:bg-red-100 text-[11px] font-medium cursor-pointer"
                  >
                    Revoca invito
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Griglia 2 colonne: Sessioni QR Mobile + Link Condivisi */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="bg-white rounded-3xl border border-stone-200 overflow-hidden">
          <div className="px-5 py-4 border-b border-stone-200 flex items-center gap-2">
            <Smartphone className="w-4 h-4 text-amber-600" />
            <h2 className="text-sm font-semibold text-stone-900">
              Connessioni QR Mobile attive ({data.mobileSessions.length})
            </h2>
          </div>
          <div className="p-4 space-y-2">
            {data.mobileSessions.length === 0 ? (
              <p className="text-xs text-stone-400 text-center py-4">
                Nessuna sessione QR cellulare attiva al momento.
              </p>
            ) : (
              data.mobileSessions.map((s) => (
                <div
                  key={s.token}
                  className="flex items-center justify-between gap-2 p-3 rounded-2xl bg-stone-50 border border-stone-200 text-xs"
                >
                  <div>
                    <p className="font-medium text-stone-900">{s.userEmail}</p>
                    <p className="text-[11px] text-stone-500">
                      Token {s.tokenPreview} • Scade:{' '}
                      {new Date(s.expiresAt).toLocaleTimeString('it-IT')}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRevokeMobile(s.token)}
                    className="px-2.5 py-1.5 rounded-xl bg-red-50 text-red-700 hover:bg-red-100 font-medium cursor-pointer"
                  >
                    Revoca
                  </button>
                </div>
              ))
            )}
          </div>
        </section>

        <section className="bg-white rounded-3xl border border-stone-200 overflow-hidden">
          <div className="px-5 py-4 border-b border-stone-200 flex items-center gap-2">
            <Share2 className="w-4 h-4 text-amber-600" />
            <h2 className="text-sm font-semibold text-stone-900">
              Link Outfit Condivisi ({data.sharedOutfits.length})
            </h2>
          </div>
          <div className="p-4 space-y-2">
            {data.sharedOutfits.length === 0 ? (
              <p className="text-xs text-stone-400 text-center py-4">
                Nessun outfit attualmente condiviso tramite link pubblico.
              </p>
            ) : (
              data.sharedOutfits.map((o) => (
                <div
                  key={o.id}
                  className="flex items-center justify-between gap-2 p-3 rounded-2xl bg-stone-50 border border-stone-200 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-stone-900 truncate">
                      {o.name}
                    </p>
                    <p className="text-[11px] text-stone-500 truncate">
                      {o.ownerEmail} • {o.mode}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <a
                      href={o.sharePath}
                      target="_blank"
                      rel="noreferrer"
                      className="p-1.5 rounded-lg border border-stone-200 bg-white text-stone-600 hover:text-stone-900"
                      title="Apri link pubblico"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                    <button
                      type="button"
                      onClick={() => handleRevokeShare(o.id)}
                      className="px-2.5 py-1.5 rounded-xl bg-red-50 text-red-700 hover:bg-red-100 font-medium flex items-center gap-1 cursor-pointer"
                    >
                      <Link2Off className="w-3.5 h-3.5" />
                      Revoca
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Impostazioni Accesso & Connessioni Esterne (AI Vision / BG Removal) */}
      <form
        onSubmit={handleSaveSettings}
        className="bg-white rounded-3xl border border-stone-200 overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-stone-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sliders className="w-4 h-4 text-amber-600" />
            <h2 className="text-sm font-semibold text-stone-900">
              Impostazioni Accesso & Connessioni API
            </h2>
          </div>
          <span
            className={`text-[11px] px-2.5 py-1 rounded-full font-medium flex items-center gap-1 ${
              data.settings.hasAiVisionApiKey
                ? 'bg-emerald-50 text-emerald-700'
                : 'bg-stone-100 text-stone-500'
            }`}
          >
            <Cpu className="w-3.5 h-3.5" />
            AI Vision: {data.settings.hasAiVisionApiKey ? 'Connessa' : 'Non configurata'}
          </span>
        </div>

        <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <label className="flex items-center gap-2.5 p-3 rounded-2xl bg-stone-50 border border-stone-200 cursor-pointer md:col-span-2">
            <input
              type="checkbox"
              checked={registrationsEnabled}
              onChange={(e) => setRegistrationsEnabled(e.target.checked)}
              className="accent-stone-900 w-4 h-4"
            />
            <div>
              <span className="font-semibold text-stone-900 block">
                Consenti nuove registrazioni
              </span>
              <span className="text-stone-500">
                Disattivalo per chiudere l&apos;app a nuovi utenti esterni.
              </span>
            </div>
          </label>

          <div>
            <label className="block font-medium text-stone-600 mb-1">
              Codice Invito (lascia vuoto per accesso libero)
            </label>
            <input
              type="text"
              value={inviteCode}
              onChange={(e) => setInviteCode(e.target.value)}
              placeholder="Es. AMICI2027"
              className="w-full px-3 py-2 rounded-xl border border-stone-200 text-sm"
            />
          </div>

          <div>
            <label className="block font-medium text-stone-600 mb-1">
              Quota massima capi per utente
            </label>
            <input
              type="number"
              min={10}
              max={50000}
              value={maxGarmentsPerUser}
              onChange={(e) => setMaxGarmentsPerUser(Number(e.target.value))}
              className="w-full px-3 py-2 rounded-xl border border-stone-200 text-sm"
            />
          </div>

          <div>
            <label className="block font-medium text-stone-600 mb-1">
              Endpoint AI Vision (OpenAI / Gemini compatible)
            </label>
            <input
              type="url"
              value={aiVisionEndpoint}
              onChange={(e) => setAiVisionEndpoint(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-stone-200 text-sm"
            />
          </div>

          <div>
            <label className="block font-medium text-stone-600 mb-1">
              Modello AI Vision
            </label>
            <input
              type="text"
              value={aiVisionModel}
              onChange={(e) => setAiVisionModel(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-stone-200 text-sm"
            />
          </div>

          <div>
            <label className="block font-medium text-stone-600 mb-1">
              Nuova API Key AI (lascia vuoto per mantenere quella attuale)
            </label>
            <input
              type="password"
              value={newAiApiKey}
              onChange={(e) => setNewAiApiKey(e.target.value)}
              placeholder={
                data.settings.hasAiVisionApiKey
                  ? '•••••••• (già configurata)'
                  : 'Incolla API key'
              }
              className="w-full px-3 py-2 rounded-xl border border-stone-200 text-sm"
            />
          </div>

          <div>
            <label className="block font-medium text-stone-600 mb-1">
              URL Servizio Rimozione Sfondo (opzionale, es. rembg)
            </label>
            <input
              type="url"
              value={bgRemovalUrl}
              onChange={(e) => setBgRemovalUrl(e.target.value)}
              placeholder="http://rembg:5000/api/remove"
              className="w-full px-3 py-2 rounded-xl border border-stone-200 text-sm"
            />
          </div>
        </div>

        <div className="px-5 py-3.5 bg-stone-50 border-t border-stone-200 flex justify-end">
          <button
            type="submit"
            disabled={savingSettings}
            className="px-5 py-2.5 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            {savingSettings ? 'Salvataggio...' : 'Salva connessioni e impostazioni'}
          </button>
        </div>
      </form>
    </div>
  );
};
