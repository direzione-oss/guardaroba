import React, { useEffect, useState } from 'react';
import {
  Shirt,
  Sparkles,
  Calendar,
  LogOut,
  Plus,
  Smartphone,
  User as UserIcon,
  Shield,
  Home,
  MapPin,
} from 'lucide-react';
import { api } from './api/client';
import { AccountModal } from './components/AccountModal';
import { AuthScreen } from './components/AuthScreen';
import { CaptureModal } from './components/CaptureModal';
import { GarmentDetailModal } from './components/GarmentDetailModal';
import { JoinSharedLocationsPage } from './components/JoinSharedLocationsPage';
import {
  LocationsHome,
  type SavedLocationMeta,
  type SharedWithMeLocation,
} from './components/LocationsHome';
import { MobileUploadPage } from './components/MobileUploadPage';
import { OutfitStudio } from './components/OutfitStudio';
import { PhoneBridgeModal } from './components/PhoneBridgeModal';
import { SharedLocationWardrobeView } from './components/SharedLocationWardrobeView';
import { SharedOutfitPage } from './components/SharedOutfitPage';
import {
  ShareLocationsModal,
  type MyLocationShare,
} from './components/ShareLocationsModal';
import { SuperAdminPanel } from './components/SuperAdminPanel';
import { WardrobeGrid } from './components/WardrobeGrid';
import { WeeklyCalendar } from './components/WeeklyCalendar';
import { DEFAULT_LOCATIONS, type Garment, type SavedOutfit, type User, type UserUsage } from './types';

type TabId = 'home' | 'wardrobe' | 'studio' | 'calendar' | 'admin';

export function App() {
  const pathname = window.location.pathname;
  const shareMatch = pathname.match(/^\/share\/([^/]+)$/);
  if (shareMatch) {
    return <SharedOutfitPage token={decodeURIComponent(shareMatch[1])} />;
  }
  const mobileUploadMatch = pathname.match(/^\/mobile-upload\/([^/]+)$/);
  if (mobileUploadMatch) {
    return <MobileUploadPage token={decodeURIComponent(mobileUploadMatch[1])} />;
  }
  const joinMatch = pathname.match(/^\/join\/([^/]+)$/);
  if (joinMatch) {
    return <JoinSharedLocationsPage token={decodeURIComponent(joinMatch[1])} />;
  }

  return <AuthenticatedApp />;
}

