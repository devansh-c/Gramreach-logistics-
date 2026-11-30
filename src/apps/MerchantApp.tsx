import React, { useMemo, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  IndianRupee,
  Loader2,
  Package,
  PackagePlus,
  Store,
  Truck,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { prepareBookingOnServer } from '../lib/api';
import { createBookingAtomic } from '../lib/firestoreService';
import {
  calculateFlatDeliveryCharge,
  formatInr,
  formatWeightKg,
} from '../lib/currency';
import { downloadBookingReceipt } from '../lib/receipt';
import { StatusIndicator } from '../components/HomeDashboard';
import { CustomSelect } from '../components/CustomSelect';
import type { BookingRecord, PaymentMethod } from '../types/logistics';

const QUICK_WEIGHTS = [0.5, 1, 2, 5, 10, 20];

export function MerchantApp() {
  const { user, profile, bookings, ratePerKg, setShowAuthModal, showToast } = useApp();

  const [tab, setTab] = useState<'overview' | 'dispatch' | 'manifest' | 'ledger'>('overview');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastCreated, setLastCreated] = useState<BookingRecord | null>(null);

  // Quick B2B Dispatch Form
  const [senderName, setSenderName] = useState(profile?.fullName || '');
  const [senderMobile, setSenderMobile] = useState((profile?.mobile || '').replace(/^\+?91/, ''));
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

  const merchantBookings = useMemo(
    () => bookings.filter((b) => b.sourceApp === 'merchant_app'),
    [bookings]
  );

  const metrics = useMemo(() => {
    const active = merchantBookings.filter(
      (b) => b.status !== 'delivered' && b.status !== 'cancelled'
    ).length;
    const delivered = merchantBookings.filter((b) => b.status === 'delivered').length;
    const totalSpend = merchantBookings
      .filter((b) => b.status !== 'cancelled')
      .reduce((sum, b) => sum + (b.pricing?.totalAmount || 0), 0);
    const codPending = merchantBookings
      .filter((b) => b.paymentMethod === 'cod' && b.paymentStatus === 'cod_pending' && b.status !== 'cancelled')
      .reduce((sum, b) => sum + (b.pricing?.totalAmount || 0), 0);
    return { active, delivered, totalSpend, codPending };
  }, [merchantBookings]);

  const numericWeight = Number(weightKg) > 0 && Number.isFinite(Number(weightKg)) ? Number(weightKg) : 0;
  const estimatedTotal = calculateFlatDeliveryCharge(numericWeight, ratePerKg);

  const handleQuickDispatch = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!user) {
      setShowAuthModal(true);
      return;
    }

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
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>GramReach Merchant Manifest</title><style>body{font-family:sans-serif;padding:24px;color:#0f1f18}table{width:100%;border-collapse:collapse;margin-top:16px}th,td{border:1px solid #d4e0d9;padding:8px;text-align:left;font-size:13px}th{background:#064E3B;color:#fff}</style></head><body><h1>GramReach Logistics — Merchant Dispatch Manifest</h1><p>Generated: ${new Date().toLocaleString('en-IN')} · Rate: ${formatInr(ratePerKg)}/KG · Total Shipments: ${merchantBookings.length}</p><table><thead><tr><th>AWB</th><th>Receiver</th><th>Weight</th><th>Freight</th><th>Payment</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table></body></html>`;
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `GramReach-Merchant-Manifest-${new Date().toISOString().slice(0, 10)}.html`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  if (!user) {
    return (
      <div className="mx-auto max-w-lg rounded-3xl border border-[#E2EAE5] bg-white p-8 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#ECFDF5] text-[#064E3B]">
          <Store className="h-6 w-6" />
        </div>
        <h1 className="mt-4 font-display text-2xl font-extrabold text-[#0F1F18]">
          GramReach Merchant App
        </h1>
        <p className="mt-2 text-sm text-[#4A6156]">
          Sign in to create B2B &amp; e-commerce dispatches at {formatInr(ratePerKg)}/KG, print dispatch manifests &amp; AWB QR labels, and monitor COD collections.
        </p>
        <button
          type="button"
          onClick={() => setShowAuthModal(true)}
          className="mt-6 inline-flex min-h-[48px] items-center justify-center rounded-xl bg-[#16A34A] px-6 text-sm font-bold text-white hover:bg-[#15803D]"
        >
          Sign In to Merchant Portal
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-8">
      {/* Merchant Header */}
      <section className="flex flex-col justify-between gap-4 rounded-3xl bg-[#064E3B] p-6 text-white sm:flex-row sm:items-center">
        <div>
          <p className="text-xs font-semibold text-emerald-300">
            GramReach Logistics · Merchant Shipping Portal
          </p>
          <h1 className="mt-1 font-display text-2xl font-extrabold">
            {profile?.fullName || 'Merchant Hub'}
          </h1>
          <p className="mt-1 text-xs text-emerald-100/85">
            Flat B2B Courier Rate: <strong>{formatInr(ratePerKg)}/KG</strong> · Shared live Firestore dispatch &amp; AWB generation
          </p>
        </div>

        <button
          type="button"
          onClick={() => setTab('dispatch')}
          className="inline-flex min-h-[46px] shrink-0 items-center justify-center gap-2 rounded-xl bg-[#16A34A] px-5 text-xs font-bold text-white hover:bg-[#15803D]"
        >
          <PackagePlus className="h-4 w-4" />
          New Merchant Dispatch
        </button>
      </section>

      {/* KPI Strip */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-[#E2EAE5] bg-white p-4">
          <p className="text-xs text-[#52685D]">Total Dispatches</p>
          <p className="mt-1 font-mono text-2xl font-extrabold tabular-nums text-[#064E3B]">
            {merchantBookings.length}
          </p>
        </div>
        <div className="rounded-2xl border border-[#E2EAE5] bg-white p-4">
          <p className="text-xs text-[#52685D]">Active In Transit</p>
          <p className="mt-1 font-mono text-2xl font-extrabold tabular-nums text-[#16A34A]">
            {metrics.active}
          </p>
        </div>
        <div className="rounded-2xl border border-[#E2EAE5] bg-white p-4">
          <p className="text-xs text-[#52685D]">Delivered</p>
          <p className="mt-1 font-mono text-2xl font-extrabold tabular-nums text-[#0F1F18]">
            {metrics.delivered}
          </p>
        </div>
        <div className="rounded-2xl border border-[#E2EAE5] bg-white p-4">
          <p className="text-xs text-[#52685D]">COD Pending</p>
          <p className="mt-1 font-mono text-xl font-extrabold tabular-nums text-amber-700">
            {formatInr(metrics.codPending)}
          </p>
        </div>
      </section>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'overview' as const, label: 'Shipments Overview' },
          { id: 'dispatch' as const, label: 'Quick Dispatch' },
          { id: 'manifest' as const, label: 'Manifest & Labels' },
          { id: 'ledger' as const, label: 'COD & Freight Ledger' },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`min-h-[42px] rounded-xl px-4 text-xs font-bold transition-colors ${
              tab === item.id
                ? 'bg-[#064E3B] text-white'
                : 'border border-[#D4E0D9] bg-white text-[#33463D] hover:bg-[#ECFDF5]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* TAB 1: OVERVIEW */}
      {tab === 'overview' && (
        <div className="space-y-3">
          {merchantBookings.length === 0 ? (
            <div className="rounded-3xl border border-[#E2EAE5] bg-white p-8 text-center">
              <Package className="mx-auto h-8 w-8 text-[#6C8277]" />
              <h2 className="mt-3 font-display text-base font-bold text-[#0F1F18]">
                No merchant shipments yet
              </h2>
              <p className="mt-1 text-xs text-[#52685D]">
                Create your first B2B parcel order at {formatInr(ratePerKg)}/KG using Quick Dispatch.
              </p>
              <button
                type="button"
                onClick={() => setTab('dispatch')}
                className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#16A34A] px-5 text-xs font-bold text-white hover:bg-[#15803D]"
              >
                <PackagePlus className="h-4 w-4" />
                Create First Shipment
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
                  <button
                    type="button"
                    onClick={() => downloadBookingReceipt(b)}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3.5 text-xs font-semibold text-[#064E3B] hover:bg-[#ECFDF5]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Label / Receipt
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: QUICK DISPATCH */}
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
              <div className="flex items-center gap-3">
                <div className="rounded-xl bg-white p-2">
                  <QRCodeSVG value={lastCreated.awbNumber} size={56} fgColor="#064E3B" />
                </div>
                <button
                  type="button"
                  onClick={() => downloadBookingReceipt(lastCreated)}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#064E3B] px-4 text-xs font-bold text-white"
                >
                  <Download className="h-3.5 w-3.5" />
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

            {/* Weight & Payment */}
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

      {/* TAB 3: MANIFEST & LABELS */}
      {tab === 'manifest' && (
        <div className="space-y-4 rounded-3xl border border-[#E2EAE5] bg-white p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold text-[#0F1F18]">
                Dispatch Manifest &amp; AWB QR Labels
              </h2>
              <p className="text-xs text-[#52685D]">
                Export a complete pickup manifest for the GramReach field executive.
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
                className="flex items-center justify-between gap-3 rounded-2xl border border-[#E2EAE5] bg-[#F7F9F8] p-4"
              >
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
                  <QRCodeSVG value={b.awbNumber} size={52} fgColor="#064E3B" />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: COD & LEDGER */}
      {tab === 'ledger' && (
        <div className="rounded-3xl border border-[#E2EAE5] bg-white p-6">
          <div className="flex items-center gap-2.5">
            <IndianRupee className="h-5 w-5 text-[#16A34A]" />
            <h2 className="font-display text-lg font-bold text-[#0F1F18]">
              Merchant Freight &amp; COD Settlement Ledger
            </h2>
          </div>
          <p className="mt-1 text-xs text-[#52685D] tabular-nums">
            Total Freight Billed: <strong>{formatInr(metrics.totalSpend)}</strong> · Pending COD Remittance: <strong>{formatInr(metrics.codPending)}</strong>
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
    </div>
  );
}
