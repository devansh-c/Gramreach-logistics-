import React, { useEffect, useMemo, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Calendar,
  Calculator,
  CheckCircle2,
  CreditCard,
  Download,
  IndianRupee,
  Loader2,
  MapPin,
  Navigation,
  Package,
  ShieldAlert,
  Truck,
  Upload,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  calculateShippingRates,
  checkPincodeServiceability,
  createRazorpayOrder,
  prepareBookingOnServer,
  reverseGeocodeCoords,
  verifyRazorpayPayment,
} from '../lib/api';
import {
  calculateFlatDeliveryCharge,
  formatInr,
  formatWeightKg,
} from '../lib/currency';
import { createBookingAtomic, saveCustomerAddress } from '../lib/firestoreService';
import { downloadBookingReceipt } from '../lib/receipt';
import { PickupLocationMap } from './GoogleMapsWrapper';
import type {
  BookingAddressSnapshot,
  BookingRecord,
  PaymentMethod,
  SavedAddress,
  ServiceQuote,
} from '../types/logistics';

const PARCEL_TYPES = [
  'Documents & Papers',
  'Apparel & Textiles',
  'Electronics & Gadgets',
  'Home & Kitchen',
  'Books & Stationery',
  'Medicines & Healthcare',
  'Packaged Food (Non-Perishable)',
  'Spare Parts & Tools',
  'Other',
];

const STEPS = [
  { num: 1, label: 'Pickup' },
  { num: 2, label: 'Delivery' },
  { num: 3, label: 'Parcel' },
  { num: 4, label: 'Price' },
  { num: 5, label: 'Schedule' },
  { num: 6, label: 'Payment' },
  { num: 7, label: 'Confirmed' },
];

function getNextSevenDays(): Array<{ iso: string; dayShort: string; dateNum: string; fullLabel: string }> {
  const list = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date();
    d.setDate(d.getDate() + i);
    const iso = d.toISOString().slice(0, 10);
    list.push({
      iso,
      dayShort: i === 0 ? 'Today' : d.toLocaleDateString('en-IN', { weekday: 'short' }),
      dateNum: d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }),
      fullLabel: d.toLocaleDateString('en-IN', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      }),
    });
  }
  return list;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open: () => void };
  }
}

