import { useEffect, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import {
  Bell,
  ClipboardList,
  Home,
  LogOut,
  MapPin,
  PackagePlus,
  ShieldCheck,
  Store,
  Truck,
  User,
} from 'lucide-react';
import { AppProvider, useApp } from './context/AppContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { MapsProvider } from './components/GoogleMapsWrapper';
import { BrandMark, GramReachFullLogo } from './components/BrandMark';
import { OnboardingCarousel, SplashScreen } from './components/SplashAndOnboarding';
import { AuthScreen } from './components/AuthScreen';
import { HomeDashboard } from './components/HomeDashboard';
import { BookParcelFlow } from './components/BookParcelFlow';
import { TrackParcelScreen } from './components/TrackParcelScreen';
import { MyBookingsScreen } from './components/MyBookingsScreen';
import { ProfileSupportScreen } from './components/ProfileSupportScreen';
import { NotificationsDrawer } from './components/NotificationsDrawer';
import { CustomSelect } from './components/CustomSelect';
import { DeliveryBoyApp } from './apps/DeliveryBoyApp';
import { MerchantApp } from './apps/MerchantApp';
import { AdminPanelApp } from './apps/AdminPanelApp';
import type { AppPortal, AppTab } from './types/logistics';

const NAV_TABS: Array<{
  id: AppTab;
  label: string;
  shortLabel: string;
  icon: typeof Home;
}> = [
  { id: 'home', label: 'Home', shortLabel: 'Home', icon: Home },
  { id: 'book', label: 'Book Parcel', shortLabel: 'Book', icon: PackagePlus },
  { id: 'track', label: 'Track', shortLabel: 'Track', icon: MapPin },
  { id: 'bookings', label: 'My Bookings', shortLabel: 'Bookings', icon: ClipboardList },
  { id: 'profile', label: 'Profile', shortLabel: 'Profile', icon: User },
];

const PORTALS: Array<{
  id: AppPortal;
  label: string;
  shortLabel: string;
  icon: typeof Home;
}> = [
  { id: 'customer', label: 'Customer App', shortLabel: 'Customer', icon: Home },
  { id: 'delivery', label: 'Delivery Boy App', shortLabel: 'Delivery', icon: Truck },
  { id: 'merchant', label: 'Merchant App', shortLabel: 'Merchant', icon: Store },
  { id: 'admin', label: 'Admin Panel', shortLabel: 'Admin', icon: ShieldCheck },
];

function MainShell() {
  const {
    user,
    profile,
    lockedPortal,
    activePortal,
    setActivePortal,
    activeTab,
    setActiveTab,
    unreadNotificationsCount,
    setShowNotificationsDrawer,
    showAuthModal,
    setShowAuthModal,
    needsProfileCompletion,
    mapsQuotaExceeded,
    logout,
    toast,
  } = useApp();

  const [showSplash, setShowSplash] = useState(true);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [showAccountMenu, setShowAccountMenu] = useState(false);

  const isLockedPortal = Boolean(lockedPortal);

  useEffect(() => {
    try {
      const seen = localStorage.getItem('grl_onboarding_seen');
      if (!seen && activePortal === 'customer') setShowOnboarding(true);
    } catch {
      setShowOnboarding(false);
    }
  }, [activePortal]);

  const completeOnboarding = () => {
    try {
      localStorage.setItem('grl_onboarding_seen', '1');
    } catch {
      // ignore storage errors
    }
    setShowOnboarding(false);
  };

  const activePortalMeta = PORTALS.find((p) => p.id === activePortal) || PORTALS[0];

  if (showSplash) {
    return (
      <AnimatePresence>
        <SplashScreen
          portalSubtitle={isLockedPortal ? activePortalMeta.shortLabel : undefined}
          onFinish={() => setShowSplash(false)}
        />
      </AnimatePresence>
    );
  }

  if (showOnboarding && activePortal === 'customer') {
    return <OnboardingCarousel onComplete={completeOnboarding} />;
  }

  const initials = (profile?.fullName || user?.displayName || 'G')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="min-h-screen bg-[#F7F9F8] text-[#0F1F18]">
      {/* Google Maps Platform Demo Key Quota Banner (Case A) */}
      {mapsQuotaExceeded && (
        <div className="sticky top-0 z-50 border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-center text-xs text-amber-900 shadow-sm md:text-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-amber-950 underline hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      {/* Responsive Desktop Left Rail + Main Viewport */}
      <div className="mx-auto flex min-h-screen max-w-[1440px]">
        {/* Desktop Sidebar Navigation */}
        <aside className="hidden w-64 shrink-0 flex-col justify-between border-r border-[#E2EAE5] bg-white px-5 py-5 lg:flex">
          <div>
            <button
              type="button"
              onClick={() => {
                if (!isLockedPortal) setActivePortal('customer');
                if (activePortal === 'customer') setActiveTab('home');
              }}
              className="block w-full text-left"
            >
              <GramReachFullLogo className="h-14" />
            </button>

            {isLockedPortal ? (
              <div className="mt-5 rounded-2xl border border-[#CBE5D5] bg-[#ECFDF5] px-3.5 py-2.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#15803D]">
                  Dedicated App
                </p>
                <p className="mt-0.5 font-display text-sm font-extrabold text-[#064E3B]">
                  {activePortalMeta.label}
                </p>
              </div>
            ) : (
              /* 4-App Ecosystem Switcher (Web Multi-Portal Mode) */
              <div className="mt-6">
                <p className="mb-2 px-1 text-[10px] font-bold uppercase tracking-wider text-[#6C8277]">
                  GramReach Apps
                </p>
                <div className="grid grid-cols-2 gap-1.5">
                  {PORTALS.map((portal) => {
                    const Icon = portal.icon;
                    const active = activePortal === portal.id;
                    return (
                      <button
                        key={portal.id}
                        type="button"
                        onClick={() => setActivePortal(portal.id)}
                        className={`flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border px-2 text-xs font-bold transition-colors ${
                          active
                            ? 'border-[#16A34A] bg-[#ECFDF5] text-[#064E3B]'
                            : 'border-[#E2EAE5] bg-[#F7F9F8] text-[#4A6156] hover:border-[#16A34A] hover:text-[#064E3B]'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{portal.shortLabel}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {activePortal === 'customer' && (
              <nav className="mt-6 space-y-1.5" aria-label="Primary navigation">
                <p className="mb-1.5 px-1 text-[10px] font-bold uppercase tracking-wider text-[#6C8277]">
                  Customer Menu
                </p>
                {NAV_TABS.map((tab) => {
                  const Icon = tab.icon;
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3.5 text-sm font-semibold transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-[#064E3B] text-white'
                          : 'text-[#3B5247] hover:bg-[#EEF3F0] hover:text-[#064E3B]'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </nav>
            )}
          </div>

          {activePortal === 'customer' ? (
            <div className="rounded-2xl bg-[#F7F9F8] p-4">
              <p className="text-xs font-bold text-[#064E3B]">Need help with a parcel?</p>
              <p className="mt-1 text-[11px] text-[#52685D]">
                Call customer care or chat on WhatsApp anytime.
              </p>
              <button
                type="button"
                onClick={() => {
                  if (!isLockedPortal) setActivePortal('customer');
                  setActiveTab('profile');
                }}
                className="mt-3 min-h-[38px] w-full rounded-xl border border-[#D4E0D9] bg-white text-xs font-semibold text-[#064E3B] hover:bg-[#ECFDF5]"
              >
                Open Support Hub
              </button>
            </div>
          ) : (
            <div className="rounded-2xl bg-[#F7F9F8] p-4">
              <p className="text-xs font-bold text-[#064E3B]">{activePortalMeta.label}</p>
              <p className="mt-1 truncate text-[11px] text-[#52685D]">
                {user?.email || 'Not signed in'}
              </p>
              {user && (
                <button
                  type="button"
                  onClick={() => void logout()}
                  className="mt-3 inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-red-50 text-xs font-semibold text-red-700 hover:bg-red-100"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sign Out
                </button>
              )}
            </div>
          )}
        </aside>

        {/* Main Column */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Compact Sticky Top App Bar (56px height) */}
          <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b border-[#E2EAE5] bg-white/95 px-4 backdrop-blur-md sm:px-6 lg:px-8">
            <div className="flex items-center gap-2 lg:hidden">
              <button
                type="button"
                onClick={() => {
                  if (!isLockedPortal) setActivePortal('customer');
                  if (activePortal === 'customer') setActiveTab('home');
                }}
                className="flex items-center gap-2"
              >
                <BrandMark size={34} />
                <div className="text-left leading-tight">
                  <span className="block font-display text-sm font-extrabold tracking-tight text-[#064E3B] whitespace-nowrap">
                    GRAMREACH
                  </span>
                  {isLockedPortal && (
                    <span className="block text-[10px] font-bold uppercase tracking-wider text-[#16A34A]">
                      {activePortalMeta.shortLabel}
                    </span>
                  )}
                </div>
              </button>
            </div>

            <div className="hidden items-center gap-2 lg:flex">
              <span className="font-display text-base font-bold text-[#0F1F18]">
                {activePortal === 'customer'
                  ? NAV_TABS.find((t) => t.id === activeTab)?.label
                  : activePortalMeta.label}
              </span>
            </div>

            <div className="relative flex items-center gap-2">
              {/* Mobile 4-App Portal Switcher (hidden in standalone APK builds) */}
              {!isLockedPortal && (
                <div className="lg:hidden">
                  <CustomSelect
                    ariaLabel="Switch GramReach App"
                    title="Switch GramReach App"
                    value={activePortal}
                    onChange={(val) => setActivePortal(val as AppPortal)}
                    options={PORTALS.map((p) => ({ value: p.id, label: `${p.shortLabel} App` }))}
                    className="h-9 rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-2.5 text-xs font-bold text-[#064E3B] hover:border-[#16A34A]"
                  />
                </div>
              )}

              {activePortal === 'customer' && (
                <button
                  type="button"
                  onClick={() => setShowNotificationsDrawer(true)}
                  aria-label="Open notifications"
                  className="relative flex h-10 w-10 items-center justify-center rounded-xl text-[#064E3B] transition-colors hover:bg-[#EEF3F0]"
                >
                  <Bell className="h-5 w-5" />
                  {unreadNotificationsCount > 0 && (
                    <span className="absolute right-1.5 top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#16A34A] px-1 font-mono text-[10px] font-bold text-white">
                      {unreadNotificationsCount > 9 ? '9+' : unreadNotificationsCount}
                    </span>
                  )}
                </button>
              )}

              {(user || activePortal !== 'merchant') && (
                <button
                  type="button"
                  onClick={() => {
                    if (!user) {
                      setShowAuthModal(true);
                      return;
                    }
                    if (activePortal === 'customer') {
                      setActiveTab('profile');
                    } else {
                      setShowAccountMenu((v) => !v);
                    }
                  }}
                  aria-label={user ? 'Open account menu' : 'Sign in'}
                  className="flex h-10 items-center gap-2 rounded-xl bg-[#ECFDF5] px-2.5 text-xs font-bold text-[#064E3B] transition-colors hover:bg-[#D1FAE5]"
                >
                  <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-[#064E3B] text-[11px] font-bold text-white">
                    {initials}
                  </span>
                  <span className="hidden sm:inline whitespace-nowrap">
                    {user ? profile?.fullName?.split(' ')[0] || 'Account' : 'Sign In'}
                  </span>
                </button>
              )}

              {showAccountMenu && user && activePortal !== 'customer' && (
                <div className="absolute right-0 top-12 z-50 w-56 rounded-2xl border border-[#E2EAE5] bg-white p-3 shadow-xl">
                  <p className="truncate text-xs font-bold text-[#0F1F18]">
                    {profile?.fullName || user.displayName || activePortalMeta.label}
                  </p>
                  <p className="mt-0.5 truncate text-[11px] text-[#52685D]">{user.email}</p>
                  <button
                    type="button"
                    onClick={() => {
                      setShowAccountMenu(false);
                      void logout();
                    }}
                    className="mt-3 flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl bg-red-50 text-xs font-bold text-red-700 hover:bg-red-100"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Sign Out
                  </button>
                </div>
              )}
            </div>
          </header>

          {/* Active App / Screen Content */}
          <main
            className={`mx-auto w-full max-w-6xl flex-1 px-4 pt-5 sm:px-6 lg:px-8 lg:pb-10 lg:pt-7 ${
              activePortal === 'customer' ? 'pb-24' : 'pb-10'
            }`}
          >
            {activePortal === 'customer' && (
              <>
                {activeTab === 'home' && <HomeDashboard />}
                {activeTab === 'book' && <BookParcelFlow />}
                {activeTab === 'track' && <TrackParcelScreen />}
                {activeTab === 'bookings' && <MyBookingsScreen />}
                {activeTab === 'profile' && (
                  <ProfileSupportScreen onReplayOnboarding={() => setShowOnboarding(true)} />
                )}
              </>
            )}

            {activePortal === 'delivery' && <DeliveryBoyApp />}
            {activePortal === 'merchant' && <MerchantApp />}
            {activePortal === 'admin' && <AdminPanelApp />}
          </main>
        </div>
      </div>

      {/* Fixed 5-Tab Mobile Bottom Navigation Bar (Customer App) */}
      {activePortal === 'customer' && (
        <nav
          aria-label="Bottom navigation"
          className="fixed bottom-0 left-0 right-0 z-40 border-t border-[#E2EAE5] bg-white/95 backdrop-blur-md pb-safe lg:hidden"
        >
          <div className="grid h-16 grid-cols-5 items-center">
            {NAV_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex min-h-[48px] flex-col items-center justify-center gap-1 transition-colors ${
                    active ? 'text-[#16A34A]' : 'text-[#52685D] hover:text-[#064E3B]'
                  }`}
                >
                  <Icon className={`h-5 w-5 ${active ? 'stroke-[2.4]' : 'stroke-[1.9]'}`} />
                  <span className="text-[10px] font-semibold tracking-tight whitespace-nowrap">
                    {tab.shortLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>
      )}

      {/* Modals & Drawers */}
      {(showAuthModal || (activePortal === 'customer' && needsProfileCompletion)) && (
        <AuthScreen
          isModal
          onClose={() => {
            setShowAuthModal(false);
          }}
        />
      )}

      <NotificationsDrawer />

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-20 left-1/2 z-50 -translate-x-1/2 rounded-xl px-4 py-2.5 text-xs font-semibold text-white shadow-lg lg:bottom-6 ${
            toast.type === 'error'
              ? 'bg-red-700'
              : toast.type === 'success'
                ? 'bg-[#064E3B]'
                : 'bg-[#1F352B]'
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MapsProvider>
        <AppProvider>
          <MainShell />
        </AppProvider>
      </MapsProvider>
    </ErrorBoundary>
  );
}
