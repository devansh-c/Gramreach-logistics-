import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { auth } from '../lib/firebase';
import {
  getActiveRatePerKg,
  getCustomerProfile,
  subscribeCustomerAddresses,
  subscribeCustomerBookings,
  subscribeCustomerNotifications,
  subscribeCustomerPayments,
  subscribeSupportTickets,
  upsertCustomerProfile,
} from '../lib/firestoreService';
import { fetchPublicConfig, type PublicConfigResponse } from '../lib/api';
import { DEFAULT_FLAT_RATE_PER_KG } from '../lib/currency';
import type {
  AppPortal,
  AppTab,
  BookingRecord,
  CustomerProfile,
  NotificationRecord,
  PaymentRecord,
  SavedAddress,
  SupportTicketRecord,
} from '../types/logistics';

const VALID_PORTALS: AppPortal[] = ['customer', 'delivery', 'merchant', 'admin'];
const rawEnvPortal = (
  (import.meta.env.VITE_APP_PORTAL as string | undefined) || ''
)
  .trim()
  .toLowerCase() as AppPortal;

export const LOCKED_PORTAL: AppPortal | null = VALID_PORTALS.includes(rawEnvPortal)
  ? rawEnvPortal
  : null;

function readPortalFromUrl(): AppPortal {
  if (LOCKED_PORTAL) return LOCKED_PORTAL;
  if (typeof window === 'undefined') return 'customer';
  const p = window.location.pathname.toLowerCase();
  if (p.startsWith('/delivery')) return 'delivery';
  if (p.startsWith('/merchant')) return 'merchant';
  if (p.startsWith('/admin')) return 'admin';
  return 'customer';
}

