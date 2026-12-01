import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  updateProfile,
} from 'firebase/auth';
import { Html5Qrcode } from 'html5-qrcode';
import { QRCodeSVG } from 'qrcode.react';
import {
  AlertCircle,
  Camera,
  CameraOff,
  CheckCircle2,
  CreditCard,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FileSpreadsheet,
  History,
  ImagePlus,
  IndianRupee,
  Loader2,
  Lock,
  Mail,
  MapPin,
  MessageCircle,
  Package,
  PackagePlus,
  Phone,
  Printer,
  QrCode,
  Search,
  Send,
  ShieldCheck,
  Store,
  Truck,
  User as UserIcon,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { auth } from '../lib/firebase';
import { prepareBookingOnServer } from '../lib/api';
import { createBookingAtomic, upsertCustomerProfile } from '../lib/firestoreService';
import {
  fetchBookingByMerchantQr,
  merchantScanParcelQr,
  merchantUpdateScanHistoryStatus,
  subscribeMerchantProfile,
  subscribeMerchantScans,
  upsertMerchantProfile,
} from '../lib/ecosystemService';
import {
  calculateFlatDeliveryCharge,
  formatInr,
  formatWeightKg,
} from '../lib/currency';
import { downloadBookingReceipt, generateQRLabel } from '../lib/receipt';
import {
  buildCustomerTrackQrValue,
  buildMerchantScanQrValue,
  parseQrScanPayload,
} from '../lib/qrPayloads';
import { StatusIndicator } from '../components/HomeDashboard';
import { CustomSelect } from '../components/CustomSelect';
import type {
  BookingRecord,
  MerchantProfile,
  MerchantScanRecord,
  MerchantScanStatus,
  PaymentMethod,
} from '../types/logistics';

const QUICK_WEIGHTS = [0.5, 1, 2, 5, 10, 20];

const MERCHANT_SCAN_STAGE_OPTIONS: Array<{ value: MerchantScanStatus; label: string }> = [
  { value: 'reached_origin_hub', label: 'Reached Hub · Ready for Dispatch' },
  { value: 'in_transit', label: 'In Transit · Dispatched from Hub' },
  { value: 'reached_destination_hub', label: 'Reached Destination Hub' },
  { value: 'out_for_delivery', label: 'Out for Delivery' },
  { value: 'delivered', label: 'Delivered to Customer' },
];

function maskAadhaar(num: string): string {
  const clean = (num || '').replace(/\D/g, '');
  if (clean.length !== 12) return clean;
  return `XXXX XXXX ${clean.slice(8)}`;
}

function mapAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  switch (code) {
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Incorrect email or password. Please check your credentials.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Switch to Merchant Login instead.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters long.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.';
    default:
      return err instanceof Error ? err.message : 'Authentication failed.';
  }
}