export function BookParcelFlow() {
  const {
    user,
    profile,
    addresses,
    publicConfig,
    ratePerKg,
    prefillBookingAddress,
    clearPrefillBookingAddress,
    preselectedServiceCode,
    clearPreselectedService,
    prefillCalculatorBooking,
    clearPrefillCalculatorBooking,
    setShowAuthModal,
    openTrackShipment,
    showToast,
  } = useApp();

  const [step, setStep] = useState(1);
  const [transferredFromCalculator, setTransferredFromCalculator] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Step 1: Pickup Address
  const [pickup, setPickup] = useState<BookingAddressSnapshot>({
    contactName: profile?.fullName || '',
    mobile: (profile?.mobile || '').replace(/^\+?91/, ''),
    houseFlat: '',
    streetArea: '',
    landmark: '',
    city: '',
    state: '',
    pincode: '',
    instructions: '',
    lat: null,
    lng: null,
  });
  const [savePickupAddr, setSavePickupAddr] = useState(true);
  const [pickupPinInfo, setPickupPinInfo] = useState<ServiceQuote['pickupRegion'] | null>(null);
  const [gpsLoading, setGpsLoading] = useState(false);

  // Step 2: Delivery Address
  const [delivery, setDelivery] = useState<BookingAddressSnapshot>({
    contactName: '',
    mobile: '',
    houseFlat: '',
    streetArea: '',
    landmark: '',
    city: '',
    state: '',
    pincode: '',
    instructions: '',
    lat: null,
    lng: null,
  });
  const [saveDeliveryAddr, setSaveDeliveryAddr] = useState(true);
  const [deliveryPinInfo, setDeliveryPinInfo] = useState<ServiceQuote['deliveryRegion'] | null>(null);

  // Step 3: Parcel Details
  const [parcelType, setParcelType] = useState(PARCEL_TYPES[0]);
  const [description, setDescription] = useState('');
  const [actualWeightKg, setActualWeightKg] = useState('1.0');
  const [lengthCm, setLengthCm] = useState('25');
  const [widthCm, setWidthCm] = useState('20');
  const [heightCm, setHeightCm] = useState('12');
  const [packageCount, setPackageCount] = useState('1');
  const [isFragile, setIsFragile] = useState(false);
  const [declaredValue, setDeclaredValue] = useState('1000');
  const [photoPreviewName, setPhotoPreviewName] = useState('');

  // Step 4: Server-Calculated Quotes
  const [quotes, setQuotes] = useState<ServiceQuote[]>([]);
  const [selectedServiceCode, setSelectedServiceCode] = useState<string>(
    preselectedServiceCode || 'courier_standard'
  );
  const [distanceKm, setDistanceKm] = useState<number>(0);

  // Step 5: Pickup Schedule
  const nextDays = useMemo(() => getNextSevenDays(), []);
  const [scheduledDate, setScheduledDate] = useState(nextDays[0].fullLabel);
  const [timeSlot, setTimeSlot] = useState(
    publicConfig?.support.pickupTimeSlots?.[0]?.label || '09:00 AM – 12:00 PM'
  );
  const [doorstepPickup, setDoorstepPickup] = useState(true);

  // Step 6: Payment
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cod');
  const [idempotencyKey, setIdempotencyKey] = useState(
    () => `idem_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`
  );

  // Step 7: Confirmed Booking
  const [confirmedBooking, setConfirmedBooking] = useState<BookingRecord | null>(null);

  // Sync customer name/phone into pickup default when profile loads
  useEffect(() => {
    if (profile && !pickup.contactName) {
      setPickup((prev) => ({
        ...prev,
        contactName: prev.contactName || profile.fullName || '',
        mobile: prev.mobile || (profile.mobile || '').replace(/^\+?91/, ''),
      }));
    }
  }, [profile, pickup.contactName]);

  // Apply shortcut prefill address if triggered from Dashboard
  useEffect(() => {
    if (!prefillBookingAddress) return;
    const a = prefillBookingAddress.address;
    const snap: BookingAddressSnapshot = {
      contactName: a.contactName,
      mobile: a.mobile.replace(/^\+?91/, ''),
      houseFlat: a.houseFlat,
      streetArea: a.streetArea,
      landmark: a.landmark || '',
      city: a.city,
      state: a.state,
      pincode: a.pincode,
      instructions: a.instructions || '',
      lat: a.lat ?? null,
      lng: a.lng ?? null,
    };
    if (prefillBookingAddress.role === 'pickup') {
      setPickup(snap);
      setSavePickupAddr(false);
    } else {
      setDelivery(snap);
      setSaveDeliveryAddr(false);
    }
    clearPrefillBookingAddress();
  }, [prefillBookingAddress, clearPrefillBookingAddress]);

  useEffect(() => {
    if (preselectedServiceCode) {
      setSelectedServiceCode(preselectedServiceCode);
      clearPreselectedService();
    }
  }, [preselectedServiceCode, clearPreselectedService]);

  // Apply parcel weight & calculated price transferred from Home Delivery Charge Calculator
  useEffect(() => {
    if (!prefillCalculatorBooking) return;
    setActualWeightKg(String(prefillCalculatorBooking.weightKg));
    setTransferredFromCalculator(true);
    setConfirmedBooking(null);
    setStep(1);
    setError(null);
    showToast(
      `Transferred ${formatWeightKg(prefillCalculatorBooking.weightKg)} KG · ${formatInr(prefillCalculatorBooking.estimatedCharge)} (${formatInr(prefillCalculatorBooking.ratePerKg)}/KG)`,
      'success'
    );
    clearPrefillCalculatorBooking();
  }, [prefillCalculatorBooking, clearPrefillCalculatorBooking, showToast]);

  // Auto-check Pickup PIN serviceability
  useEffect(() => {
    if (!/^[1-9]\d{5}$/.test(pickup.pincode.trim())) {
      setPickupPinInfo(null);
      return;
    }
    let cancelled = false;
    checkPincodeServiceability(pickup.pincode)
      .then((res) => {
        if (cancelled) return;
        setPickupPinInfo(res.region);
        setPickup((prev) => ({
          ...prev,
          city: prev.city || res.region.city,
          state: prev.state || res.region.state,
          lat: prev.lat ?? res.region.lat,
          lng: prev.lng ?? res.region.lng,
        }));
        setDoorstepPickup(res.region.pickupAvailable);
      })
      .catch(() => {
        if (!cancelled) setPickupPinInfo(null);
      });
    return () => {
      cancelled = true;
    };
  }, [pickup.pincode]);

  // Auto-check Delivery PIN serviceability
  useEffect(() => {
    if (!/^[1-9]\d{5}$/.test(delivery.pincode.trim())) {
      setDeliveryPinInfo(null);
      return;
    }
    let cancelled = false;
    checkPincodeServiceability(delivery.pincode)
      .then((res) => {
        if (cancelled) return;
        setDeliveryPinInfo(res.region);
        setDelivery((prev) => ({
          ...prev,
          city: prev.city || res.region.city,
          state: prev.state || res.region.state,
          lat: prev.lat ?? res.region.lat,
          lng: prev.lng ?? res.region.lng,
        }));
      })
      .catch(() => {
        if (!cancelled) setDeliveryPinInfo(null);
      });
    return () => {
      cancelled = true;
    };
  }, [delivery.pincode]);

  const selectedQuote = useMemo(
    () => quotes.find((q) => q.serviceCode === selectedServiceCode && q.available) || quotes.find((q) => q.available) || null,
    [quotes, selectedServiceCode]
  );

  // Live flat-rate delivery charge preview (Parcel Weight KG × ratePerKg)
  const numericActualWeight = useMemo(() => {
    const val = Number(actualWeightKg);
    return Number.isFinite(val) && val > 0 ? val : 0;
  }, [actualWeightKg]);

  const liveEstimatedCharge = useMemo(
    () => calculateFlatDeliveryCharge(numericActualWeight, ratePerKg),
    [numericActualWeight, ratePerKg]
  );

  const applySavedAddress = (target: 'pickup' | 'delivery', addr: SavedAddress) => {
    const snap: BookingAddressSnapshot = {
      contactName: addr.contactName,
      mobile: addr.mobile.replace(/^\+?91/, ''),
      houseFlat: addr.houseFlat,
      streetArea: addr.streetArea,
      landmark: addr.landmark || '',
      city: addr.city,
      state: addr.state,
      pincode: addr.pincode,
      instructions: addr.instructions || '',
      lat: addr.lat ?? null,
      lng: addr.lng ?? null,
    };
    if (target === 'pickup') {
      setPickup(snap);
      setSavePickupAddr(false);
    } else {
      setDelivery(snap);
      setSaveDeliveryAddr(false);
    }
  };

  const handleUseCurrentGps = () => {
    if (!navigator.geolocation) {
      showToast('GPS geolocation is not supported on this device.', 'error');
      return;
    }
    setGpsLoading(true);
    setError(null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        setPickup((prev) => ({ ...prev, lat, lng }));
        try {
          const geo = await reverseGeocodeCoords(lat, lng);
          setPickup((prev) => ({
            ...prev,
            houseFlat: geo.houseFlat || prev.houseFlat,
            streetArea: geo.streetArea || prev.streetArea,
            city: geo.city || prev.city,
            state: geo.state || prev.state,
            pincode: geo.pincode || prev.pincode,
            lat,
            lng,
          }));
          showToast('Pickup address filled from GPS location.', 'success');
        } catch {
          showToast('GPS coordinates pinned. Please complete street and PIN details.', 'info');
        } finally {
          setGpsLoading(false);
        }
      },
      () => {
        setGpsLoading(false);
        showToast('Location access denied. Please enter your pickup address or tap the map.', 'info');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleMapTap = async ({ lat, lng }: { lat: number; lng: number }) => {
    setPickup((prev) => ({ ...prev, lat, lng }));
    try {
      const geo = await reverseGeocodeCoords(lat, lng);
      setPickup((prev) => ({
        ...prev,
        streetArea: geo.streetArea || prev.streetArea,
        city: geo.city || prev.city,
        state: geo.state || prev.state,
        pincode: geo.pincode || prev.pincode,
      }));
    } catch {
      // Keep coordinates even if reverse geocode fails or quota hits
    }
  };

  const validateAddress = (addr: BookingAddressSnapshot, roleLabel: string): string | null => {
    if (addr.contactName.trim().length < 2) return `Please enter ${roleLabel} name.`;
    const digits = addr.mobile.replace(/\D/g, '').slice(-10);
    if (!/^[6-9]\d{9}$/.test(digits)) return `Please enter a valid 10-digit ${roleLabel} mobile number.`;
    if (addr.houseFlat.trim().length < 1) return `Please enter ${roleLabel} House / Flat number.`;
    if (addr.streetArea.trim().length < 2) return `Please enter ${roleLabel} Street / Area.`;
    if (addr.city.trim().length < 2) return `Please enter ${roleLabel} City.`;
    if (addr.state.trim().length < 2) return `Please enter ${roleLabel} State.`;
    if (!/^[1-9]\d{5}$/.test(addr.pincode.trim())) return `Please enter a valid 6-digit Indian PIN code for ${roleLabel}.`;
    return null;
  };

  const handleNext = async () => {
    setError(null);

    if (step === 1) {
      const msg = validateAddress(pickup, 'sender');
      if (msg) return setError(msg);
      setStep(2);
      return;
    }

    if (step === 2) {
      const msg = validateAddress(delivery, 'receiver');
      if (msg) return setError(msg);
      setStep(3);
      return;
    }

    if (step === 3) {
      const wt = Number(actualWeightKg);
      const l = Number(lengthCm);
      const w = Number(widthCm);
      const h = Number(heightCm);
      const cnt = Number(packageCount);
      if (!Number.isFinite(wt) || wt <= 0 || wt > 5000) {
        return setError('Parcel weight must be greater than 0 KG (up to 5,000 KG).');
      }
      if (!Number.isFinite(l) || l <= 0 || !Number.isFinite(w) || w <= 0 || !Number.isFinite(h) || h <= 0) {
        return setError('Please enter valid parcel dimensions in centimeters.');
      }
      if (!Number.isFinite(cnt) || cnt < 1 || cnt > 50) {
        return setError('Number of packages must be between 1 and 50.');
      }

      setBusy(true);
      try {
        const res = await calculateShippingRates({
          pickupPincode: pickup.pincode.trim(),
          deliveryPincode: delivery.pincode.trim(),
          actualWeightKg: wt,
          lengthCm: l,
          widthCm: w,
          heightCm: h,
          packageCount: Math.round(cnt),
          isFragile,
          declaredValue: Number(declaredValue) || 0,
          paymentMethod,
        });
        setQuotes(res.quotes);
        setDistanceKm(res.distanceKm);
        const preferred = res.quotes.find((q) => q.serviceCode === selectedServiceCode && q.available);
        const firstAvail = preferred || res.quotes.find((q) => q.available);
        if (firstAvail) {
          setSelectedServiceCode(firstAvail.serviceCode);
          if (!firstAvail.codAllowed) {
            setPaymentMethod('online');
          }
        }
        setStep(4);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to calculate shipping rates.');
      } finally {
        setBusy(false);
      }
      return;
    }

    if (step === 4) {
      if (!selectedQuote) {
        return setError('Please select an available shipping service.');
      }
      setStep(5);
      return;
    }

    if (step === 5) {
      if (!scheduledDate || !timeSlot) {
        return setError('Please choose a pickup date and time slot.');
      }
      setStep(6);
      return;
    }
  };

  const persistConfirmedBooking = async (
    method: PaymentMethod,
    razorpayProof?: {
      razorpayOrderId: string;
      razorpayPaymentId: string;
      paymentProofToken: string;
    }
  ) => {
    if (!user || !selectedQuote) return;

    const prepared = await prepareBookingOnServer({
      idempotencyKey,
      pickupPincode: pickup.pincode.trim(),
      deliveryPincode: delivery.pincode.trim(),
      actualWeightKg: Number(actualWeightKg),
      lengthCm: Number(lengthCm),
      widthCm: Number(widthCm),
      heightCm: Number(heightCm),
      packageCount: Math.round(Number(packageCount) || 1),
      isFragile,
      declaredValue: Number(declaredValue) || 0,
      serviceCode: selectedQuote.serviceCode,
      paymentMethod: method,
      razorpayOrderId: razorpayProof?.razorpayOrderId,
      razorpayPaymentId: razorpayProof?.razorpayPaymentId,
      paymentProofToken: razorpayProof?.paymentProofToken,
    });

    const pickupSnap: BookingAddressSnapshot = {
      ...pickup,
      mobile: `+91${pickup.mobile.replace(/\D/g, '').slice(-10)}`,
      lat: pickup.lat ?? prepared.quote.pickupRegion.lat,
      lng: pickup.lng ?? prepared.quote.pickupRegion.lng,
    };

    const deliverySnap: BookingAddressSnapshot = {
      ...delivery,
      mobile: `+91${delivery.mobile.replace(/\D/g, '').slice(-10)}`,
      lat: delivery.lat ?? prepared.quote.deliveryRegion.lat,
      lng: delivery.lng ?? prepared.quote.deliveryRegion.lng,
    };

    const parcelSummary = {
      parcelType,
      description: description.trim() || `${parcelType} parcel`,
      actualWeightKg: prepared.quote.actualWeightKg,
      lengthCm: Number(lengthCm),
      widthCm: Number(widthCm),
      heightCm: Number(heightCm),
      volumetricWeightKg: prepared.quote.volumetricWeightKg,
      chargeableWeightKg: prepared.quote.chargeableWeightKg,
      packageCount: Math.round(Number(packageCount) || 1),
      isFragile,
      declaredValue: Number(declaredValue) || 0,
      photoUrl: '',
    };

    const pricingBreakdown = {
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
      codCharge: method === 'cod' ? prepared.quote.codCharge : 0,
      totalAmount: prepared.quote.totalPayable,
    };

    const pickupSchedule = {
      scheduledDate,
      timeSlot,
      doorstepPickup,
      pickupInstructions: pickup.instructions || '',
    };

    await createBookingAtomic({
      bookingId: prepared.bookingId,
      awbNumber: prepared.awbNumber,
      idempotencyKey,
      customerId: user.uid,
      serviceCode: prepared.quote.serviceCode,
      serviceName: prepared.quote.serviceName,
      pickupAddress: pickupSnap,
      deliveryAddress: deliverySnap,
      parcelSummary,
      pricing: pricingBreakdown,
      pickupSchedule,
      paymentMethod: method,
      paymentStatus: prepared.paymentStatus,
      verifiedServerSide: prepared.verifiedServerSide,
      razorpayOrderId: prepared.razorpayOrderId,
      razorpayPaymentId: prepared.razorpayPaymentId,
      estimatedDeliveryDate: prepared.quote.estimatedDeliveryDate,
    });

    // Optionally save pickup & delivery addresses for future bookings
    if (savePickupAddr) {
      await saveCustomerAddress(user.uid, {
        addressType: 'pickup',
        label: `Pickup (${pickupSnap.city})`,
        contactName: pickupSnap.contactName,
        mobile: pickupSnap.mobile,
        houseFlat: pickupSnap.houseFlat,
        streetArea: pickupSnap.streetArea,
        landmark: pickupSnap.landmark,
        city: pickupSnap.city,
        state: pickupSnap.state,
        pincode: pickupSnap.pincode,
        instructions: pickupSnap.instructions,
        lat: pickupSnap.lat,
        lng: pickupSnap.lng,
        isDefault: addresses.length === 0,
      }).catch(() => undefined);
    }
    if (saveDeliveryAddr) {
      await saveCustomerAddress(user.uid, {
        addressType: 'delivery',
        label: `Receiver (${deliverySnap.city})`,
        contactName: deliverySnap.contactName,
        mobile: deliverySnap.mobile,
        houseFlat: deliverySnap.houseFlat,
        streetArea: deliverySnap.streetArea,
        landmark: deliverySnap.landmark,
        city: deliverySnap.city,
        state: deliverySnap.state,
        pincode: deliverySnap.pincode,
        instructions: '',
        lat: deliverySnap.lat,
        lng: deliverySnap.lng,
        isDefault: false,
      }).catch(() => undefined);
    }

    setConfirmedBooking({
      id: prepared.bookingId,
      bookingId: prepared.bookingId,
      awbNumber: prepared.awbNumber,
      idempotencyKey,
      customerId: user.uid,
      serviceCode: prepared.quote.serviceCode,
      serviceName: prepared.quote.serviceName,
      pickupAddress: pickupSnap,
      deliveryAddress: deliverySnap,
      parcelSummary,
      pricing: pricingBreakdown,
      pickupSchedule,
      paymentMethod: method,
      paymentStatus: prepared.paymentStatus,
      status: 'booking_confirmed',
      estimatedDeliveryDate: prepared.quote.estimatedDeliveryDate,
      sourceApp: 'customer_app',
    });

    setStep(7);
    showToast(`Booking ${prepared.awbNumber} confirmed!`, 'success');
  };

  const handleConfirmAndPay = async () => {
    setError(null);
    if (!user) {
      setShowAuthModal(true);
      return;
    }
    if (!selectedQuote) {
      setError('Please select a shipping service first.');
      return;
    }

    if (paymentMethod === 'cod') {
      if (!selectedQuote.codAllowed) {
        setError('Cash on Delivery (COD) is not permitted for this shipment.');
        return;
      }
      setBusy(true);
      try {
        await persistConfirmedBooking('cod');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to confirm COD booking.');
      } finally {
        setBusy(false);
      }
      return;
    }

    // Online Payment via real Razorpay Checkout (zero fake payment success)
    setBusy(true);
    try {
      const order = await createRazorpayOrder({
        pickupPincode: pickup.pincode.trim(),
        deliveryPincode: delivery.pincode.trim(),
        actualWeightKg: Number(actualWeightKg),
        lengthCm: Number(lengthCm),
        widthCm: Number(widthCm),
        heightCm: Number(heightCm),
        packageCount: Math.round(Number(packageCount) || 1),
        isFragile,
        serviceCode: selectedQuote.serviceCode,
      });

      if (!window.Razorpay) {
        throw new Error('Razorpay Checkout script did not load. Please check your network connection.');
      }

      const rzp = new window.Razorpay({
        key: order.keyId,
        amount: order.amount,
        currency: order.currency,
        name: 'GramReach Logistics',
        description: `${selectedQuote.serviceName} (${pickup.pincode} → ${delivery.pincode})`,
        order_id: order.orderId,
        prefill: {
          name: pickup.contactName,
          email: profile?.email || user.email || '',
          contact: `+91${pickup.mobile.replace(/\D/g, '').slice(-10)}`,
        },
        theme: { color: '#064E3B' },
        modal: {
          ondismiss: () => {
            setBusy(false);
            setError('Payment window was closed before completing payment.');
          },
        },
        handler: async (response: {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        }) => {
          try {
            const verified = await verifyRazorpayPayment({
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
              amountPaise: order.amount,
            });
            if (!verified.verified) {
              throw new Error('Server-side payment verification failed.');
            }
            await persistConfirmedBooking('online', {
              razorpayOrderId: verified.razorpayOrderId,
              razorpayPaymentId: verified.razorpayPaymentId,
              paymentProofToken: verified.paymentProofToken,
            });
          } catch (verifyErr) {
            setError(
              verifyErr instanceof Error
                ? verifyErr.message
                : 'Payment verification failed on server.'
            );
          } finally {
            setBusy(false);
          }
        },
      });

      rzp.open();
    } catch (err) {
      setBusy(false);
      setError(err instanceof Error ? err.message : 'Unable to start online payment.');
    }
  };

  const resetForNewBooking = () => {
    setConfirmedBooking(null);
    setTransferredFromCalculator(false);
    setStep(1);
    setError(null);
    setIdempotencyKey(`idem_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`);
  };

  const pickupSavedList = addresses.filter(
    (a) => a.addressType === 'pickup' || a.addressType === 'both'
  );
  const deliverySavedList = addresses.filter(
    (a) => a.addressType === 'delivery' || a.addressType === 'both'
  );

  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-10">
      {/* Header & Stepper */}
      <div>
        <h1 className="font-display text-2xl font-extrabold text-[#0F1F18]">
          {step === 7 ? 'Booking Confirmed' : 'Book a Parcel'}
        </h1>
        <p className="mt-1 text-xs text-[#52685D]">
          Step {step} of 7 · {STEPS[step - 1].label}
        </p>

        {/* Clean 7-Step Progress Rail */}
        <div className="mt-4 grid grid-cols-7 gap-1.5">
          {STEPS.map((s) => {
            const active = s.num === step;
            const done = s.num < step;
            return (
              <div key={s.num} className="space-y-1">
                <div
                  className={`h-1.5 rounded-full transition-colors ${
                    done ? 'bg-[#064E3B]' : active ? 'bg-[#16A34A]' : 'bg-[#DCE6E0]'
                  }`}
                />
                <span
                  className={`hidden text-[11px] font-medium sm:block ${
                    active ? 'font-bold text-[#064E3B]' : done ? 'text-[#2E4F40]' : 'text-[#7A9085]'
                  }`}
                >
                  {s.num}. {s.label}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Active Flat-Rate Summary Strip (shows transferred calculator weight & live charge) */}
      {step < 7 && numericActualWeight > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#B7E4C7] bg-[#ECFDF5] px-4 py-3 text-xs sm:px-5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#064E3B] text-white">
              <Calculator className="h-4 w-4" />
            </span>
            <div>
              <p className="font-bold text-[#064E3B]">
                {transferredFromCalculator
                  ? 'Calculator Estimate Transferred'
                  : `Fixed Shipping Rate: ${formatInr(ratePerKg)}/KG`}
              </p>
              <p className="text-[#2E5442] tabular-nums">
                Parcel Weight: <strong>{formatWeightKg(numericActualWeight)} KG</strong> ×{' '}
                {formatInr(ratePerKg)}/KG · Zero distance or hidden fees
              </p>
            </div>
          </div>
          <div className="text-right">
            <p className="text-[11px] font-medium text-[#2E5442]">Estimated Total</p>
            <p className="font-mono text-lg font-extrabold tabular-nums text-[#064E3B]">
              {formatInr(liveEstimatedCharge)}
            </p>
          </div>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
          <p className="text-xs leading-relaxed sm:text-sm">{error}</p>
        </div>
      )}

      {/* =================================================================== */}
      {/* STEP 1: PICKUP ADDRESS                                              */}
      {/* =================================================================== */}
      {step === 1 && (
        <div className="space-y-5 rounded-3xl border border-[#E2EAE5] bg-white p-5 sm:p-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold text-[#0F1F18]">
                Step 1: Pickup Address
              </h2>
              <p className="text-xs text-[#52685D]">
                Where should our GramReach executive collect your parcel?
              </p>
            </div>
            <button
              type="button"
              onClick={handleUseCurrentGps}
              disabled={gpsLoading}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#16A34A] bg-[#ECFDF5] px-4 text-xs font-bold text-[#064E3B] transition-colors hover:bg-[#D1FAE5] disabled:opacity-60"
            >
              {gpsLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Navigation className="h-4 w-4 text-[#16A34A]" />
              )}
              <span>{gpsLoading ? 'Locating...' : 'Use Current GPS Location'}</span>
            </button>
          </div>

          {pickupSavedList.length > 0 && (
            <div>
              <p className="mb-2 text-xs font-semibold text-[#52685D]">Saved Pickup Addresses</p>
              <div className="flex gap-2.5 overflow-x-auto pb-1 no-scrollbar">
                {pickupSavedList.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => applySavedAddress('pickup', a)}
                    className="shrink-0 rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3.5 py-2 text-left transition-colors hover:border-[#16A34A] hover:bg-[#ECFDF5]"
                  >
                    <p className="text-xs font-bold text-[#0F1F18]">{a.label}</p>
                    <p className="text-[11px] text-[#52685D]">
                      {a.city} · <span className="font-mono">{a.pincode}</span>
                    </p>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Interactive Google Maps Pin Picker */}
          <PickupLocationMap
            lat={pickup.lat ?? null}
            lng={pickup.lng ?? null}
            onSelectLocation={handleMapTap}
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#23382E]">Sender Name *</label>
              <input
                type="text"
                maxLength={100}
                value={pickup.contactName}
                onChange={(e) => setPickup({ ...pickup, contactName: e.target.value })}
                placeholder="Full name"
                className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3.5 py-2.5 text-sm outline-none focus:border-[#16A34A] focus:bg-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#23382E]">Mobile Number *</label>
              <div className="flex items-center overflow-hidden rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] focus-within:border-[#16A34A] focus-within:bg-white">
                <span className="border-r border-[#D4E0D9] px-3 py-2.5 font-mono text-xs font-semibold text-[#064E3B]">
                  +91
                </span>
                <input
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  value={pickup.mobile.replace(/\D/g, '').slice(0, 10)}
                  onChange={(e) =>
                    setPickup({ ...pickup, mobile: e.target.value.replace(/\D/g, '').slice(0, 10) })
                  }
                  placeholder="9876543210"
                  className="w-full bg-transparent px-3 py-2.5 font-mono text-sm outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#23382E]">House / Flat No. *</label>
              <input
                type="text"
                maxLength={120}
                value={pickup.houseFlat}
                onChange={(e) => setPickup({ ...pickup, houseFlat: e.target.value })}
                placeholder="e.g. Flat 402, Green Park Residency"
                className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3.5 py-2.5 text-sm outline-none focus:border-[#16A34A] focus:bg-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#23382E]">Street / Area *</label>
              <input
                type="text"
                maxLength={200}
                value={pickup.streetArea}
                onChange={(e) => setPickup({ ...pickup, streetArea: e.target.value })}
                placeholder="e.g. Sector 18, Main Market Road"
                className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3.5 py-2.5 text-sm outline-none focus:border-[#16A34A] focus:bg-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#23382E]">6-Digit PIN Code *</label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={pickup.pincode}
                onChange={(e) =>
                  setPickup({ ...pickup, pincode: e.target.value.replace(/\D/g, '').slice(0, 6) })
                }
                placeholder="e.g. 110001"
                className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3.5 py-2.5 font-mono text-sm outline-none focus:border-[#16A34A] focus:bg-white"
              />
              {pickupPinInfo && (
                <p className="mt-1 text-[11px] font-medium text-[#15803D]">
                  Serviceable · {pickupPinInfo.city}, {pickupPinInfo.state} ·{' '}
                  {pickupPinInfo.freeDoorstepPickup ? 'Free Doorstep Pickup' : 'Standard Pickup'}
                </p>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#23382E]">City *</label>
              <input
                type="text"
                maxLength={80}
                value={pickup.city}
                onChange={(e) => setPickup({ ...pickup, city: e.target.value })}
                placeholder="City"
                className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3.5 py-2.5 text-sm outline-none focus:border-[#16A34A] focus:bg-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#23382E]">State *</label>
              <input
                type="text"
                maxLength={80}
                value={pickup.state}
                onChange={(e) => setPickup({ ...pickup, state: e.target.value })}
                placeholder="State"
                className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3.5 py-2.5 text-sm outline-none focus:border-[#16A34A] focus:bg-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#23382E]">Landmark</label>
              <input
                type="text"
                maxLength={150}
                value={pickup.landmark || ''}
                onChange={(e) => setPickup({ ...pickup, landmark: e.target.value })}
                placeholder="Near temple, metro gate, etc."
                className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3.5 py-2.5 text-sm outline-none focus:border-[#16A34A] focus:bg-white"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-[#23382E]">
                Pickup Instructions (Optional)
              </label>
              <input
                type="text"
                maxLength={300}
                value={pickup.instructions || ''}
                onChange={(e) => setPickup({ ...pickup, instructions: e.target.value })}
                placeholder="e.g. Call on arrival at Gate 2, parcel kept with security"
                className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3.5 py-2.5 text-sm outline-none focus:border-[#16A34A] focus:bg-white"
              />
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-2.5 text-xs font-medium text-[#23382E]">
            <input
              type="checkbox"
              checked={savePickupAddr}
              onChange={(e) => setSavePickupAddr(e.target.checked)}
              className="h-4 w-4 rounded accent-[#16A34A]"
            />
            <span>Save this address to my Pickup Addresses for faster bookings</span>
          </label>
        </div>
      )}

      {/* =================================================================== */}
      {/* STEP 2: DELIVERY ADDRESS                                            */}
      {/* =================================================================== */}
      {step === 2 && (
        <div className="space-y-5 rounded-3xl border border-[#E2EAE5] bg-white p-5 sm:p-7">
          <div>
            <h2 className="font-display text-lg font-bold text-[#0F1F18]">
              Step 2: Delivery Address
            </h2>
            <p className="text-xs text-[#52685D]">
              Enter complete receiver details for accurate pan-India delivery.
            </p>
          </div>

          {deliverySavedList.length > 0 && (
            <div>
              <p className="mb-2 text-xs font-semibold text-[#52685D]">Saved Delivery Addresses</p>
              <div className="flex gap-2.5 overflow-x-auto pb-1 no-scrollbar">
                {deliverySavedList.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => applySavedAddress('delivery', a)}
                    className="shrink-0 rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3.5 py-2 text-left transition-colors hover:border-[#16A34A] hover:bg-[#ECFDF5]"
                  >
                    <p className="text-xs font-bold text-[#0F1F18]">{a.label}</p>
                    <p className="text-[11px] text-[#52685D]">
                      {a.contactName} · <span className="font-mono">{a.pincode}</span>
                    </p>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#23382E]">Receiver Name *</label>
              <input
                type="text"
                maxLength={100}
                value={delivery.contactName}
                onChange={(e) => setDelivery({ ...delivery, contactName: e.target.value })}
                placeholder="Recipient full name"
                className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3.5 py-2.5 text-sm outline-none focus:border-[#16A34A] focus:bg-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#23382E]">Receiver Mobile *</label>
              <div className="flex items-center overflow-hidden rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] focus-within:border-[#16A34A] focus-within:bg-white">
                <span className="border-r border-[#D4E0D9] px-3 py-2.5 font-mono text-xs font-semibold text-[#064E3B]">
                  +91
                </span>
                <input
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  value={delivery.mobile.replace(/\D/g, '').slice(0, 10)}
                  onChange={(e) =>
                    setDelivery({
                      ...delivery,
                      mobile: e.target.value.replace(/\D/g, '').slice(0, 10),
                    })
                  }
                  placeholder="9876543210"
                  className="w-full bg-transparent px-3 py-2.5 font-mono text-sm outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#23382E]">House / Flat No. *</label>
              <input
                type="text"
                maxLength={120}
                value={delivery.houseFlat}
                onChange={(e) => setDelivery({ ...delivery, houseFlat: e.target.value })}
                placeholder="House, flat, or shop number"
                className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3.5 py-2.5 text-sm outline-none focus:border-[#16A34A] focus:bg-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#23382E]">Street / Area *</label>
              <input
                type="text"
                maxLength={200}
                value={delivery.streetArea}
                onChange={(e) => setDelivery({ ...delivery, streetArea: e.target.value })}
                placeholder="Colony, road, village, or locality"
                className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3.5 py-2.5 text-sm outline-none focus:border-[#16A34A] focus:bg-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#23382E]">6-Digit PIN Code *</label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={delivery.pincode}
                onChange={(e) =>
                  setDelivery({ ...delivery, pincode: e.target.value.replace(/\D/g, '').slice(0, 6) })
                }
                placeholder="e.g. 560001"
                className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3.5 py-2.5 font-mono text-sm outline-none focus:border-[#16A34A] focus:bg-white"
              />
              {deliveryPinInfo && (
                <p className="mt-1 text-[11px] font-medium text-[#15803D]">
                  Delivery Available · {deliveryPinInfo.city}, {deliveryPinInfo.state} ·{' '}
                  {deliveryPinInfo.codAllowed
                    ? `COD up to ₹${deliveryPinInfo.maxCodAmount}`
                    : 'Prepaid Only'}
                </p>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#23382E]">City *</label>
              <input
                type="text"
                maxLength={80}
                value={delivery.city}
                onChange={(e) => setDelivery({ ...delivery, city: e.target.value })}
                placeholder="City"
                className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3.5 py-2.5 text-sm outline-none focus:border-[#16A34A] focus:bg-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#23382E]">State *</label>
              <input
                type="text"
                maxLength={80}
                value={delivery.state}
                onChange={(e) => setDelivery({ ...delivery, state: e.target.value })}
                placeholder="State"
                className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3.5 py-2.5 text-sm outline-none focus:border-[#16A34A] focus:bg-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#23382E]">Landmark</label>
              <input
                type="text"
                maxLength={150}
                value={delivery.landmark || ''}
                onChange={(e) => setDelivery({ ...delivery, landmark: e.target.value })}
                placeholder="Nearby landmark"
                className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3.5 py-2.5 text-sm outline-none focus:border-[#16A34A] focus:bg-white"
              />
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-2.5 text-xs font-medium text-[#23382E]">
            <input
              type="checkbox"
              checked={saveDeliveryAddr}
              onChange={(e) => setSaveDeliveryAddr(e.target.checked)}
              className="h-4 w-4 rounded accent-[#16A34A]"
            />
            <span>Save this receiver address for future shipments</span>
          </label>
        </div>
      )}

      {/* =================================================================== */}
      {/* STEP 3: PARCEL DETAILS                                              */}
      {/* =================================================================== */}
      {step === 3 && (
        <div className="space-y-5 rounded-3xl border border-[#E2EAE5] bg-white p-5 sm:p-7">
          <div>
            <h2 className="font-display text-lg font-bold text-[#0F1F18]">
              Step 3: Parcel Details
            </h2>
            <p className="text-xs text-[#52685D]">
              Accurate weight and dimensions prevent billing adjustments at the sorting hub.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#23382E]">Parcel Type *</label>
              <select
                value={parcelType}
                onChange={(e) => setParcelType(e.target.value)}
                className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3.5 py-2.5 text-sm outline-none focus:border-[#16A34A] focus:bg-white"
              >
                {PARCEL_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#23382E]">
                Number of Packages *
              </label>
              <input
                type="number"
                min={1}
                max={50}
                value={packageCount}
                onChange={(e) => setPackageCount(e.target.value)}
                className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3.5 py-2.5 font-mono text-sm outline-none focus:border-[#16A34A] focus:bg-white"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-[#23382E]">
                Parcel Description
              </label>
              <input
                type="text"
                maxLength={300}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="e.g. Cotton festive sarees packed in corrugated box"
                className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3.5 py-2.5 text-sm outline-none focus:border-[#16A34A] focus:bg-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#23382E]">
                Parcel Weight (KG) *
              </label>
              <div className="flex items-stretch overflow-hidden rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] focus-within:border-[#16A34A] focus-within:bg-white">
                <input
                  type="number"
                  step="any"
                  min="0.01"
                  max="5000"
                  value={actualWeightKg}
                  onChange={(e) => setActualWeightKg(e.target.value)}
                  className="w-full bg-transparent px-3.5 py-2.5 font-mono text-sm font-semibold outline-none"
                />
                <span className="flex items-center border-l border-[#D4E0D9] bg-[#ECFDF5] px-3 text-xs font-bold text-[#064E3B]">
                  KG
                </span>
              </div>
              <p className="mt-1 text-[11px] font-semibold text-[#15803D] tabular-nums">
                Rate: {formatInr(ratePerKg)}/KG · Total: {formatInr(liveEstimatedCharge)}
              </p>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#23382E]">
                Declared Value (₹)
              </label>
              <input
                type="number"
                min="0"
                max="500000"
                value={declaredValue}
                onChange={(e) => setDeclaredValue(e.target.value)}
                className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3.5 py-2.5 font-mono text-sm outline-none focus:border-[#16A34A] focus:bg-white"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-[#23382E]">
                Dimensions (cm) — Length × Width × Height (for safe handling) *
              </label>
              <div className="grid grid-cols-3 gap-3">
                <input
                  type="number"
                  min="1"
                  max="300"
                  value={lengthCm}
                  onChange={(e) => setLengthCm(e.target.value)}
                  placeholder="L (cm)"
                  className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2.5 font-mono text-sm outline-none focus:border-[#16A34A] focus:bg-white"
                />
                <input
                  type="number"
                  min="1"
                  max="300"
                  value={widthCm}
                  onChange={(e) => setWidthCm(e.target.value)}
                  placeholder="W (cm)"
                  className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2.5 font-mono text-sm outline-none focus:border-[#16A34A] focus:bg-white"
                />
                <input
                  type="number"
                  min="1"
                  max="300"
                  value={heightCm}
                  onChange={(e) => setHeightCm(e.target.value)}
                  placeholder="H (cm)"
                  className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2.5 font-mono text-sm outline-none focus:border-[#16A34A] focus:bg-white"
                />
              </div>
              <p className="mt-1.5 text-xs text-[#52685D] tabular-nums">
                Delivery charge is billed strictly at <strong className="text-[#064E3B]">{formatInr(ratePerKg)}/KG</strong> on parcel weight ({formatWeightKg(numericActualWeight)} KG = <strong className="font-mono text-[#064E3B]">{formatInr(liveEstimatedCharge)}</strong>). No volumetric or distance surcharges apply.
              </p>
            </div>
          </div>

          {/* Fragile Item Toggle & Optional Photo */}
          <div className="grid gap-4 border-t border-[#EEF3F0] pt-4 sm:grid-cols-2">
            <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-[#D4E0D9] bg-[#F7F9F8] p-4 transition-colors hover:border-[#16A34A]">
              <input
                type="checkbox"
                checked={isFragile}
                onChange={(e) => setIsFragile(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded accent-[#16A34A]"
              />
              <div>
                <p className="flex items-center gap-1.5 text-sm font-bold text-[#0F1F18]">
                  <ShieldAlert className="h-4 w-4 text-amber-600" />
                  Fragile Item Handling
                </p>
                <p className="mt-0.5 text-xs text-[#52685D]">
                  Priority cushioned handling and fragile sticker markings at hubs.
                </p>
              </div>
            </label>

            <label className="flex cursor-pointer items-center gap-3 rounded-2xl border border-dashed border-[#B7C9BF] bg-[#F7F9F8] p-4 transition-colors hover:border-[#16A34A]">
              <Upload className="h-5 w-5 shrink-0 text-[#064E3B]" />
              <div className="min-w-0">
                <p className="text-sm font-bold text-[#0F1F18]">Optional Parcel Photo</p>
                <p className="truncate text-xs text-[#52685D]">
                  {photoPreviewName || 'Attach a reference photo (JPG/PNG)'}
                </p>
              </div>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) setPhotoPreviewName(f.name);
                }}
              />
            </label>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* STEP 4: SHIPPING PRICE CALCULATION                                  */}
      {/* =================================================================== */}
      {step === 4 && (
        <div className="space-y-5">
          <div className="rounded-3xl border border-[#E2EAE5] bg-white p-5 sm:p-7">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h2 className="font-display text-lg font-bold text-[#0F1F18]">
                  Step 4: Select Service &amp; Review Pricing
                </h2>
                <p className="text-xs text-[#52685D] tabular-nums">
                  {pickup.city} ({pickup.pincode}) → {delivery.city} ({delivery.pincode}) · Est. route ~{distanceKm} km
                </p>
              </div>
              <span className="font-mono text-xs font-bold text-[#15803D]">
                Fixed Rate: {formatInr(selectedQuote?.ratePerKg ?? ratePerKg)}/KG
              </span>
            </div>

            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              {quotes.map((q) => {
                const isSelected = selectedQuote?.serviceCode === q.serviceCode;
                return (
                  <button
                    key={q.serviceCode}
                    type="button"
                    disabled={!q.available}
                    onClick={() => {
                      setSelectedServiceCode(q.serviceCode);
                      if (!q.codAllowed) setPaymentMethod('online');
                    }}
                    className={`flex flex-col justify-between rounded-2xl border p-4 text-left transition-all ${
                      !q.available
                        ? 'cursor-not-allowed border-[#E2EAE5] bg-[#F4F6F5] opacity-60'
                        : isSelected
                          ? 'border-[#16A34A] bg-[#ECFDF5]/60 ring-2 ring-[#16A34A]/20'
                          : 'border-[#D4E0D9] bg-white hover:border-[#16A34A]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-display text-base font-bold text-[#0F1F18]">
                          {q.serviceName}
                        </p>
                        <p className="mt-0.5 text-xs text-[#52685D]">{q.tagline}</p>
                      </div>
                      {q.available && (
                        <p className="font-mono text-lg font-extrabold tabular-nums text-[#064E3B]">
                          {formatInr(q.totalOnline)}
                        </p>
                      )}
                    </div>

                    {q.available ? (
                      <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[#33463D]">
                        <span>Est. Delivery: {q.estimatedDeliveryDate}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatInr(q.ratePerKg || ratePerKg)}/KG</span>
                        <span aria-hidden="true">·</span>
                        <span>{q.codAllowed ? 'COD Available (No Extra Fee)' : 'Prepaid only'}</span>
                      </div>
                    ) : (
                      <p className="mt-3 text-xs font-medium text-amber-800">{q.unavailableReason}</p>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {selectedQuote && (
            <div className="rounded-3xl border border-[#E2EAE5] bg-white p-5 sm:p-7">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="font-display text-base font-bold text-[#0F1F18]">
                  Delivery Charge Summary ({selectedQuote.serviceName})
                </h3>
                <span className="font-mono text-xs font-bold text-[#15803D]">
                  Only {formatInr(selectedQuote.ratePerKg || ratePerKg)} per KG
                </span>
              </div>
              <p className="mt-1 text-xs text-[#52685D] tabular-nums">
                Formula: Parcel Weight ({formatWeightKg(selectedQuote.actualWeightKg)} KG) ×{' '}
                {formatInr(selectedQuote.ratePerKg || ratePerKg)}/KG
              </p>

              <div className="mt-4 divide-y divide-[#EEF3F0] text-sm">
                <div className="flex justify-between py-2.5">
                  <span className="text-[#4A6156]">
                    Parcel Weight ({formatWeightKg(selectedQuote.actualWeightKg)} KG ×{' '}
                    {formatInr(selectedQuote.ratePerKg || ratePerKg)}/KG)
                  </span>
                  <span className="font-mono font-semibold tabular-nums">
                    {formatInr(selectedQuote.weightCharge)}
                  </span>
                </div>
                <div className="flex justify-between py-2.5">
                  <span className="text-[#4A6156]">Distance, Volumetric &amp; Hidden Fees</span>
                  <span className="font-mono font-semibold text-[#15803D]">₹0</span>
                </div>
                <div className="flex justify-between py-2.5">
                  <span className="text-[#4A6156]">Doorstep Pickup</span>
                  <span className="font-mono font-semibold text-[#15803D]">FREE</span>
                </div>
                <div className="flex justify-between pt-3.5 text-base font-extrabold text-[#064E3B]">
                  <span>Total Delivery Charge</span>
                  <span className="font-mono text-lg tabular-nums">
                    {formatInr(selectedQuote.totalOnline)}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* STEP 5: PICKUP SCHEDULE                                             */}
      {/* =================================================================== */}
      {step === 5 && (
        <div className="space-y-6 rounded-3xl border border-[#E2EAE5] bg-white p-5 sm:p-7">
          <div>
            <h2 className="font-display text-lg font-bold text-[#0F1F18]">
              Step 5: Schedule Pickup
            </h2>
            <p className="text-xs text-[#52685D]">
              Choose when our executive should arrive at {pickup.city} ({pickup.pincode}).
            </p>
          </div>

          {/* Horizontal 7-Day Date Selector */}
          <div>
            <p className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold text-[#23382E]">
              <Calendar className="h-4 w-4 text-[#16A34A]" />
              Select Pickup Date
            </p>
            <div className="flex gap-2.5 overflow-x-auto pb-1 no-scrollbar">
              {nextDays.map((d) => {
                const active = scheduledDate === d.fullLabel;
                return (
                  <button
                    key={d.iso}
                    type="button"
                    onClick={() => setScheduledDate(d.fullLabel)}
                    className={`min-h-[64px] min-w-[84px] shrink-0 rounded-2xl border px-3 py-2 text-center transition-colors ${
                      active
                        ? 'border-[#064E3B] bg-[#064E3B] text-white'
                        : 'border-[#D4E0D9] bg-[#F7F9F8] text-[#0F1F18] hover:border-[#16A34A]'
                    }`}
                  >
                    <p className={`text-[11px] font-medium ${active ? 'text-emerald-200' : 'text-[#52685D]'}`}>
                      {d.dayShort}
                    </p>
                    <p className="mt-0.5 text-sm font-bold">{d.dateNum}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Time Slots */}
          <div>
            <p className="mb-2.5 text-xs font-semibold text-[#23382E]">Select Pickup Time Slot</p>
            <div className="grid gap-3 sm:grid-cols-2">
              {(publicConfig?.support.pickupTimeSlots || [
                { id: 's1', label: '09:00 AM – 12:00 PM', tag: 'Morning' },
                { id: 's2', label: '12:00 PM – 03:00 PM', tag: 'Afternoon' },
                { id: 's3', label: '03:00 PM – 06:00 PM', tag: 'Evening' },
                { id: 's4', label: '06:00 PM – 08:30 PM', tag: 'Late Evening' },
              ]).map((slot) => {
                const active = timeSlot === slot.label;
                return (
                  <button
                    key={slot.id}
                    type="button"
                    onClick={() => setTimeSlot(slot.label)}
                    className={`flex min-h-[54px] items-center justify-between rounded-2xl border px-4 py-3 text-left transition-colors ${
                      active
                        ? 'border-[#16A34A] bg-[#ECFDF5] text-[#064E3B]'
                        : 'border-[#D4E0D9] bg-[#F7F9F8] text-[#0F1F18] hover:border-[#16A34A]'
                    }`}
                  >
                    <span className="font-mono text-xs font-semibold sm:text-sm">{slot.label}</span>
                    <span className="text-xs text-[#52685D]">{slot.tag}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Doorstep Pickup Option */}
          <div className="rounded-2xl border border-[#D4E0D9] bg-[#F7F9F8] p-4">
            <label className="flex cursor-pointer items-start gap-3">
              <input
                type="checkbox"
                checked={doorstepPickup}
                onChange={(e) => setDoorstepPickup(e.target.checked)}
                className="mt-1 h-4 w-4 rounded accent-[#16A34A]"
              />
              <div>
                <p className="text-sm font-bold text-[#0F1F18]">
                  Doorstep Pickup {selectedQuote?.freeDoorstepPickup ? '(Free in your PIN)' : ''}
                </p>
                <p className="mt-0.5 text-xs text-[#52685D]">
                  Our executive will collect the sealed parcel directly from {pickup.houseFlat}, {pickup.streetArea}.
                </p>
                {pickup.instructions && (
                  <p className="mt-1.5 text-xs font-medium text-[#064E3B]">
                    Note: {pickup.instructions}
                  </p>
                )}
              </div>
            </label>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* STEP 6: PAYMENT                                                     */}
      {/* =================================================================== */}
      {step === 6 && selectedQuote && (
        <div className="space-y-5 rounded-3xl border border-[#E2EAE5] bg-white p-5 sm:p-7">
          <div>
            <h2 className="font-display text-lg font-bold text-[#0F1F18]">
              Step 6: Payment Method
            </h2>
            <p className="text-xs text-[#52685D]">
              Pay securely via Razorpay or choose Cash on Delivery where permitted.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            {/* Option A: Online Payment (Razorpay) */}
            <button
              type="button"
              onClick={() => setPaymentMethod('online')}
              className={`flex flex-col justify-between rounded-2xl border p-5 text-left transition-all ${
                paymentMethod === 'online'
                  ? 'border-[#16A34A] bg-[#ECFDF5]/60 ring-2 ring-[#16A34A]/20'
                  : 'border-[#D4E0D9] bg-white hover:border-[#16A34A]'
              }`}
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#064E3B] text-white">
                    <CreditCard className="h-5 w-5" />
                  </span>
                  <span className="font-mono text-lg font-extrabold tabular-nums text-[#064E3B]">
                    {formatInr(selectedQuote.totalOnline)}
                  </span>
                </div>
                <h3 className="mt-3.5 font-display text-base font-bold text-[#0F1F18]">
                  Online Payment (Razorpay)
                </h3>
                <p className="mt-1 text-xs text-[#52685D]">
                  UPI, Debit Card, Credit Card &amp; Net Banking at {formatInr(selectedQuote.ratePerKg || ratePerKg)}/KG.
                </p>
              </div>
              {!publicConfig?.razorpayConfigured && (
                <p className="mt-3 text-[11px] font-medium text-amber-800">
                  Requires server RAZORPAY_KEY_ID &amp; RAZORPAY_KEY_SECRET in Settings → Secrets.
                </p>
              )}
            </button>

            {/* Option B: Cash on Delivery (COD) */}
            <button
              type="button"
              disabled={!selectedQuote.codAllowed}
              onClick={() => setPaymentMethod('cod')}
              className={`flex flex-col justify-between rounded-2xl border p-5 text-left transition-all ${
                !selectedQuote.codAllowed
                  ? 'cursor-not-allowed border-[#E2EAE5] bg-[#F4F6F5] opacity-60'
                  : paymentMethod === 'cod'
                    ? 'border-[#16A34A] bg-[#ECFDF5]/60 ring-2 ring-[#16A34A]/20'
                    : 'border-[#D4E0D9] bg-white hover:border-[#16A34A]'
              }`}
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EEF3F0] text-[#064E3B]">
                    <IndianRupee className="h-5 w-5" />
                  </span>
                  <span className="font-mono text-lg font-extrabold tabular-nums text-[#064E3B]">
                    {formatInr(selectedQuote.totalCod)}
                  </span>
                </div>
                <h3 className="mt-3.5 font-display text-base font-bold text-[#0F1F18]">
                  Cash on Delivery (COD)
                </h3>
                <p className="mt-1 text-xs text-[#52685D]">
                  {selectedQuote.codAllowed
                    ? `Same ${formatInr(selectedQuote.ratePerKg || ratePerKg)}/KG rate with zero extra COD fee. Pay in cash/UPI at delivery.`
                    : 'COD is unavailable for this service or remote PIN code.'}
                </p>
              </div>
            </button>
          </div>

          {/* Final Order Summary Strip */}
          <div className="rounded-2xl border border-[#E2EAE5] bg-[#F7F9F8] p-4 text-xs text-[#33463D] sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-[#0F1F18]">
                {pickup.city} ({pickup.pincode}) → {delivery.city} ({delivery.pincode})
              </span>
              <span className="font-mono font-bold text-[#064E3B] tabular-nums">
                {formatWeightKg(selectedQuote.actualWeightKg)} KG × {formatInr(selectedQuote.ratePerKg || ratePerKg)}/KG ={' '}
                {formatInr(selectedQuote.totalOnline)}
              </span>
            </div>
            <p className="mt-1.5 text-[#52685D]">
              {selectedQuote.serviceName} · Pickup: {scheduledDate} ({timeSlot}) · Est. Delivery: {selectedQuote.estimatedDeliveryDate}
            </p>
          </div>

          {!user && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
              Please sign in with your GramReach account to confirm and record this shipment.
            </div>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* STEP 7: BOOKING CONFIRMATION                                        */}
      {/* =================================================================== */}
      {step === 7 && confirmedBooking && (
        <div className="space-y-6 rounded-3xl border border-[#E2EAE5] bg-white p-6 sm:p-8">
          <div className="flex flex-col items-center text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#ECFDF5] text-[#16A34A]">
              <CheckCircle2 className="h-8 w-8" />
            </div>
            <h2 className="mt-4 font-display text-2xl font-extrabold text-[#0F1F18]">
              Parcel Booking Confirmed
            </h2>
            <p className="mt-1 text-sm text-[#4A6156]">
              Your shipment is scheduled and synced with GramReach dispatch.
            </p>
          </div>

          {/* AWB + QR Code */}
          <div className="flex flex-col items-center justify-between gap-6 rounded-2xl bg-[#064E3B] p-6 text-white sm:flex-row">
            <div className="space-y-2 text-center sm:text-left">
              <p className="text-xs text-emerald-200">AWB / Tracking Number</p>
              <p className="font-mono text-2xl font-extrabold tracking-wider">
                {confirmedBooking.awbNumber}
              </p>
              <p className="font-mono text-xs text-emerald-100/85">
                Booking ID: {confirmedBooking.bookingId}
              </p>
              <p className="text-xs text-emerald-200">
                Est. Delivery: {confirmedBooking.estimatedDeliveryDate}
              </p>
            </div>
            <div className="rounded-2xl bg-white p-3">
              <QRCodeSVG value={confirmedBooking.awbNumber} size={108} fgColor="#064E3B" />
            </div>
          </div>

          {/* Address & Payment Summary */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-2xl border border-[#E2EAE5] bg-[#F7F9F8] p-4">
              <p className="text-xs font-semibold text-[#52685D]">Pickup Address</p>
              <p className="mt-1 text-sm font-bold text-[#0F1F18]">
                {confirmedBooking.pickupAddress.contactName}
              </p>
              <p className="mt-0.5 text-xs text-[#4A6156]">
                {confirmedBooking.pickupAddress.houseFlat}, {confirmedBooking.pickupAddress.streetArea},{' '}
                {confirmedBooking.pickupAddress.city} – {confirmedBooking.pickupAddress.pincode}
              </p>
              <p className="mt-1.5 text-xs font-medium text-[#064E3B]">
                Slot: {confirmedBooking.pickupSchedule.scheduledDate} ({confirmedBooking.pickupSchedule.timeSlot})
              </p>
            </div>

            <div className="rounded-2xl border border-[#E2EAE5] bg-[#F7F9F8] p-4">
              <p className="text-xs font-semibold text-[#52685D]">Delivery Address</p>
              <p className="mt-1 text-sm font-bold text-[#0F1F18]">
                {confirmedBooking.deliveryAddress.contactName}
              </p>
              <p className="mt-0.5 text-xs text-[#4A6156]">
                {confirmedBooking.deliveryAddress.houseFlat}, {confirmedBooking.deliveryAddress.streetArea},{' '}
                {confirmedBooking.deliveryAddress.city} – {confirmedBooking.deliveryAddress.pincode}
              </p>
              <p className="mt-1.5 font-mono text-xs font-semibold text-[#064E3B] tabular-nums">
                Total {formatInr(confirmedBooking.pricing.totalAmount)} ({formatWeightKg(confirmedBooking.parcelSummary.actualWeightKg)} KG × {formatInr(ratePerKg)}/KG) ·{' '}
                {confirmedBooking.paymentMethod === 'online' ? 'PAID ONLINE' : 'COD PAYABLE'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => openTrackShipment(confirmedBooking.awbNumber)}
              className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#16A34A] px-5 text-sm font-bold text-white hover:bg-[#15803D]"
            >
              <Truck className="h-4 w-4" />
              Track Shipment
            </button>
            <button
              type="button"
              onClick={() => downloadBookingReceipt(confirmedBooking)}
              className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl border border-[#064E3B] bg-white px-5 text-sm font-bold text-[#064E3B] hover:bg-[#ECFDF5]"
            >
              <Download className="h-4 w-4" />
              Download Receipt
            </button>
            <button
              type="button"
              onClick={resetForNewBooking}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#EEF3F0] px-5 text-sm font-semibold text-[#0F1F18] hover:bg-[#E2EAE5] sm:w-auto"
            >
              <Package className="h-4 w-4" />
              Book Another
            </button>
          </div>
        </div>
      )}

      {/* Bottom Step Navigation Controls (Steps 1–6) */}
      {step < 7 && (
        <div className="flex items-center justify-between gap-3 pt-1">
          {step > 1 ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setError(null);
                setStep((s) => Math.max(1, s - 1));
              }}
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-[#D4E0D9] bg-white px-5 text-sm font-semibold text-[#064E3B] transition-colors hover:bg-[#EEF3F0]"
            >
              <ArrowLeft className="h-4 w-4" />
              Back
            </button>
          ) : (
            <div />
          )}

          {step < 6 ? (
            <button
              type="button"
              disabled={busy}
              onClick={handleNext}
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#16A34A] px-6 text-sm font-bold text-white transition-colors hover:bg-[#15803D] disabled:opacity-50"
            >
              {busy ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Calculating Rates...</span>
                </>
              ) : (
                <>
                  <span>{step === 3 ? 'Calculate Shipping Price' : 'Continue'}</span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          ) : (
            <button
              type="button"
              disabled={busy || !selectedQuote}
              onClick={handleConfirmAndPay}
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#16A34A] px-6 text-sm font-bold text-white transition-colors hover:bg-[#15803D] disabled:opacity-50"
            >
              {busy ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Processing...</span>
                </>
              ) : (
                <>
                  <MapPin className="h-4 w-4" />
                  <span>
                    {paymentMethod === 'online'
                      ? `Pay ${formatInr(selectedQuote?.totalOnline || 0)} via Razorpay`
                      : `Confirm COD Booking (${formatInr(selectedQuote?.totalCod || 0)})`}
                  </span>
                </>
              )}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