interface AppContextValue {
  user: User | null;
  authReady: boolean;
  profile: CustomerProfile | null;
  profileLoading: boolean;
  needsProfileCompletion: boolean;
  addresses: SavedAddress[];
  bookings: BookingRecord[];
  payments: PaymentRecord[];
  notifications: NotificationRecord[];
  unreadNotificationsCount: number;
  supportTickets: SupportTicketRecord[];
  publicConfig: PublicConfigResponse | null;
  ratePerKg: number;
  refreshRateConfig: () => Promise<void>;
  lockedPortal: AppPortal | null;
  activePortal: AppPortal;
  setActivePortal: (portal: AppPortal) => void;
  activeTab: AppTab;
  setActiveTab: (tab: AppTab) => void;
  selectedTrackingAwb: string;
  openTrackShipment: (awbOrBookingId: string) => void;
  prefillBookingAddress: { role: 'pickup' | 'delivery'; address: SavedAddress } | null;
  startBookingWithAddress: (role: 'pickup' | 'delivery', address: SavedAddress) => void;
  clearPrefillBookingAddress: () => void;
  preselectedServiceCode: string | null;
  startBookingWithService: (serviceCode: string) => void;
  clearPreselectedService: () => void;
  prefillCalculatorBooking: {
    weightKg: number;
    estimatedCharge: number;
    ratePerKg: number;
  } | null;
  startBookingWithCalculator: (weightKg: number, estimatedCharge: number) => void;
  clearPrefillCalculatorBooking: () => void;
  showAuthModal: boolean;
  setShowAuthModal: (open: boolean) => void;
  showNotificationsDrawer: boolean;
  setShowNotificationsDrawer: (open: boolean) => void;
  refreshProfile: () => Promise<void>;
  logout: () => Promise<void>;
  mapsQuotaExceeded: boolean;
  dismissMapsQuotaBanner: () => void;
  toast: { message: string; type: 'success' | 'error' | 'info' } | null;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profile, setProfile] = useState<CustomerProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);

  const [addresses, setAddresses] = useState<SavedAddress[]>([]);
  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [supportTickets, setSupportTickets] = useState<SupportTicketRecord[]>([]);
  const [publicConfig, setPublicConfig] = useState<PublicConfigResponse | null>(null);
  const [adminRatePerKg, setAdminRatePerKg] = useState<number | null>(null);

  const [activePortal, setActivePortalState] = useState<AppPortal>(() => readPortalFromUrl());
  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const [selectedTrackingAwb, setSelectedTrackingAwb] = useState('');
  const [prefillBookingAddress, setPrefillBookingAddress] = useState<{
    role: 'pickup' | 'delivery';
    address: SavedAddress;
  } | null>(null);
  const [preselectedServiceCode, setPreselectedServiceCode] = useState<string | null>(null);
  const [prefillCalculatorBooking, setPrefillCalculatorBooking] = useState<{
    weightKg: number;
    estimatedCharge: number;
    ratePerKg: number;
  } | null>(null);

  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showNotificationsDrawer, setShowNotificationsDrawer] = useState(false);
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'info' } | null>(
    null
  );

  const showToast = useCallback(
    (message: string, type: 'success' | 'error' | 'info' = 'info') => {
      setToast({ message, type });
    },
    []
  );

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  // Listen to Google Maps Platform Demo Key quota events
  useEffect(() => {
    const handler = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handler);
    return () => window.removeEventListener('gmp-quota-exceeded', handler);
  }, []);

  const refreshRateConfig = useCallback(async () => {
    try {
      const firestoreRate = await getActiveRatePerKg();
      if (firestoreRate && firestoreRate > 0) {
        setAdminRatePerKg(firestoreRate);
      }
    } catch {
      // ignore fallback
    }
  }, []);

  // Load public support & tariff config from backend + optional admin Firestore override
  useEffect(() => {
    fetchPublicConfig()
      .then((cfg) => setPublicConfig(cfg))
      .catch((err) => console.error('Failed to load public config:', err));
    refreshRateConfig();
  }, [refreshRateConfig]);

  // Sync URL back/forward navigation with activePortal
  useEffect(() => {
    const onPopState = () => setActivePortalState(readPortalFromUrl());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const setActivePortal = useCallback((portal: AppPortal) => {
    if (LOCKED_PORTAL) {
      setActivePortalState(LOCKED_PORTAL);
      return;
    }
    setActivePortalState(portal);
    const targetPath = portal === 'customer' ? '/' : `/${portal}`;
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
  }, []);

  const loadProfile = useCallback(async (u: User) => {
    setProfileLoading(true);
    try {
      const existing = await getCustomerProfile(u.uid);
      if (existing) {
        setProfile(existing);
      } else {
        // Bootstrap minimal profile when signing in via Google/Phone so user can edit right away
        const displayName = u.displayName?.trim() || 'GramReach Customer';
        const phone = u.phoneNumber || '';
        await upsertCustomerProfile(u.uid, {
          fullName: displayName,
          mobile: phone,
          email: u.email || '',
          photoUrl: u.photoURL || '',
          notificationsEnabled: true,
        });
        const created = await getCustomerProfile(u.uid);
        setProfile(created);
      }
    } catch (err) {
      console.error('Error loading customer profile:', err);
    } finally {
      setProfileLoading(false);
    }
  }, []);

  // Firebase Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (firebaseUser) {
        setShowAuthModal(false);
        loadProfile(firebaseUser);
      } else {
        setProfile(null);
        setAddresses([]);
        setBookings([]);
        setPayments([]);
        setNotifications([]);
        setSupportTickets([]);
      }
    });
    return () => unsub();
  }, [loadProfile]);

  // Real-time Firestore subscriptions (ONLY attached when authReady && user)
  useEffect(() => {
    if (!authReady || !user) return;
    const uid = user.uid;

    const unsubs = [
      subscribeCustomerAddresses(uid, setAddresses),
      subscribeCustomerBookings(uid, setBookings),
      subscribeCustomerPayments(uid, setPayments),
      subscribeCustomerNotifications(uid, setNotifications),
      subscribeSupportTickets(uid, setSupportTickets),
    ];

    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [authReady, user]);

  const refreshProfile = useCallback(async () => {
    if (!user) return;
    const p = await getCustomerProfile(user.uid);
    setProfile(p);
  }, [user]);

  const logout = useCallback(async () => {
    await signOut(auth);
    setActiveTab('home');
    showToast('Signed out of GramReach Logistics.', 'info');
  }, [showToast]);

  const openTrackShipment = useCallback((awbOrBookingId: string) => {
    setSelectedTrackingAwb(awbOrBookingId);
    setActiveTab('track');
  }, []);

  const startBookingWithAddress = useCallback(
    (role: 'pickup' | 'delivery', address: SavedAddress) => {
      setPrefillBookingAddress({ role, address });
      setActiveTab('book');
    },
    []
  );

  const startBookingWithService = useCallback((serviceCode: string) => {
    setPreselectedServiceCode(serviceCode);
    setActiveTab('book');
  }, []);

  const ratePerKg = adminRatePerKg ?? publicConfig?.ratePerKg ?? DEFAULT_FLAT_RATE_PER_KG;

  const startBookingWithCalculator = useCallback(
    (weightKg: number, estimatedCharge: number) => {
      setPrefillCalculatorBooking({
        weightKg,
        estimatedCharge,
        ratePerKg,
      });
      setActiveTab('book');
    },
    [ratePerKg]
  );

  const unreadNotificationsCount = notifications.filter((n) => !n.isRead).length;
  const needsProfileCompletion = Boolean(
    user && profile && (!profile.mobile || profile.mobile.length < 10)
  );

  return (
    <AppContext.Provider
      value={{
        user,
        authReady,
        profile,
        profileLoading,
        needsProfileCompletion,
        addresses,
        bookings,
        payments,
        notifications,
        unreadNotificationsCount,
        supportTickets,
        publicConfig,
        ratePerKg,
        refreshRateConfig,
        lockedPortal: LOCKED_PORTAL,
        activePortal,
        setActivePortal,
        activeTab,
        setActiveTab,
        selectedTrackingAwb,
        openTrackShipment,
        prefillBookingAddress,
        startBookingWithAddress,
        clearPrefillBookingAddress: () => setPrefillBookingAddress(null),
        preselectedServiceCode,
        startBookingWithService,
        clearPreselectedService: () => setPreselectedServiceCode(null),
        prefillCalculatorBooking,
        startBookingWithCalculator,
        clearPrefillCalculatorBooking: () => setPrefillCalculatorBooking(null),
        showAuthModal,
        setShowAuthModal,
        showNotificationsDrawer,
        setShowNotificationsDrawer,
        refreshProfile,
        logout,
        mapsQuotaExceeded,
        dismissMapsQuotaBanner: () => setMapsQuotaExceeded(false),
        toast,
        showToast,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