export function MerchantApp() {
  const { user, authReady, bookings, ratePerKg, showToast } = useApp();

  const [merchantProfile, setMerchantProfile] = useState<MerchantProfile | null>(null);
  const [loadingMerchant, setLoadingMerchant] = useState(true);
  const [scans, setScans] = useState<MerchantScanRecord[]>([]);

  const [tab, setTab] = useState<'scanner' | 'history' | 'overview' | 'dispatch' | 'manifest' | 'ledger'>('scanner');

  // Merchant Auth / Registration KYC Form state
  const [authMode, setAuthMode] = useState<'register' | 'login'>('register');
  const [kycName, setKycName] = useState('');
  const [kycPincode, setKycPincode] = useState('');
  const [kycTown, setKycTown] = useState('');
  const [kycCity, setKycCity] = useState('');
  const [kycAadhaar, setKycAadhaar] = useState('');
  const [kycMobile, setKycMobile] = useState('');
  const [kycEmail, setKycEmail] = useState('');
  const [kycPassword, setKycPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [showEditKycModal, setShowEditKycModal] = useState(false);

  // QR Scanner & Hub Scan Action state
  const [cameraActive, setCameraActive] = useState(false);
  const [scannerError, setScannerError] = useState<string | null>(null);
  const [manualQrInput, setManualQrInput] = useState('');
  const [lookingUpBooking, setLookingUpBooking] = useState(false);
  const [scannedBooking, setScannedBooking] = useState<BookingRecord | null>(null);
  const [scanStatus, setScanStatus] = useState<MerchantScanStatus>('reached_origin_hub');
  const [scanLocationLabel, setScanLocationLabel] = useState('');
  const [scanNote, setScanNote] = useState('');
  const [submittingScan, setSubmittingScan] = useState(false);
  const [lastScannedResult, setLastScannedResult] = useState<{
    awbNumber: string;
    hubLocation: string;
    customerPhone: string;
    receiverPhone: string;
    statusLabel: string;
  } | null>(null);
  const [historySearch, setHistorySearch] = useState('');
  const [updatingScanId, setUpdatingScanId] = useState<string | null>(null);

  // Print QR Label preview modal
  const [labelPreview, setLabelPreview] = useState<{
    awbNumber: string;
    bookingId: string;
    receiverName: string;
    destination: string;
    qrDataUrl: string;
    booking?: BookingRecord;
  } | null>(null);

  // Quick B2B Dispatch Form
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastCreated, setLastCreated] = useState<BookingRecord | null>(null);

  const [senderName, setSenderName] = useState('');
  const [senderMobile, setSenderMobile] = useState('');
  const [senderAddress, setSenderAddress] = useState('');
  const [senderCity, setSenderCity] = useState('');
  const [senderState, setSenderState] = useState('');
  const [senderPin, setSenderPin] = useState('');

  const [receiverName, setReceiverName] = useState('');
  const [receiverMobile, setReceiverMobile] = useState('');
  const [receiverAddress, setReceiverAddress] = useState('');
  const [receiverCity, setReceiverCity] = useState('');
  const [receiverState, setReceiverState] = useState('');
  const [receiverPin, setReceiverPin] = useState('');

  const [parcelType, setParcelType] = useState('Apparel & Textiles');
  const [weightKg, setWeightKg] = useState('2');
  const [packageCount, setPackageCount] = useState('1');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cod');

  const html5QrRef = useRef<Html5Qrcode | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Subscribe to Merchant Profile & Scan History
  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      setMerchantProfile(null);
      setScans([]);
      setLoadingMerchant(false);
      return;
    }

    setLoadingMerchant(true);
    const unsubProfile = subscribeMerchantProfile(
      user.uid,
      (prof) => {
        setMerchantProfile(prof);
        setLoadingMerchant(false);
        if (prof) {
          setScanLocationLabel((prev) =>
            prev || `${prof.town}, ${prof.city} (${prof.pincode})`
          );
          setSenderName((prev) => prev || prof.fullName);
          setSenderCity((prev) => prev || prof.city);
          setSenderPin((prev) => prev || prof.pincode);
          setSenderMobile((prev) => prev || (prof.mobile || '').replace(/^\+?91/, ''));
        } else {
          setKycName((prev) => prev || user.displayName || '');
          setKycEmail((prev) => prev || user.email || '');
        }
      },
      () => {
        setLoadingMerchant(false);
      }
    );

    const unsubScans = subscribeMerchantScans(user.uid, setScans);

    return () => {
      unsubProfile();
      unsubScans();
    };
  }, [authReady, user]);

  // Manage Html5Qrcode camera lifecycle cleanly
  useEffect(() => {
    if (!cameraActive || tab !== 'scanner') {
      if (html5QrRef.current) {
        const instance = html5QrRef.current;
        html5QrRef.current = null;
        if (instance.isScanning) {
          instance
            .stop()
            .catch(() => {})
            .finally(() => {
              try {
                instance.clear();
              } catch {
                // ignore
              }
            });
        } else {
          try {
            instance.clear();
          } catch {
            // ignore
          }
        }
      }
      return;
    }

    let cancelled = false;
    const startCamera = async () => {
      setScannerError(null);
      try {
        const instance = new Html5Qrcode('merchant-live-qr-reader');
        html5QrRef.current = instance;
        await instance.start(
          { facingMode: 'environment' },
          {
            fps: 10,
            qrbox: { width: 220, height: 220 },
          },
          (decodedText) => {
            if (cancelled) return;
            setCameraActive(false);
            void handleDecodedQrPayload(decodedText);
          },
          () => {
            // ignore continuous frame decode misses
          }
        );
      } catch (err) {
        if (!cancelled) {
          setCameraActive(false);
          setScannerError(
            err instanceof Error
              ? `Camera unavailable (${err.message}). Use Receipt Image Scan or enter the QR code below.`
              : 'Camera permission denied. Use Receipt Image Scan or paste QR code below.'
          );
        }
      }
    };

    void startCamera();

    return () => {
      cancelled = true;
      const instance = html5QrRef.current;
      if (instance) {
        html5QrRef.current = null;
        if (instance.isScanning) {
          instance
            .stop()
            .catch(() => {})
            .finally(() => {
              try {
                instance.clear();
              } catch {
                // ignore
              }
            });
        }
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameraActive, tab]);

  const merchantBookings = useMemo(
    () => bookings.filter((b) => b.sourceApp === 'merchant_app'),
    [bookings]
  );

  const filteredScans = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    if (!q) return scans;
    return scans.filter(
      (s) =>
        s.awbNumber.toLowerCase().includes(q) ||
        s.bookingId.toLowerCase().includes(q) ||
        s.receiverName.toLowerCase().includes(q) ||
        s.receiverCity.toLowerCase().includes(q) ||
        s.locationLabel.toLowerCase().includes(q)
    );
  }, [scans, historySearch]);

  const metrics = useMemo(() => {
    const activeScans = scans.filter((s) => s.scanStatus !== 'delivered').length;
    const deliveredScans = scans.filter((s) => s.scanStatus === 'delivered').length;
    const codPending = merchantBookings
      .filter((b) => b.paymentMethod === 'cod' && b.paymentStatus === 'cod_pending' && b.status !== 'cancelled')
      .reduce((sum, b) => sum + (b.pricing?.totalAmount || 0), 0);
    return {
      totalDispatches: merchantBookings.length,
      totalScanned: scans.length,
      activeScans,
      deliveredScans,
      codPending,
    };
  }, [merchantBookings, scans]);

  const numericWeight = Number(weightKg) > 0 && Number.isFinite(Number(weightKg)) ? Number(weightKg) : 0;
  const estimatedTotal = calculateFlatDeliveryCharge(numericWeight, ratePerKg);

  const handleDecodedQrPayload = async (rawText: string) => {
    setScannerError(null);
    setLastScannedResult(null);
    const parsed = parseQrScanPayload(rawText);

    if (parsed.kind === 'customer_track') {
      setScannerError(
        `Scanned Customer Tracking QR (${parsed.awbNumber}). Please scan QR 2 (Merchant Hub Scan QR) on the customer's receipt or enter Booking ID.`
      );
      return;
    }

    let lookupBookingId = '';
    if (parsed.kind === 'merchant') {
      lookupBookingId = parsed.bookingId;
    } else if (parsed.kind === 'raw') {
      if (parsed.code.startsWith('GRL-')) {
        lookupBookingId = parsed.code;
      } else {
        setScannerError(
          'Please scan QR 2 (Merchant Hub Scan QR · starts with GRL-MERCHANT:...) or enter Booking ID (e.g. GRL-20261201-XXXXXX).'
        );
        return;
      }
    }

    if (!lookupBookingId) {
      setScannerError('Invalid or empty QR code.');
      return;
    }

    setLookingUpBooking(true);
    setManualQrInput(rawText);
    try {
      const booking = await fetchBookingByMerchantQr(lookupBookingId);
      if (!booking) {
        setScannedBooking(null);
        setScannerError(`No parcel found for Booking ID "${lookupBookingId}". Verify the receipt QR 2.`);
        return;
      }
      setScannedBooking(booking);
      if (merchantProfile) {
        setScanLocationLabel(`${merchantProfile.town}, ${merchantProfile.city} (${merchantProfile.pincode})`);
      }
      setScanNote(
        `Scanned by ${merchantProfile?.fullName || 'Merchant'} at ${merchantProfile?.town || ''}, ${merchantProfile?.city || ''}`
      );
      showToast(`Loaded parcel ${booking.awbNumber} (${booking.deliveryAddress.city}).`, 'success');
    } catch (err) {
      setScannerError(
        err instanceof Error ? err.message : 'Unable to fetch parcel details. Check merchant activation.'
      );
    } finally {
      setLookingUpBooking(false);
    }
  };

  const handleScanImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setScannerError(null);
    setLookingUpBooking(true);
    try {
      const fileScanner = new Html5Qrcode('merchant-file-qr-scratch');
      const decoded = await fileScanner.scanFile(file, false);
      try {
        fileScanner.clear();
      } catch {
        // ignore
      }
      await handleDecodedQrPayload(decoded);
    } catch {
      setLookingUpBooking(false);
      setScannerError('Could not read a QR code from that image. Ensure QR 2 (Merchant Hub Scan) is clear.');
    }
  };

  const handleConfirmMerchantScan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!merchantProfile || !scannedBooking) return;
    if (scannedBooking.status === 'delivered' || scannedBooking.status === 'cancelled') {
      setScannerError(`Parcel is already ${scannedBooking.status} and cannot be updated.`);
      return;
    }

    setSubmittingScan(true);
    setScannerError(null);
    const effectiveLocation =
      scanLocationLabel.trim() ||
      `${merchantProfile.town}, ${merchantProfile.city} (${merchantProfile.pincode})`;

    try {
      await merchantScanParcelQr({
        merchant: merchantProfile,
        booking: scannedBooking,
        scanStatus,
        locationLabel: effectiveLocation,
        note: scanNote.trim() || undefined,
      });

      const statusLabel =
        MERCHANT_SCAN_STAGE_OPTIONS.find((o) => o.value === scanStatus)?.label || scanStatus;

      setLastScannedResult({
        awbNumber: scannedBooking.awbNumber,
        hubLocation: effectiveLocation,
        customerPhone: scannedBooking.pickupAddress.mobile,
        receiverPhone: scannedBooking.deliveryAddress.mobile,
        statusLabel,
      });
      setScannedBooking(null);
      setManualQrInput('');
      setScanNote('');
      showToast(
        `Scanned ${scannedBooking.awbNumber}! Added to history & customer notified at ${effectiveLocation}.`,
        'success'
      );
    } catch (err) {
      setScannerError(err instanceof Error ? err.message : 'Unable to save scan update.');
    } finally {
      setSubmittingScan(false);
    }
  };

  const handleMerchantLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    const cleanEmail = kycEmail.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setAuthError('Please enter a valid email address.');
      return;
    }
    if (kycPassword.length < 6) {
      setAuthError('Password must be at least 6 characters.');
      return;
    }
    setAuthBusy(true);
    try {
      await signInWithEmailAndPassword(auth, cleanEmail, kycPassword);
      showToast('Signed in to GramReach Merchant Portal!', 'success');
    } catch (err) {
      setAuthError(mapAuthError(err));
    } finally {
      setAuthBusy(false);
    }
  };

  const validateKycInputs = (): string | null => {
    const cleanPin = kycPincode.replace(/\D/g, '');
    const cleanAadhaar = kycAadhaar.replace(/\D/g, '');
    const cleanMob = kycMobile.replace(/\D/g, '').slice(-10);
    const cleanEmail = (kycEmail || user?.email || '').trim().toLowerCase();

    if (kycName.trim().length < 2) return 'Enter your Full Name / Merchant Store Name (min 2 characters).';
    if (!/^[1-9]\d{5}$/.test(cleanPin)) return 'Enter a valid 6-digit PIN Code (cannot start with 0).';
    if (kycTown.trim().length < 2) return 'Enter your Town / Locality name.';
    if (kycCity.trim().length < 2) return 'Enter your City / District name.';
    if (!/^\d{12}$/.test(cleanAadhaar)) return 'Enter a valid 12-digit Aadhaar Card Number.';
    if (!cleanEmail || !cleanEmail.includes('@')) return 'Enter a valid Email Address.';
    if (cleanMob && !/^[6-9]\d{9}$/.test(cleanMob)) return 'Enter a valid 10-digit Indian Mobile Number or leave blank.';
    return null;
  };

  const handleMerchantRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);

    const kycErr = validateKycInputs();
    if (kycErr) {
      setAuthError(kycErr);
      return;
    }
    if (kycPassword.length < 6) {
      setAuthError('Create a password with at least 6 characters.');
      return;
    }

    const cleanPin = kycPincode.replace(/\D/g, '').slice(0, 6);
    const cleanAadhaar = kycAadhaar.replace(/\D/g, '').slice(0, 12);
    const cleanMob = kycMobile.replace(/\D/g, '').slice(-10);
    const cleanEmail = kycEmail.trim().toLowerCase();

    setAuthBusy(true);
    try {
      const cred = await createUserWithEmailAndPassword(auth, cleanEmail, kycPassword);
      await updateProfile(cred.user, { displayName: kycName.trim() });

      await upsertCustomerProfile(cred.user.uid, {
        fullName: kycName.trim(),
        mobile: cleanMob ? `+91${cleanMob}` : '',
        email: cleanEmail,
      });

      await upsertMerchantProfile(cred.user.uid, {
        fullName: kycName.trim(),
        pincode: cleanPin,
        town: kycTown.trim(),
        city: kycCity.trim(),
        aadhaarNumber: cleanAadhaar,
        email: cleanEmail,
        mobile: cleanMob ? `+91${cleanMob}` : '',
      });

      showToast('Merchant registration & KYC completed! Welcome to GramReach.', 'success');
    } catch (err) {
      setAuthError(mapAuthError(err));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSaveKycProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setAuthError(null);
    const kycErr = validateKycInputs();
    if (kycErr) {
      setAuthError(kycErr);
      return;
    }

    const cleanPin = kycPincode.replace(/\D/g, '').slice(0, 6);
    const cleanAadhaar = kycAadhaar.replace(/\D/g, '').slice(0, 12);
    const cleanMob = kycMobile.replace(/\D/g, '').slice(-10);
    const cleanEmail = (kycEmail || user.email || '').trim().toLowerCase();

    setAuthBusy(true);
    try {
      await upsertMerchantProfile(user.uid, {
        fullName: kycName.trim(),
        pincode: cleanPin,
        town: kycTown.trim(),
        city: kycCity.trim(),
        aadhaarNumber: cleanAadhaar,
        email: cleanEmail,
        mobile: cleanMob ? `+91${cleanMob}` : '',
      });
      setShowEditKycModal(false);
      showToast('Merchant KYC profile saved!', 'success');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Could not save Merchant KYC details.');
    } finally {
      setAuthBusy(false);
    }
  };

  const openPrintLabelModal = async (
    awbNumber: string,
    bookingId: string,
    receiverName: string,
    destination: string,
    booking?: BookingRecord
  ) => {
    try {
      const qrDataUrl = await generateQRLabel(awbNumber, bookingId);
      setLabelPreview({
        awbNumber,
        bookingId,
        receiverName,
        destination,
        qrDataUrl,
        booking,
      });
    } catch {
      showToast('Unable to generate QR label right now.', 'error');
    }
  };

  const handleQuickDispatch = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!user) return;

    const cleanSenderMob = senderMobile.replace(/\D/g, '').slice(-10);
    const cleanReceiverMob = receiverMobile.replace(/\D/g, '').slice(-10);
    if (!senderName.trim() || !/^[6-9]\d{9}$/.test(cleanSenderMob) || !/^[1-9]\d{5}$/.test(senderPin.trim())) {
      setError('Enter valid merchant name, 10-digit mobile, and 6-digit pickup PIN code.');
      return;
    }
    if (!receiverName.trim() || !/^[6-9]\d{9}$/.test(cleanReceiverMob) || !/^[1-9]\d{5}$/.test(receiverPin.trim())) {
      setError('Enter valid receiver name, 10-digit mobile, and 6-digit delivery PIN code.');
      return;
    }
    if (!Number.isFinite(numericWeight) || numericWeight <= 0 || numericWeight > 5000) {
      setError('Parcel weight must be greater than 0 KG.');
      return;
    }

    setBusy(true);
    try {
      const idempotencyKey = `merch_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
      const prepared = await prepareBookingOnServer({
        idempotencyKey,
        pickupPincode: senderPin.trim(),
        deliveryPincode: receiverPin.trim(),
        actualWeightKg: numericWeight,
        lengthCm: 25,
        widthCm: 20,
        heightCm: 15,
        packageCount: Math.max(1, Math.round(Number(packageCount) || 1)),
        isFragile: false,
        serviceCode: 'courier_standard',
        paymentMethod,
      });

      const pickupAddress = {
        contactName: senderName.trim(),
        mobile: `+91${cleanSenderMob}`,
        houseFlat: senderAddress.trim() || 'Merchant Warehouse',
        streetArea: senderAddress.trim() || prepared.quote.pickupRegion.city,
        landmark: '',
        city: senderCity.trim() || prepared.quote.pickupRegion.city,
        state: senderState.trim() || prepared.quote.pickupRegion.state,
        pincode: senderPin.trim(),
        instructions: 'Merchant dispatch parcel',
        lat: prepared.quote.pickupRegion.lat,
        lng: prepared.quote.pickupRegion.lng,
      };

      const deliveryAddress = {
        contactName: receiverName.trim(),
        mobile: `+91${cleanReceiverMob}`,
        houseFlat: receiverAddress.trim() || 'Customer Doorstep',
        streetArea: receiverAddress.trim() || prepared.quote.deliveryRegion.city,
        landmark: '',
        city: receiverCity.trim() || prepared.quote.deliveryRegion.city,
        state: receiverState.trim() || prepared.quote.deliveryRegion.state,
        pincode: receiverPin.trim(),
        instructions: '',
        lat: prepared.quote.deliveryRegion.lat,
        lng: prepared.quote.deliveryRegion.lng,
      };

      const parcelSummary = {
        parcelType,
        description: `Merchant shipment (${parcelType})`,
        actualWeightKg: prepared.quote.actualWeightKg,
        lengthCm: 25,
        widthCm: 20,
        heightCm: 15,
        volumetricWeightKg: prepared.quote.volumetricWeightKg,
        chargeableWeightKg: prepared.quote.chargeableWeightKg,
        packageCount: Math.max(1, Math.round(Number(packageCount) || 1)),
        isFragile: false,
        declaredValue: 0,
        photoUrl: '',
      };

      const pricing = {
        distanceKm: prepared.quote.distanceKm,
        baseShippingPrice: prepared.quote.baseShippingPrice,
        weightCharge: prepared.quote.weightCharge,
        distanceCharge: prepared.quote.distanceCharge,
        fragileCharge: prepared.quote.fragileCharge,
        doorstepPickupCharge: prepared.quote.doorstepPickupCharge,
        freeDoorstepPickup: prepared.quote.freeDoorstepPickup,
        subtotal: prepared.quote.subtotal,
        gstPercent: prepared.quote.gstPercent,
        gstAmount: prepared.quote.gstAmount,
        codCharge: prepared.quote.codCharge,
        totalAmount: prepared.quote.totalPayable,
      };

      const pickupSchedule = {
        scheduledDate: new Date().toLocaleDateString('en-IN', {
          weekday: 'short',
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        }),
        timeSlot: '03:00 PM – 06:00 PM',
        doorstepPickup: true,
        pickupInstructions: 'Merchant warehouse pickup',
      };

      await createBookingAtomic({
        bookingId: prepared.bookingId,
        awbNumber: prepared.awbNumber,
        idempotencyKey,
        customerId: user.uid,
        serviceCode: prepared.quote.serviceCode,
        serviceName: prepared.quote.serviceName,
        pickupAddress,
        deliveryAddress,
        parcelSummary,
        pricing,
        pickupSchedule,
        paymentMethod,
        paymentStatus: prepared.paymentStatus,
        verifiedServerSide: prepared.verifiedServerSide,
        estimatedDeliveryDate: prepared.quote.estimatedDeliveryDate,
        sourceApp: 'merchant_app',
      });

      setLastCreated({
        id: prepared.bookingId,
        bookingId: prepared.bookingId,
        awbNumber: prepared.awbNumber,
        idempotencyKey,
        customerId: user.uid,
        serviceCode: prepared.quote.serviceCode,
        serviceName: prepared.quote.serviceName,
        pickupAddress,
        deliveryAddress,
        parcelSummary,
        pricing,
        pickupSchedule,
        paymentMethod,
        paymentStatus: prepared.paymentStatus,
        status: 'booking_confirmed',
        estimatedDeliveryDate: prepared.quote.estimatedDeliveryDate,
        sourceApp: 'merchant_app',
      });
      setReceiverName('');
      setReceiverMobile('');
      setReceiverAddress('');
      setReceiverCity('');
      setReceiverState('');
      setReceiverPin('');
      showToast(`Merchant AWB ${prepared.awbNumber} created!`, 'success');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create merchant shipment.');
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadManifest = () => {
    const rows = merchantBookings
      .map(
        (b) =>
          `<tr><td>${b.awbNumber}</td><td>${b.deliveryAddress.contactName} (${b.deliveryAddress.city} - ${b.deliveryAddress.pincode})</td><td>${b.parcelSummary.actualWeightKg} KG</td><td>${formatInr(b.pricing.totalAmount)}</td><td>${b.paymentMethod.toUpperCase()}</td><td>${b.status}</td></tr>`
      )
      .join('');
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>GramReach Merchant Manifest</title><style>body{font-family:sans-serif;padding:24px;color:#0f1f18}table{width:100%;border-collapse:collapse;margin-top:16px}th,td{border:1px solid #d4e0d9;padding:8px;text-align:left;font-size:13px}th{background:#064E3B;color:#fff}</style></head><body><h1>GramReach Logistics — Merchant Dispatch Manifest</h1><p>Merchant: ${merchantProfile?.fullName || ''} (${merchantProfile?.town || ''}, ${merchantProfile?.city || ''} - ${merchantProfile?.pincode || ''}) · Generated: ${new Date().toLocaleString('en-IN')}</p><table><thead><tr><th>AWB</th><th>Receiver</th><th>Weight</th><th>Freight</th><th>Payment</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table></body></html>`;
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `GramReach-Merchant-Manifest-${new Date().toISOString().slice(0, 10)}.html`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  // ===========================================================================
  // GATE 1: MERCHANT LOGIN / KYC REGISTRATION (UNAUTHENTICATED)
  // ===========================================================================
  if (!user) {
    return (
      <div className="mx-auto max-w-xl rounded-3xl border border-[#E2EAE5] bg-white p-6 shadow-sm sm:p-8">
        <div className="flex items-center gap-3.5">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#ECFDF5] text-[#064E3B]">
            <Store className="h-6 w-6" />
          </div>
          <div>
            <h1 className="font-display text-xl font-extrabold text-[#0F1F18] sm:text-2xl">
              GramReach Merchant Portal
            </h1>
            <p className="text-xs text-[#52685D]">
              Register your hub/merchant KYC to scan customer parcel QR codes, manage deliveries &amp; dispatch B2B parcels.
            </p>
          </div>
        </div>

        <div className="mt-5 flex rounded-2xl bg-[#EEF3F0] p-1">
          <button
            type="button"
            onClick={() => {
              setAuthMode('register');
              setAuthError(null);
            }}
            className={`flex-1 rounded-xl py-2.5 text-xs font-bold transition-colors ${
              authMode === 'register' ? 'bg-white text-[#064E3B] shadow-sm' : 'text-[#52685D]'
            }`}
          >
            New Merchant Register (KYC)
          </button>
          <button
            type="button"
            onClick={() => {
              setAuthMode('login');
              setAuthError(null);
            }}
            className={`flex-1 rounded-xl py-2.5 text-xs font-bold transition-colors ${
              authMode === 'login' ? 'bg-white text-[#064E3B] shadow-sm' : 'text-[#52685D]'
            }`}
          >
            Merchant Login
          </button>
        </div>

        {authError && (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
            <span>{authError}</span>
          </div>
        )}

        {authMode === 'login' ? (
          <form onSubmit={handleMerchantLogin} className="mt-5 space-y-4">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#23382E]">
                Registered Merchant Email *
              </label>
              <div className="flex items-center rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 focus-within:border-[#16A34A] focus-within:bg-white">
                <Mail className="h-4 w-4 text-[#6C8277]" />
                <input
                  type="email"
                  required
                  value={kycEmail}
                  onChange={(e) => setKycEmail(e.target.value)}
                  placeholder="merchant@example.com"
                  className="w-full bg-transparent px-3 py-3 text-sm outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#23382E]">
                Password *
              </label>
              <div className="flex items-center rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 focus-within:border-[#16A34A] focus-within:bg-white">
                <Lock className="h-4 w-4 text-[#6C8277]" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={kycPassword}
                  onChange={(e) => setKycPassword(e.target.value)}
                  placeholder="Enter password"
                  className="w-full bg-transparent px-3 py-3 text-sm outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="p-1 text-[#6C8277]"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={authBusy}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#064E3B] text-sm font-bold text-white hover:bg-[#022C22] disabled:opacity-60"
            >
              {authBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
              <span>Sign In to Merchant App</span>
            </button>
          </form>
        ) : (
          <form onSubmit={handleMerchantRegister} className="mt-5 space-y-3.5">
            <div className="grid gap-3.5 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-[#23382E]">
                  Merchant / Store Full Name *
                </label>
                <div className="flex items-center rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 focus-within:border-[#16A34A] focus-within:bg-white">
                  <UserIcon className="h-4 w-4 text-[#6C8277]" />
                  <input
                    required
                    value={kycName}
                    onChange={(e) => setKycName(e.target.value)}
                    placeholder="e.g. Sharma Hub & Traders"
                    className="w-full bg-transparent px-2.5 py-2.5 text-sm outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-[#23382E]">
                  PIN Code (6 Digits) *
                </label>
                <input
                  required
                  maxLength={6}
                  inputMode="numeric"
                  value={kycPincode}
                  onChange={(e) => setKycPincode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="e.g. 284205"
                  className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2.5 font-mono text-sm outline-none focus:border-[#16A34A] focus:bg-white"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-[#23382E]">
                  Town / Locality *
                </label>
                <input
                  required
                  value={kycTown}
                  onChange={(e) => setKycTown(e.target.value)}
                  placeholder="e.g. Mauranipur"
                  className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2.5 text-sm outline-none focus:border-[#16A34A] focus:bg-white"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-[#23382E]">
                  City / District *
                </label>
                <input
                  required
                  value={kycCity}
                  onChange={(e) => setKycCity(e.target.value)}
                  placeholder="e.g. Jhansi"
                  className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2.5 text-sm outline-none focus:border-[#16A34A] focus:bg-white"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-[#23382E]">
                  Mobile Number (Optional)
                </label>
                <input
                  type="tel"
                  maxLength={10}
                  inputMode="numeric"
                  value={kycMobile}
                  onChange={(e) => setKycMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
                  placeholder="10-digit mobile"
                  className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2.5 font-mono text-sm outline-none focus:border-[#16A34A] focus:bg-white"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-[#23382E]">
                  Aadhaar Card Number (12 Digits) *
                </label>
                <div className="flex items-center rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 focus-within:border-[#16A34A] focus-within:bg-white">
                  <CreditCard className="h-4 w-4 text-[#6C8277]" />
                  <input
                    required
                    maxLength={12}
                    inputMode="numeric"
                    value={kycAadhaar}
                    onChange={(e) => setKycAadhaar(e.target.value.replace(/\D/g, '').slice(0, 12))}
                    placeholder="Enter 12-digit Aadhaar Card number"
                    className="w-full bg-transparent px-2.5 py-2.5 font-mono text-sm tracking-wider outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-[#23382E]">
                  Email Address *
                </label>
                <input
                  type="email"
                  required
                  value={kycEmail}
                  onChange={(e) => setKycEmail(e.target.value)}
                  placeholder="merchant@example.com"
                  className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2.5 text-sm outline-none focus:border-[#16A34A] focus:bg-white"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-[#23382E]">
                  Create Password *
                </label>
                <div className="flex items-center rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 focus-within:border-[#16A34A] focus-within:bg-white">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={kycPassword}
                    onChange={(e) => setKycPassword(e.target.value)}
                    placeholder="Min 6 chars"
                    className="w-full bg-transparent py-2.5 text-sm outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="p-1 text-[#6C8277]"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={authBusy}
              className="mt-2 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#16A34A] text-sm font-bold text-white hover:bg-[#15803D] disabled:opacity-60"
            >
              {authBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
              <span>Register Merchant &amp; Open QR Scanner</span>
            </button>
          </form>
        )}
      </div>
    );
  }

  if (loadingMerchant) {
    return (
      <div className="mx-auto max-w-lg rounded-3xl border border-[#E2EAE5] bg-white p-10 text-center">
        <Loader2 className="mx-auto h-8 w-8 animate-spin text-[#16A34A]" />
        <p className="mt-3 text-sm font-semibold text-[#0F1F18]">
          Loading Merchant Hub Profile...
        </p>
      </div>
    );
  }

  // ===========================================================================
  // GATE 2: COMPLETE MERCHANT KYC FORM (IF SIGNED IN WITHOUT MERCHANT RECORD)
  // ===========================================================================
  if (!merchantProfile) {
    return (
      <div className="mx-auto max-w-xl rounded-3xl border border-[#E2EAE5] bg-white p-6 shadow-sm sm:p-8">
        <div className="flex items-center gap-3.5">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#ECFDF5] text-[#064E3B]">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <div>
            <h1 className="font-display text-xl font-extrabold text-[#0F1F18]">
              Complete Merchant KYC Registration
            </h1>
            <p className="text-xs text-[#52685D]">
              Signed in as <span className="font-mono font-semibold">{user.email}</span>. Enter your Hub Name, PIN Code, Town, City, and Aadhaar Card Number to activate QR scanning.
            </p>
          </div>
        </div>

        {authError && (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
            <span>{authError}</span>
          </div>
        )}

        <form onSubmit={handleSaveKycProfile} className="mt-5 space-y-3.5">
          <div className="grid gap-3.5 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-[#23382E]">
                Merchant / Store Full Name *
              </label>
              <input
                required
                value={kycName}
                onChange={(e) => setKycName(e.target.value)}
                placeholder="e.g. Sharma Hub & Traders"
                className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3.5 py-2.5 text-sm outline-none focus:border-[#16A34A] focus:bg-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#23382E]">
                PIN Code (6 Digits) *
              </label>
              <input
                required
                maxLength={6}
                inputMode="numeric"
                value={kycPincode}
                onChange={(e) => setKycPincode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="e.g. 284205"
                className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3.5 py-2.5 font-mono text-sm outline-none focus:border-[#16A34A] focus:bg-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#23382E]">
                Town / Locality *
              </label>
              <input
                required
                value={kycTown}
                onChange={(e) => setKycTown(e.target.value)}
                placeholder="e.g. Mauranipur"
                className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3.5 py-2.5 text-sm outline-none focus:border-[#16A34A] focus:bg-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#23382E]">
                City / District *
              </label>
              <input
                required
                value={kycCity}
                onChange={(e) => setKycCity(e.target.value)}
                placeholder="e.g. Jhansi"
                className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3.5 py-2.5 text-sm outline-none focus:border-[#16A34A] focus:bg-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#23382E]">
                Mobile Number
              </label>
              <input
                type="tel"
                maxLength={10}
                inputMode="numeric"
                value={kycMobile}
                onChange={(e) => setKycMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
                placeholder="10-digit mobile"
                className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3.5 py-2.5 font-mono text-sm outline-none focus:border-[#16A34A] focus:bg-white"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-[#23382E]">
                Aadhaar Card Number (12 Digits) *
              </label>
              <input
                required
                maxLength={12}
                inputMode="numeric"
                value={kycAadhaar}
                onChange={(e) => setKycAadhaar(e.target.value.replace(/\D/g, '').slice(0, 12))}
                placeholder="12-digit Aadhaar Card number"
                className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3.5 py-2.5 font-mono text-sm tracking-wider outline-none focus:border-[#16A34A] focus:bg-white"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-[#23382E]">
                Merchant Email *
              </label>
              <input
                type="email"
                required
                value={kycEmail}
                onChange={(e) => setKycEmail(e.target.value)}
                placeholder="merchant@example.com"
                className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3.5 py-2.5 text-sm outline-none focus:border-[#16A34A] focus:bg-white"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={authBusy}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#16A34A] text-sm font-bold text-white hover:bg-[#15803D] disabled:opacity-60"
          >
            {authBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
            <span>Submit Merchant KYC &amp; Activate Scanner</span>
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-8">
      {/* Hidden scratch container for file image QR decoding */}
      <div id="merchant-file-qr-scratch" className="hidden" />

      {/* Merchant Header */}
      <section className="flex flex-col justify-between gap-4 rounded-3xl bg-[#064E3B] p-6 text-white sm:flex-row sm:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-emerald-300">
              GramReach Merchant Hub
            </span>
            <span className="rounded-md bg-white/15 px-2 py-0.5 font-mono text-[11px] font-bold text-emerald-100">
              Aadhaar: {maskAadhaar(merchantProfile.aadhaarNumber)}
            </span>
            {!merchantProfile.isActive && (
              <span className="rounded-md bg-red-500 px-2 py-0.5 text-[11px] font-bold text-white">
                Paused by Admin
              </span>
            )}
          </div>
          <h1 className="mt-1 font-display text-2xl font-extrabold">
            {merchantProfile.fullName}
          </h1>
          <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-emerald-100/90">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
            <span>
              {merchantProfile.town}, {merchantProfile.city} – {merchantProfile.pincode}
            </span>
            <span aria-hidden="true">·</span>
            <span>{merchantProfile.email}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setKycName(merchantProfile.fullName);
              setKycPincode(merchantProfile.pincode);
              setKycTown(merchantProfile.town);
              setKycCity(merchantProfile.city);
              setKycAadhaar(merchantProfile.aadhaarNumber);
              setKycMobile((merchantProfile.mobile || '').replace(/^\+?91/, ''));
              setKycEmail(merchantProfile.email);
              setAuthError(null);
              setShowEditKycModal(true);
            }}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-white/15 px-4 text-xs font-bold text-white hover:bg-white/25"
          >
            <Edit3 className="h-3.5 w-3.5" />
            Edit KYC
          </button>
          <button
            type="button"
            onClick={() => setTab('scanner')}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#16A34A] px-4 text-xs font-bold text-white hover:bg-[#15803D]"
          >
            <QrCode className="h-4 w-4" />
            Scan Parcel QR
          </button>
        </div>
      </section>

      {/* KPI Strip */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-[#E2EAE5] bg-white p-4">
          <p className="text-xs text-[#52685D]">Scanned Parcels</p>
          <p className="mt-1 font-mono text-2xl font-extrabold tabular-nums text-[#064E3B]">
            {metrics.totalScanned}
          </p>
        </div>
        <div className="rounded-2xl border border-[#E2EAE5] bg-white p-4">
          <p className="text-xs text-[#52685D]">Pending Delivery</p>
          <p className="mt-1 font-mono text-2xl font-extrabold tabular-nums text-[#16A34A]">
            {metrics.activeScans}
          </p>
        </div>
        <div className="rounded-2xl border border-[#E2EAE5] bg-white p-4">
          <p className="text-xs text-[#52685D]">Delivered Scans</p>
          <p className="mt-1 font-mono text-2xl font-extrabold tabular-nums text-[#0F1F18]">
            {metrics.deliveredScans}
          </p>
        </div>
        <div className="rounded-2xl border border-[#E2EAE5] bg-white p-4">
          <p className="text-xs text-[#52685D]">Merchant Dispatches</p>
          <p className="mt-1 font-mono text-2xl font-extrabold tabular-nums text-amber-700">
            {metrics.totalDispatches}
          </p>
        </div>
      </section>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'scanner' as const, label: 'QR Code Scanner', icon: QrCode },
          { id: 'history' as const, label: `Scan History (${scans.length})`, icon: History },
          { id: 'overview' as const, label: `My Dispatches (${merchantBookings.length})`, icon: Package },
          { id: 'dispatch' as const, label: 'Quick Dispatch', icon: PackagePlus },
          { id: 'manifest' as const, label: 'Manifest & Labels', icon: FileSpreadsheet },
          { id: 'ledger' as const, label: 'COD & Ledger', icon: IndianRupee },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-xl px-4 text-xs font-bold transition-colors ${
                tab === item.id
                  ? 'bg-[#064E3B] text-white'
                  : 'border border-[#D4E0D9] bg-white text-[#33463D] hover:bg-[#ECFDF5]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* =================================================================== */}
      {/* TAB 1: MERCHANT QR CODE SCANNER                                     */}
      {/* =================================================================== */}
      {tab === 'scanner' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-4 rounded-3xl border border-[#E2EAE5] bg-white p-5 sm:p-6 lg:col-span-6">
            <div>
              <h2 className="font-display text-lg font-bold text-[#0F1F18]">
                Scan Customer Receipt QR (QR 2 · Merchant Hub)
              </h2>
              <p className="mt-1 text-xs text-[#52685D]">
                Scan the Merchant QR code on the customer&apos;s parcel or receipt to log it in your delivery history and automatically notify the customer of your hub location ({merchantProfile.town}, {merchantProfile.city}).
              </p>
            </div>

            {!merchantProfile.isActive && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-semibold text-amber-900">
                Your merchant account is currently marked inactive by Admin. Contact support to re-activate hub scanning.
              </div>
            )}

            {/* Camera Controls */}
            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                disabled={!merchantProfile.isActive}
                onClick={() => setCameraActive((v) => !v)}
                className={`inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl px-4 text-xs font-bold text-white transition-colors disabled:opacity-50 ${
                  cameraActive ? 'bg-red-600 hover:bg-red-700' : 'bg-[#16A34A] hover:bg-[#15803D]'
                }`}
              >
                {cameraActive ? <CameraOff className="h-4 w-4" /> : <Camera className="h-4 w-4" />}
                <span>{cameraActive ? 'Stop Camera Scanner' : 'Start Camera QR Scan'}</span>
              </button>

              <button
                type="button"
                disabled={!merchantProfile.isActive || lookingUpBooking}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-4 text-xs font-bold text-[#064E3B] hover:bg-[#ECFDF5] disabled:opacity-50"
              >
                <ImagePlus className="h-4 w-4" />
                <span>Scan Receipt Image</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleScanImageUpload}
                className="hidden"
              />
            </div>

            {/* Live Camera Container */}
            <div
              className={`overflow-hidden rounded-2xl border border-[#D4E0D9] bg-[#0F1F18] ${
                cameraActive ? 'block' : 'hidden'
              }`}
            >
              <div id="merchant-live-qr-reader" className="w-full" />
            </div>

            {/* Manual QR Code / Booking ID Fallback */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleDecodedQrPayload(manualQrInput);
              }}
              className="space-y-2 border-t border-[#EEF3F0] pt-4"
            >
              <label className="block text-xs font-semibold text-[#23382E]">
                Or Enter / Paste Merchant QR Payload or Booking ID
              </label>
              <div className="flex gap-2">
                <input
                  value={manualQrInput}
                  onChange={(e) => setManualQrInput(e.target.value)}
                  placeholder="GRL-MERCHANT:GRL-20261201-... or Booking ID"
                  className="flex-1 rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3.5 py-2.5 font-mono text-xs outline-none focus:border-[#16A34A] focus:bg-white"
                />
                <button
                  type="submit"
                  disabled={lookingUpBooking || !manualQrInput.trim() || !merchantProfile.isActive}
                  className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#064E3B] px-4 text-xs font-bold text-white hover:bg-[#022C22] disabled:opacity-50"
                >
                  {lookingUpBooking ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}
                  <span>Fetch Parcel</span>
                </button>
              </div>
            </form>

            {scannerError && (
              <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-800">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                <span>{scannerError}</span>
              </div>
            )}

            {lastScannedResult && (
              <div className="space-y-3 rounded-2xl border border-[#B7E4C7] bg-[#ECFDF5] p-4">
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#16A34A]" />
                  <div>
                    <p className="text-xs font-extrabold text-[#064E3B]">
                      Scan Recorded &amp; Customer Notified!
                    </p>
                    <p className="mt-0.5 text-xs text-[#2E5442]">
                      AWB <span className="font-mono font-bold">{lastScannedResult.awbNumber}</span> stamped at{' '}
                      <strong>{lastScannedResult.hubLocation}</strong> ({lastScannedResult.statusLabel}).
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setTab('history')}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#064E3B] px-3.5 text-xs font-bold text-white"
                  >
                    <History className="h-3.5 w-3.5" />
                    View Scan History
                  </button>
                  {lastScannedResult.customerPhone && (
                    <a
                      href={`sms:${lastScannedResult.customerPhone}?body=${encodeURIComponent(
                        `GramReach Logistics Update: Your parcel AWB ${lastScannedResult.awbNumber} was scanned at ${lastScannedResult.hubLocation}. Status: ${lastScannedResult.statusLabel}.`
                      )}`}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#16A34A] bg-white px-3 text-xs font-bold text-[#064E3B]"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      Send SMS to Customer
                    </a>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Scanned Parcel Action Card */}
          <div className="rounded-3xl border border-[#E2EAE5] bg-white p-5 sm:p-6 lg:col-span-6">
            {!scannedBooking ? (
              <div className="flex h-full min-h-[260px] flex-col items-center justify-center text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#ECFDF5] text-[#064E3B]">
                  <QrCode className="h-6 w-6" />
                </div>
                <h3 className="mt-3 font-display text-base font-bold text-[#0F1F18]">
                  Waiting for Parcel QR Scan
                </h3>
                <p className="mt-1 max-w-sm text-xs text-[#52685D]">
                  Start the camera scanner, upload a receipt image, or enter the Booking ID. Once scanned, confirm hub delivery details here to update your history and notify the customer.
                </p>
              </div>
            ) : (
              <form onSubmit={handleConfirmMerchantScan} className="space-y-4">
                <div className="flex items-start justify-between gap-3 border-b border-[#EEF3F0] pb-3">
                  <div>
                    <p className="font-mono text-xs font-bold text-[#16A34A]">
                      {scannedBooking.awbNumber} · {scannedBooking.bookingId}
                    </p>
                    <h3 className="mt-0.5 font-display text-lg font-extrabold text-[#0F1F18]">
                      {scannedBooking.pickupAddress.city} → {scannedBooking.deliveryAddress.city}
                    </h3>
                  </div>
                  <StatusIndicator status={scannedBooking.status} />
                </div>

                <div className="grid gap-3 rounded-2xl bg-[#F7F9F8] p-4 text-xs sm:grid-cols-2">
                  <div>
                    <p className="font-semibold text-[#52685D]">Deliver To (Customer Item)</p>
                    <p className="mt-0.5 font-bold text-[#0F1F18]">
                      {scannedBooking.deliveryAddress.contactName}
                    </p>
                    <p className="text-[#4A6156]">
                      {scannedBooking.deliveryAddress.houseFlat}, {scannedBooking.deliveryAddress.streetArea},{' '}
                      {scannedBooking.deliveryAddress.city} – {scannedBooking.deliveryAddress.pincode}
                    </p>
                    <p className="mt-1 font-mono text-[#064E3B]">
                      {scannedBooking.deliveryAddress.mobile}
                    </p>
                  </div>
                  <div>
                    <p className="font-semibold text-[#52685D]">Parcel &amp; Settlement</p>
                    <p className="mt-0.5 font-bold text-[#0F1F18]">
                      {scannedBooking.parcelSummary.parcelType}
                    </p>
                    <p className="text-[#4A6156]">
                      {formatWeightKg(scannedBooking.parcelSummary.actualWeightKg)} KG ·{' '}
                      {scannedBooking.parcelSummary.packageCount} pkg
                    </p>
                    <p className="mt-1 font-mono font-bold text-[#064E3B]">
                      {formatInr(scannedBooking.pricing.totalAmount)} ({scannedBooking.paymentMethod.toUpperCase()})
                    </p>
                  </div>
                </div>

                {scannedBooking.status === 'delivered' || scannedBooking.status === 'cancelled' ? (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs font-semibold text-amber-900">
                    This shipment is already <strong>{scannedBooking.status}</strong> and cannot be scanned again for hub dispatch.
                  </div>
                ) : (
                  <>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-[#23382E]">
                        Update Shipment / Hub Stage *
                      </label>
                      <CustomSelect
                        title="Select Hub Scan Stage"
                        value={scanStatus}
                        onChange={(val) => setScanStatus(val as MerchantScanStatus)}
                        options={MERCHANT_SCAN_STAGE_OPTIONS}
                        className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3.5 py-2.5 text-sm font-semibold text-[#0F1F18] hover:border-[#16A34A]"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-semibold text-[#23382E]">
                        Hub Scan Location (Sent to Customer) *
                      </label>
                      <input
                        required
                        value={scanLocationLabel}
                        onChange={(e) => setScanLocationLabel(e.target.value)}
                        placeholder={`${merchantProfile.town}, ${merchantProfile.city} (${merchantProfile.pincode})`}
                        className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3.5 py-2.5 text-sm outline-none focus:border-[#16A34A] focus:bg-white"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-semibold text-[#23382E]">
                        Customer Notification Note
                      </label>
                      <input
                        value={scanNote}
                        onChange={(e) => setScanNote(e.target.value)}
                        placeholder="Parcel received at hub and scheduled for next delivery leg"
                        className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3.5 py-2.5 text-sm outline-none focus:border-[#16A34A] focus:bg-white"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={submittingScan}
                      className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#16A34A] px-5 text-sm font-bold text-white hover:bg-[#15803D] disabled:opacity-60"
                    >
                      {submittingScan ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Send className="h-4 w-4" />
                      )}
                      <span>Confirm Scan &amp; Notify Customer</span>
                    </button>
                  </>
                )}
              </form>
            )}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 2: MERCHANT SCAN / DELIVERY HISTORY                             */}
      {/* =================================================================== */}
      {tab === 'history' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E2EAE5] bg-white p-4">
            <div className="flex flex-1 items-center rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3">
              <Search className="h-4 w-4 text-[#6C8277]" />
              <input
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Search scanned AWB, customer name, city, or hub location..."
                className="w-full bg-transparent px-2.5 py-2 text-xs outline-none"
              />
            </div>
            <p className="text-xs font-semibold text-[#52685D]">
              Showing {filteredScans.length} of {scans.length} scanned parcel{scans.length === 1 ? '' : 's'}
            </p>
          </div>

          {filteredScans.length === 0 ? (
            <div className="rounded-3xl border border-[#E2EAE5] bg-white p-10 text-center">
              <History className="mx-auto h-9 w-9 text-[#6C8277]" />
              <h2 className="mt-3 font-display text-base font-bold text-[#0F1F18]">
                No QR Scans Recorded Yet
              </h2>
              <p className="mt-1 text-xs text-[#52685D]">
                Use the QR Code Scanner tab to scan a customer&apos;s parcel QR 2. Every scanned parcel appears here for delivery tracking.
              </p>
              <button
                type="button"
                onClick={() => setTab('scanner')}
                className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#16A34A] px-5 text-xs font-bold text-white"
              >
                <QrCode className="h-4 w-4" />
                Open QR Scanner
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredScans.map((scan) => {
                const scannedTime = scan.scannedAt?.toDate
                  ? scan.scannedAt.toDate().toLocaleString('en-IN', {
                      day: 'numeric',
                      month: 'short',
                      hour: '2-digit',
                      minute: '2-digit',
                    })
                  : 'Just now';

                return (
                  <div
                    key={scan.scanId}
                    className="rounded-3xl border border-[#E2EAE5] bg-white p-5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-mono font-bold text-[#064E3B]">{scan.awbNumber}</span>
                          <span aria-hidden="true">·</span>
                          <StatusIndicator status={scan.scanStatus} />
                          <span aria-hidden="true">·</span>
                          <span className="text-[#52685D]">{scannedTime}</span>
                        </div>
                        <p className="text-sm font-bold text-[#0F1F18]">
                          Deliver to: {scan.receiverName} ({scan.receiverCity} – {scan.receiverPincode})
                        </p>
                        {scan.receiverAddress && (
                          <p className="text-xs text-[#4A6156]">{scan.receiverAddress}</p>
                        )}
                        <div className="flex flex-wrap items-center gap-3 pt-1 text-xs text-[#52685D]">
                          <span className="inline-flex items-center gap-1 font-semibold text-[#064E3B]">
                            <MapPin className="h-3.5 w-3.5 text-[#16A34A]" />
                            Hub: {scan.locationLabel}
                          </span>
                          <span>
                            {formatWeightKg(scan.parcelWeightKg)} KG · {formatInr(scan.totalAmount)} ({scan.paymentMethod.toUpperCase()})
                          </span>
                          {scan.receiverMobile && (
                            <a
                              href={`tel:${scan.receiverMobile}`}
                              className="inline-flex items-center gap-1 font-mono font-bold text-[#16A34A]"
                            >
                              <Phone className="h-3 w-3" />
                              {scan.receiverMobile}
                            </a>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <CustomSelect
                          title="Update Delivery Status"
                          disabled={updatingScanId === scan.scanId || scan.scanStatus === 'delivered'}
                          value={scan.scanStatus}
                          onChange={async (val) => {
                            setUpdatingScanId(scan.scanId);
                            try {
                              await merchantUpdateScanHistoryStatus({
                                scan,
                                nextStatus: val as MerchantScanStatus,
                              });
                              showToast(`Updated ${scan.awbNumber} & notified customer.`, 'success');
                            } catch (err) {
                              showToast(
                                err instanceof Error ? err.message : 'Unable to update scan status.',
                                'error'
                              );
                            } finally {
                              setUpdatingScanId(null);
                            }
                          }}
                          options={MERCHANT_SCAN_STAGE_OPTIONS}
                          className="min-h-[40px] rounded-xl border border-[#16A34A] bg-[#ECFDF5] px-3 text-xs font-bold text-[#064E3B]"
                        />

                        <button
                          type="button"
                          onClick={() =>
                            void openPrintLabelModal(
                              scan.awbNumber,
                              scan.bookingId,
                              scan.receiverName,
                              `${scan.receiverCity} – ${scan.receiverPincode}`
                            )
                          }
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3.5 text-xs font-semibold text-[#064E3B] hover:bg-[#ECFDF5]"
                        >
                          <Printer className="h-3.5 w-3.5" />
                          Print Label
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 3: MERCHANT DISPATCH OVERVIEW                                   */}
      {/* =================================================================== */}
      {tab === 'overview' && (
        <div className="space-y-3">
          {merchantBookings.length === 0 ? (
            <div className="rounded-3xl border border-[#E2EAE5] bg-white p-8 text-center">
              <Package className="mx-auto h-8 w-8 text-[#6C8277]" />
              <h2 className="mt-3 font-display text-base font-bold text-[#0F1F18]">
                No merchant dispatches created yet
              </h2>
              <p className="mt-1 text-xs text-[#52685D]">
                Create a B2B parcel order at {formatInr(ratePerKg)}/KG using Quick Dispatch.
              </p>
              <button
                type="button"
                onClick={() => setTab('dispatch')}
                className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#16A34A] px-5 text-xs font-bold text-white hover:bg-[#15803D]"
              >
                <PackagePlus className="h-4 w-4" />
                Create First Dispatch
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[#EEF3F0] overflow-hidden rounded-3xl border border-[#E2EAE5] bg-white">
              {merchantBookings.map((b) => (
                <div
                  key={b.bookingId}
                  className="flex flex-wrap items-center justify-between gap-3 p-4 sm:px-6"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono font-bold text-[#064E3B]">{b.awbNumber}</span>
                      <span aria-hidden="true">·</span>
                      <StatusIndicator status={b.status} />
                    </div>
                    <p className="mt-1 text-sm font-bold text-[#0F1F18]">
                      To {b.deliveryAddress.contactName} ({b.deliveryAddress.city} – {b.deliveryAddress.pincode})
                    </p>
                    <p className="text-xs text-[#52685D] tabular-nums">
                      {formatWeightKg(b.parcelSummary.actualWeightKg)} KG · {formatInr(b.pricing.totalAmount)} ({b.paymentMethod.toUpperCase()})
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        void openPrintLabelModal(
                          b.awbNumber,
                          b.bookingId,
                          b.deliveryAddress.contactName,
                          `${b.deliveryAddress.city} – ${b.deliveryAddress.pincode}`,
                          b
                        )
                      }
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#064E3B] px-3.5 text-xs font-bold text-white hover:bg-[#022C22]"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      Print Label
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadBookingReceipt(b)}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3.5 text-xs font-semibold text-[#064E3B] hover:bg-[#ECFDF5]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Receipt
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 4: QUICK DISPATCH                                               */}
      {/* =================================================================== */}
      {tab === 'dispatch' && (
        <div className="space-y-5">
          {lastCreated && (
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-[#B7E4C7] bg-[#ECFDF5] p-5">
              <div className="flex items-center gap-3">
                <CheckCircle2 className="h-7 w-7 text-[#16A34A]" />
                <div>
                  <p className="text-xs font-bold text-[#15803D]">Merchant AWB Generated</p>
                  <p className="font-mono text-lg font-extrabold text-[#064E3B]">
                    {lastCreated.awbNumber} · {formatInr(lastCreated.pricing.totalAmount)}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <div className="rounded-xl bg-white p-2 text-center">
                  <QRCodeSVG
                    value={buildCustomerTrackQrValue(lastCreated.awbNumber)}
                    size={54}
                    fgColor="#064E3B"
                  />
                  <p className="mt-0.5 text-[9px] font-bold text-[#064E3B]">Track QR</p>
                </div>
                <div className="rounded-xl bg-white p-2 text-center">
                  <QRCodeSVG
                    value={buildMerchantScanQrValue(lastCreated.bookingId, lastCreated.awbNumber)}
                    size={54}
                    fgColor="#0F1F18"
                  />
                  <p className="mt-0.5 text-[9px] font-bold text-[#0F1F18]">Merchant QR</p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void openPrintLabelModal(
                      lastCreated.awbNumber,
                      lastCreated.bookingId,
                      lastCreated.deliveryAddress.contactName,
                      `${lastCreated.deliveryAddress.city} – ${lastCreated.deliveryAddress.pincode}`,
                      lastCreated
                    )
                  }
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#064E3B] px-4 text-xs font-bold text-white"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Print Label
                </button>
              </div>
            </div>
          )}

          <form
            onSubmit={handleQuickDispatch}
            className="space-y-5 rounded-3xl border border-[#E2EAE5] bg-white p-5 sm:p-7"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-display text-lg font-bold text-[#0F1F18]">
                Quick Merchant Shipment Booking
              </h2>
              <span className="font-mono text-xs font-bold text-[#15803D]">
                Flat Rate: {formatInr(ratePerKg)}/KG
              </span>
            </div>

            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-800">
                {error}
              </div>
            )}

            <div className="grid gap-5 lg:grid-cols-2">
              <div className="space-y-3 rounded-2xl border border-[#EEF3F0] bg-[#F7F9F8] p-4">
                <p className="text-xs font-bold uppercase tracking-wider text-[#064E3B]">
                  1. Merchant Warehouse / Pickup
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <input
                    required
                    value={senderName}
                    onChange={(e) => setSenderName(e.target.value)}
                    placeholder="Store / Sender Name *"
                    className="rounded-xl border border-[#D4E0D9] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#16A34A]"
                  />
                  <input
                    required
                    value={senderMobile}
                    onChange={(e) => setSenderMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
                    placeholder="10-Digit Mobile *"
                    className="rounded-xl border border-[#D4E0D9] bg-white px-3 py-2.5 font-mono text-sm outline-none focus:border-[#16A34A]"
                  />
                  <input
                    required
                    value={senderAddress}
                    onChange={(e) => setSenderAddress(e.target.value)}
                    placeholder="Warehouse Street / Area *"
                    className="sm:col-span-2 rounded-xl border border-[#D4E0D9] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#16A34A]"
                  />
                  <input
                    value={senderCity}
                    onChange={(e) => setSenderCity(e.target.value)}
                    placeholder="City (auto from PIN if blank)"
                    className="rounded-xl border border-[#D4E0D9] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#16A34A]"
                  />
                  <input
                    required
                    maxLength={6}
                    value={senderPin}
                    onChange={(e) => setSenderPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="Pickup PIN (e.g. 110001) *"
                    className="rounded-xl border border-[#D4E0D9] bg-white px-3 py-2.5 font-mono text-sm outline-none focus:border-[#16A34A]"
                  />
                </div>
              </div>

              <div className="space-y-3 rounded-2xl border border-[#EEF3F0] bg-[#F7F9F8] p-4">
                <p className="text-xs font-bold uppercase tracking-wider text-[#064E3B]">
                  2. Customer Delivery Address
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <input
                    required
                    value={receiverName}
                    onChange={(e) => setReceiverName(e.target.value)}
                    placeholder="Buyer / Receiver Name *"
                    className="rounded-xl border border-[#D4E0D9] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#16A34A]"
                  />
                  <input
                    required
                    value={receiverMobile}
                    onChange={(e) => setReceiverMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
                    placeholder="10-Digit Mobile *"
                    className="rounded-xl border border-[#D4E0D9] bg-white px-3 py-2.5 font-mono text-sm outline-none focus:border-[#16A34A]"
                  />
                  <input
                    required
                    value={receiverAddress}
                    onChange={(e) => setReceiverAddress(e.target.value)}
                    placeholder="Customer House / Street *"
                    className="sm:col-span-2 rounded-xl border border-[#D4E0D9] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#16A34A]"
                  />
                  <input
                    value={receiverCity}
                    onChange={(e) => setReceiverCity(e.target.value)}
                    placeholder="City (auto from PIN if blank)"
                    className="rounded-xl border border-[#D4E0D9] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#16A34A]"
                  />
                  <input
                    required
                    maxLength={6}
                    value={receiverPin}
                    onChange={(e) => setReceiverPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="Delivery PIN (e.g. 400001) *"
                    className="rounded-xl border border-[#D4E0D9] bg-white px-3 py-2.5 font-mono text-sm outline-none focus:border-[#16A34A]"
                  />
                </div>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#23382E]">
                  Parcel Weight (KG) *
                </label>
                <input
                  type="number"
                  step="any"
                  min="0.01"
                  max="5000"
                  required
                  value={weightKg}
                  onChange={(e) => setWeightKg(e.target.value)}
                  className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3.5 py-2.5 font-mono text-sm font-bold outline-none focus:border-[#16A34A] focus:bg-white"
                />
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {QUICK_WEIGHTS.map((wt) => (
                    <button
                      key={wt}
                      type="button"
                      onClick={() => setWeightKg(String(wt))}
                      className="rounded-lg border border-[#D4E0D9] px-2 py-1 text-[11px] font-bold text-[#064E3B] hover:bg-[#ECFDF5]"
                    >
                      {wt} KG
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-[#23382E]">
                  Category &amp; Boxes
                </label>
                <div className="flex gap-2">
                  <input
                    value={parcelType}
                    onChange={(e) => setParcelType(e.target.value)}
                    className="flex-1 rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2.5 text-sm outline-none focus:border-[#16A34A] focus:bg-white"
                  />
                  <input
                    type="number"
                    min="1"
                    max="50"
                    value={packageCount}
                    onChange={(e) => setPackageCount(e.target.value)}
                    className="w-16 rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-2.5 py-2.5 font-mono text-sm outline-none focus:border-[#16A34A] focus:bg-white"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-[#23382E]">
                  Settlement Mode
                </label>
                <CustomSelect
                  title="Select Settlement Mode"
                  value={paymentMethod}
                  onChange={(val) => setPaymentMethod(val as PaymentMethod)}
                  options={[{ value: 'cod', label: 'Cash on Delivery (COD)' }]}
                  className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3.5 py-2.5 text-sm font-semibold text-[#0F1F18] hover:border-[#16A34A]"
                />
                <p className="mt-1.5 text-[11px] text-[#52685D]">
                  Same {formatInr(ratePerKg)}/KG rate with zero extra COD fee.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-[#ECFDF5] p-4">
              <div>
                <p className="text-xs font-semibold text-[#2E5442]">
                  {formatWeightKg(numericWeight)} KG × {formatInr(ratePerKg)}/KG
                </p>
                <p className="font-display text-2xl font-extrabold tabular-nums text-[#064E3B]">
                  {formatInr(estimatedTotal)}
                </p>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#16A34A] px-6 text-sm font-bold text-white hover:bg-[#15803D] disabled:opacity-60"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Truck className="h-4 w-4" />}
                <span>Generate AWB &amp; Dispatch</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 5: MANIFEST & LABELS                                            */}
      {/* =================================================================== */}
      {tab === 'manifest' && (
        <div className="space-y-4 rounded-3xl border border-[#E2EAE5] bg-white p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold text-[#0F1F18]">
                Dispatch Manifest &amp; AWB QR Labels
              </h2>
              <p className="text-xs text-[#52685D]">
                Export a complete pickup manifest or print Dual-QR labels.
              </p>
            </div>
            <button
              type="button"
              disabled={merchantBookings.length === 0}
              onClick={handleDownloadManifest}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#064E3B] px-5 text-xs font-bold text-white hover:bg-[#022C22] disabled:opacity-50"
            >
              <FileSpreadsheet className="h-4 w-4" />
              Download Dispatch Manifest
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {merchantBookings.map((b) => (
              <div
                key={b.bookingId}
                className="flex flex-col justify-between gap-3 rounded-2xl border border-[#E2EAE5] bg-[#F7F9F8] p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-mono text-xs font-bold text-[#064E3B]">{b.awbNumber}</p>
                    <p className="mt-1 truncate text-xs font-semibold text-[#0F1F18]">
                      {b.deliveryAddress.contactName}
                    </p>
                    <p className="text-[11px] text-[#52685D]">
                      {b.deliveryAddress.city} – {b.deliveryAddress.pincode} · {formatWeightKg(b.parcelSummary.actualWeightKg)} KG
                    </p>
                  </div>
                  <div className="shrink-0 rounded-lg bg-white p-1.5">
                    <QRCodeSVG
                      value={buildMerchantScanQrValue(b.bookingId, b.awbNumber)}
                      size={52}
                      fgColor="#064E3B"
                    />
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void openPrintLabelModal(
                      b.awbNumber,
                      b.bookingId,
                      b.deliveryAddress.contactName,
                      `${b.deliveryAddress.city} – ${b.deliveryAddress.pincode}`,
                      b
                    )
                  }
                  className="inline-flex min-h-[36px] w-full items-center justify-center gap-1.5 rounded-xl border border-[#D4E0D9] bg-white text-xs font-bold text-[#064E3B] hover:bg-[#ECFDF5]"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Print Label
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 6: COD & LEDGER                                                 */}
      {/* =================================================================== */}
      {tab === 'ledger' && (
        <div className="rounded-3xl border border-[#E2EAE5] bg-white p-6">
          <div className="flex items-center gap-2.5">
            <IndianRupee className="h-5 w-5 text-[#16A34A]" />
            <h2 className="font-display text-lg font-bold text-[#0F1F18]">
              Merchant Freight &amp; COD Settlement Ledger
            </h2>
          </div>
          <p className="mt-1 text-xs text-[#52685D] tabular-nums">
            Pending COD Remittance: <strong>{formatInr(metrics.codPending)}</strong>
          </p>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E2EAE5] text-[#52685D]">
                  <th className="py-2.5 pr-4">AWB</th>
                  <th className="py-2.5 pr-4">Destination</th>
                  <th className="py-2.5 pr-4">Weight</th>
                  <th className="py-2.5 pr-4">Amount</th>
                  <th className="py-2.5">Payment Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF3F0]">
                {merchantBookings.map((b) => (
                  <tr key={b.bookingId}>
                    <td className="py-3 pr-4 font-mono font-semibold text-[#064E3B]">{b.awbNumber}</td>
                    <td className="py-3 pr-4">{b.deliveryAddress.city} ({b.deliveryAddress.pincode})</td>
                    <td className="py-3 pr-4 font-mono tabular-nums">{formatWeightKg(b.parcelSummary.actualWeightKg)} KG</td>
                    <td className="py-3 pr-4 font-mono font-bold tabular-nums">{formatInr(b.pricing.totalAmount)}</td>
                    <td className="py-3 uppercase font-semibold text-[#33463D]">
                      {b.paymentStatus.replace('_', ' ')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* EDIT KYC MODAL                                                      */}
      {/* =================================================================== */}
      {showEditKycModal && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#022C22]/50 p-0 backdrop-blur-sm sm:items-center sm:p-4">
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-6 shadow-2xl sm:rounded-3xl">
            <div className="flex items-center justify-between border-b border-[#EEF3F0] pb-3">
              <h3 className="font-display text-lg font-extrabold text-[#0F1F18]">
                Update Merchant KYC Details
              </h3>
              <button
                type="button"
                onClick={() => setShowEditKycModal(false)}
                className="flex h-9 w-9 items-center justify-center rounded-xl text-[#4A6156] hover:bg-[#EEF3F0]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {authError && (
              <div className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-800">
                {authError}
              </div>
            )}

            <form onSubmit={handleSaveKycProfile} className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#23382E]">Merchant Name *</label>
                <input
                  required
                  value={kycName}
                  onChange={(e) => setKycName(e.target.value)}
                  className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2.5 text-sm outline-none focus:border-[#16A34A] focus:bg-white"
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#23382E]">PIN Code *</label>
                  <input
                    required
                    maxLength={6}
                    value={kycPincode}
                    onChange={(e) => setKycPincode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2.5 font-mono text-sm outline-none focus:border-[#16A34A] focus:bg-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#23382E]">Town *</label>
                  <input
                    required
                    value={kycTown}
                    onChange={(e) => setKycTown(e.target.value)}
                    className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2.5 text-sm outline-none focus:border-[#16A34A] focus:bg-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#23382E]">City *</label>
                  <input
                    required
                    value={kycCity}
                    onChange={(e) => setKycCity(e.target.value)}
                    className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2.5 text-sm outline-none focus:border-[#16A34A] focus:bg-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#23382E]">Mobile</label>
                  <input
                    maxLength={10}
                    value={kycMobile}
                    onChange={(e) => setKycMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
                    className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2.5 font-mono text-sm outline-none focus:border-[#16A34A] focus:bg-white"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#23382E]">Aadhaar Card Number *</label>
                <input
                  required
                  maxLength={12}
                  value={kycAadhaar}
                  onChange={(e) => setKycAadhaar(e.target.value.replace(/\D/g, '').slice(0, 12))}
                  className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2.5 font-mono text-sm outline-none focus:border-[#16A34A] focus:bg-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#23382E]">Email *</label>
                <input
                  type="email"
                  required
                  value={kycEmail}
                  onChange={(e) => setKycEmail(e.target.value)}
                  className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2.5 text-sm outline-none focus:border-[#16A34A] focus:bg-white"
                />
              </div>
              <button
                type="submit"
                disabled={authBusy}
                className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#064E3B] text-sm font-bold text-white hover:bg-[#022C22] disabled:opacity-60"
              >
                {authBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                <span>Save KYC Changes</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* PRINT QR LABEL MODAL                                                */}
      {/* =================================================================== */}
      {labelPreview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#022C22]/55 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-3xl bg-white p-6 text-center shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#EEF3F0] pb-3">
              <p className="font-display text-sm font-extrabold text-[#064E3B]">
                GramReach Shipping QR Label
              </p>
              <button
                type="button"
                onClick={() => setLabelPreview(null)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[#4A6156] hover:bg-[#EEF3F0]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 rounded-2xl border-2 border-[#064E3B] bg-[#F7F9F8] p-4">
              <p className="font-mono text-base font-extrabold text-[#064E3B]">
                {labelPreview.awbNumber}
              </p>
              <p className="text-[11px] font-mono text-[#52685D]">{labelPreview.bookingId}</p>
              <img
                src={labelPreview.qrDataUrl}
                alt={`Shipping Label QR for ${labelPreview.awbNumber}`}
                className="mx-auto my-3 h-44 w-44 rounded-xl bg-white p-2"
              />
              <p className="text-xs font-bold text-[#0F1F18]">{labelPreview.receiverName}</p>
              <p className="text-xs text-[#4A6156]">{labelPreview.destination}</p>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <a
                href={labelPreview.qrDataUrl}
                download={`GramReach-Label-${labelPreview.awbNumber}.png`}
                className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#16A34A] px-3 text-xs font-bold text-white"
              >
                <Download className="h-3.5 w-3.5" />
                Save QR PNG
              </a>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#064E3B] px-3 text-xs font-bold text-white"
              >
                <Printer className="h-3.5 w-3.5" />
                Print
              </button>
            </div>
            {labelPreview.booking && (
              <button
                type="button"
                onClick={() => labelPreview.booking && void downloadBookingReceipt(labelPreview.booking)}
                className="mt-2.5 flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl border border-[#D4E0D9] text-xs font-semibold text-[#064E3B] hover:bg-[#ECFDF5]"
              >
                <Download className="h-3.5 w-3.5" />
                Download Full Dual-QR Receipt
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