function AuthenticatedApp() {
  const [user, setUser] = useState<User | null>(null);
  const [usage, setUsage] = useState<UserUsage>({
    garmentCount: 0,
    maxGarments: 500,
  });
  const [authChecked, setAuthChecked] = useState(false);
  const [tab, setTab] = useState<TabId>('home');
  const [activeLocation, setActiveLocation] = useState<string>('all');
  const [savedLocations, setSavedLocations] = useState<SavedLocationMeta[]>([]);
  const [myShares, setMyShares] = useState<MyLocationShare[]>([]);
  const [sharedWithMe, setSharedWithMe] = useState<SharedWithMeLocation[]>([]);
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [shareModalInitialLoc, setShareModalInitialLoc] = useState<
    string | undefined
  >(undefined);
  const [activeSharedView, setActiveSharedView] =
    useState<SharedWithMeLocation | null>(null);
  const [garments, setGarments] = useState<Garment[]>([]);
  const [savedOutfits, setSavedOutfits] = useState<SavedOutfit[]>([]);
  const [selectedGarment, setSelectedGarment] = useState<Garment | null>(null);
  const [captureOpen, setCaptureOpen] = useState(false);
  const [phoneBridgeOpen, setPhoneBridgeOpen] = useState(false);
  const [modalLocation, setModalLocation] = useState<string | undefined>(undefined);
  const [accountOpen, setAccountOpen] = useState(false);
  const [lockedIds, setLockedIds] = useState<string[]>([]);
  const [features, setFeatures] = useState({
    aiVision: false,
    serverBgRemoval: false,
    inviteRequired: false,
    maxGarmentsPerUser: 500,
    publicBaseUrl: null as string | null,
  });

  useEffect(() => {
    api
      .health()
      .then((h) =>
        setFeatures({
          aiVision: h.features.aiVision,
          serverBgRemoval: h.features.serverBgRemoval,
          inviteRequired: h.features.inviteRequired,
          maxGarmentsPerUser: h.features.maxGarmentsPerUser,
          publicBaseUrl: h.features.publicBaseUrl || null,
        })
      )
      .catch(() => {});

    api
      .me()
      .then((res) => {
        setUser(res.user);
        setUsage(res.usage);
      })
      .catch(() => setUser(null))
      .finally(() => setAuthChecked(true));
  }, []);

  const loadData = async () => {
    try {
      const [gRes, oRes, lRes, sRes] = await Promise.all([
        api.listGarments({ includeArchived: 'true' }),
        api.listOutfits(),
        api.listLocations(),
        api.listLocationShares(),
      ]);
      setGarments(gRes.garments);
      setSavedOutfits(oRes.outfits);
      setSavedLocations(lRes.locations);
      setMyShares(sRes.myShares);
      setSharedWithMe(sRes.sharedWithMe);
      setUsage((prev) => ({
        ...prev,
        garmentCount: gRes.garments.length,
        maxGarments: features.maxGarmentsPerUser || prev.maxGarments,
      }));
    } catch {
      // handled gracefully
    }
  };

  useEffect(() => {
    if (user) {
      loadData();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const handleLogout = async () => {
    await api.logout();
    setUser(null);
    setGarments([]);
    setSavedOutfits([]);
    setLockedIds([]);
    setAccountOpen(false);
    setTab('home');
  };

  const toggleLock = (g: Garment) => {
    setLockedIds((prev) =>
      prev.includes(g.id) ? prev.filter((id) => id !== g.id) : [...prev, g.id]
    );
  };

  const handleEnterLocation = (loc: string) => {
    setActiveLocation(loc);
    setTab('wardrobe');
  };

  if (!authChecked) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-stone-50 text-sm text-stone-500">
        Caricamento Guardaroba...
      </div>
    );
  }

  if (!user) {
    return (
      <AuthScreen
        inviteRequired={features.inviteRequired}
        onSuccess={(u, usg) => {
          setUser(u);
          setUsage(usg);
        }}
      />
    );
  }

  const navItems: Array<{ id: TabId; label: string; icon: React.ReactNode }> = [
    { id: 'home', label: 'Ambienti', icon: <Home className="w-4 h-4" /> },
    { id: 'wardrobe', label: 'Guardaroba', icon: <Shirt className="w-4 h-4" /> },
    { id: 'studio', label: 'Abbinamenti', icon: <Sparkles className="w-4 h-4" /> },
    { id: 'calendar', label: 'Calendario', icon: <Calendar className="w-4 h-4" /> },
    ...(user.isSuperAdmin
      ? [{ id: 'admin' as TabId, label: 'Admin', icon: <Shield className="w-4 h-4 text-amber-600" /> }]
      : []),
  ];

  return (
    <div className="min-h-screen bg-stone-50 pb-24 sm:pb-8">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-stone-200/80 pt-safe">
        <div className="max-w-6xl mx-auto px-3 sm:px-4 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-3">
          <button
            type="button"
            onClick={() => setTab('home')}
            className="flex items-center gap-2.5 text-left cursor-pointer"
          >
            <div className="w-9 h-9 rounded-xl bg-stone-900 text-amber-300 flex items-center justify-center">
              <Shirt className="w-5 h-5" />
            </div>
            <div>
              <span className="font-semibold text-stone-900 tracking-tight block leading-tight">
                Guardaroba
              </span>
              <span className="text-[11px] text-stone-500 flex items-center gap-1">
                {tab !== 'home' && activeLocation !== 'all' ? (
                  <>
                    <MapPin className="w-3 h-3 text-amber-600" />
                    {activeLocation}
                  </>
                ) : (
                  <>
                    {garments.filter((g) => g.status !== 'archiviato').length} /{' '}
                    {usage.maxGarments} capi
                  </>
                )}
              </span>
            </div>
          </button>

          {/* Desktop nav */}
          <nav className="hidden sm:flex items-center gap-1 bg-stone-100 p-1 rounded-2xl">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-medium flex items-center gap-1.5 transition cursor-pointer ${
                  tab === item.id
                    ? 'bg-white text-stone-900 shadow-xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                {item.icon}
                {item.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setModalLocation(activeLocation);
                setPhoneBridgeOpen(true);
              }}
              title="Carica foto dal cellulare tramite QR Code"
              className="px-2.5 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 hover:bg-amber-100 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
            >
              <Smartphone className="w-4 h-4 text-amber-600" />
              <span className="hidden md:inline">Da cellulare</span>
            </button>

            <button
              type="button"
              onClick={() => setAccountOpen(true)}
              title="Profilo, quota e impostazioni account"
              className="px-2.5 py-2 rounded-xl border border-stone-200 text-stone-700 hover:bg-stone-100 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
            >
              <UserIcon className="w-4 h-4" />
              <span className="hidden lg:inline">{user.name || user.email}</span>
            </button>

            <button
              type="button"
              onClick={handleLogout}
              title="Esci"
              className="p-2 rounded-xl border border-stone-200 text-stone-500 hover:text-stone-900 hover:bg-stone-100 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-6xl mx-auto px-4 py-5">
        {tab === 'home' && activeSharedView && (
          <SharedLocationWardrobeView
            shareId={activeSharedView.shareId}
            locationName={activeSharedView.locationName}
            ownerName={activeSharedView.ownerName}
            onBack={() => setActiveSharedView(null)}
          />
        )}

        {tab === 'home' && !activeSharedView && (
          <LocationsHome
            userName={user.name || user.email.split('@')[0]}
            garments={garments}
            savedLocations={savedLocations}
            sharedWithMe={sharedWithMe}
            myShareCount={myShares.length}
            onEnterLocation={handleEnterLocation}
            onEnterSharedLocation={(item) => setActiveSharedView(item)}
            onOpenShareModal={(loc) => {
              setShareModalInitialLoc(loc);
              setShareModalOpen(true);
            }}
            onLeaveShared={async (shareId) => {
              await api.leaveLocationShare(shareId);
              loadData();
            }}
            onLocationsChanged={loadData}
            onOpenCaptureForLocation={(loc) => {
              setModalLocation(loc);
              setCaptureOpen(true);
            }}
            onOpenPhoneForLocation={(loc) => {
              setModalLocation(loc);
              setPhoneBridgeOpen(true);
            }}
          />
        )}

        {tab === 'wardrobe' && (
          <WardrobeGrid
            garments={garments}
            savedLocationNames={savedLocations.map((l) => l.name)}
            activeLocation={activeLocation}
            onChangeLocation={setActiveLocation}
            lockedIds={lockedIds}
            onToggleLock={toggleLock}
            onSelectGarment={setSelectedGarment}
            onOpenCapture={() => {
              setModalLocation(activeLocation);
              setCaptureOpen(true);
            }}
            onGoToStudioWithLocked={() => setTab('studio')}
            onRefresh={loadData}
          />
        )}

        {tab === 'studio' && (
          <OutfitStudio
            garments={garments}
            savedLocationNames={savedLocations.map((l) => l.name)}
            activeLocation={activeLocation}
            publicBaseUrl={features.publicBaseUrl}
            onChangeLocation={setActiveLocation}
            lockedIds={lockedIds}
            onToggleLock={toggleLock}
            onClearLocks={() => setLockedIds([])}
            savedOutfits={savedOutfits}
            onSavedOutfitsChange={loadData}
          />
        )}

        {tab === 'calendar' && (
          <WeeklyCalendar
            savedOutfits={savedOutfits}
            onGarmentsUpdated={loadData}
          />
        )}

        {tab === 'admin' && user.isSuperAdmin && <SuperAdminPanel />}
      </main>

      {/* Mobile Bottom Navigation con safe-area */}
      <nav className="sm:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-stone-200 px-1.5 pt-1.5 pb-safe flex items-center justify-around shadow-[0_-4px_16px_rgba(0,0,0,0.04)]">
        {navItems.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              setActiveSharedView(null);
              setTab(item.id);
            }}
            className={`flex flex-col items-center justify-center gap-0.5 min-w-[54px] min-h-[44px] px-2 py-1 rounded-xl text-[10px] font-medium transition cursor-pointer ${
              tab === item.id
                ? 'text-stone-900 bg-stone-100 font-semibold'
                : 'text-stone-400'
            }`}
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        ))}
      </nav>

      {/* Pulsante flottante rapido Scansiona su mobile (nelle viste Ambienti / Guardaroba) */}
      {(tab === 'wardrobe' || (tab === 'home' && !activeSharedView)) && (
        <button
          type="button"
          onClick={() => {
            setModalLocation(activeLocation);
            setCaptureOpen(true);
          }}
          title="Scansiona o aggiungi capi"
          className="sm:hidden fixed right-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-30 w-13 h-13 rounded-full bg-stone-900 text-amber-300 shadow-lg shadow-stone-900/30 flex items-center justify-center active:scale-95 transition cursor-pointer"
        >
          <Plus className="w-6 h-6" />
        </button>
      )}

      {/* Modali */}
      {captureOpen && (
        <CaptureModal
          defaultLocation={modalLocation}
          onClose={() => setCaptureOpen(false)}
          onGarmentCreated={(g) => {
            setGarments((prev) => [g, ...prev]);
            setUsage((prev) => ({
              ...prev,
              garmentCount: prev.garmentCount + 1,
            }));
          }}
          aiVisionAvailable={features.aiVision}
          serverBgRemovalAvailable={features.serverBgRemoval}
        />
      )}

      {phoneBridgeOpen && (
        <PhoneBridgeModal
          defaultLocation={modalLocation}
          publicBaseUrl={features.publicBaseUrl}
          onClose={() => setPhoneBridgeOpen(false)}
          onSyncGarments={loadData}
        />
      )}

      {shareModalOpen && (
        <ShareLocationsModal
          availableLocations={(() => {
            const real = Array.from(
              new Set([
                ...garments.map((g) => g.location).filter(Boolean),
                ...savedLocations.map((l) => l.name),
              ])
            );
            return real.length > 0 ? real : [...DEFAULT_LOCATIONS];
          })()}
          initialSelectedLocation={shareModalInitialLoc}
          myShares={myShares}
          publicBaseUrl={features.publicBaseUrl}
          onClose={() => setShareModalOpen(false)}
          onSharesChanged={loadData}
        />
      )}

      {accountOpen && (
        <AccountModal
          user={user}
          usage={usage}
          onClose={() => setAccountOpen(false)}
          onUserUpdated={(updated) => setUser(updated)}
          onAccountDeleted={() => {
            setUser(null);
            setGarments([]);
            setSavedOutfits([]);
            setAccountOpen(false);
          }}
        />
      )}

      {selectedGarment && (
        <GarmentDetailModal
          garment={selectedGarment}
          onClose={() => setSelectedGarment(null)}
          onUpdated={(updated) =>
            setGarments((prev) =>
              prev.map((g) => (g.id === updated.id ? updated : g))
            )
          }
          onDeleted={(id) => {
            setGarments((prev) => prev.filter((g) => g.id !== id));
            setLockedIds((prev) => prev.filter((x) => x !== id));
            setUsage((prev) => ({
              ...prev,
              garmentCount: Math.max(0, prev.garmentCount - 1),
            }));
          }}
          onUseInStudio={(g) => {
            setLockedIds([g.id]);
            setTab('studio');
          }}
        />
      )}
    </div>
  );
}

export default App;
