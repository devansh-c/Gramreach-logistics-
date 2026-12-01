import React, { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Headphones,
  Home,
  MapPin,
  Package,
  PackageCheck,
  Phone,
  Search,
  ShieldCheck,
  Truck,
  XCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ResilientImage } from './BrandMark';
import { DeliveryChargeCalculator } from './DeliveryChargeCalculator';
import { formatInr } from '../lib/currency';
import { SHIPMENT_STAGES, type ShipmentStatus } from '../types/logistics';

export function getStatusLabel(status: ShipmentStatus): string {
  if (status === 'cancelled') return 'Cancelled';
  return SHIPMENT_STAGES.find((s) => s.key === status)?.label || 'Booking Confirmed';
}

export function StatusIndicator({ status }: { status: ShipmentStatus }) {
  if (status === 'delivered') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#15803D]">
        <PackageCheck className="h-3.5 w-3.5" />
        Delivered
      </span>
    );
  }
  if (status === 'cancelled') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700">
        <XCircle className="h-3.5 w-3.5" />
        Cancelled
      </span>
    );
  }
  if (status === 'booking_confirmed' || status === 'pickup_assigned') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700">
        <Clock className="h-3.5 w-3.5" />
        {getStatusLabel(status)}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#064E3B]">
      <Truck className="h-3.5 w-3.5 text-[#16A34A]" />
      {getStatusLabel(status)}
    </span>
  );
}

export function HomeDashboard() {
  const {
    user,
    profile,
    addresses,
    bookings,
    publicConfig,
    ratePerKg,
    setActiveTab,
    openTrackShipment,
    startBookingWithAddress,
    startBookingWithService,
    setShowAuthModal,
  } = useApp();

  const [quickAwb, setQuickAwb] = useState('');

  const defaultPickup =
    addresses.find((a) => (a.addressType === 'pickup' || a.addressType === 'both') && a.isDefault) ||
    addresses.find((a) => a.addressType === 'pickup' || a.addressType === 'both');

  const defaultDelivery =
    addresses.find((a) => (a.addressType === 'delivery' || a.addressType === 'both') && a.isDefault) ||
    addresses.find((a) => a.addressType === 'delivery' || a.addressType === 'both');

  const activeBookingsCount = bookings.filter(
    (b) => b.status !== 'delivered' && b.status !== 'cancelled'
  ).length;

  const handleTrackSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = quickAwb.trim();
    if (!trimmed) return;
    openTrackShipment(trimmed.toUpperCase());
    setQuickAwb('');
  };

  const services = publicConfig?.services || [
    {
      serviceCode: 'courier_standard',
      serviceName: 'Courier Service',
      tagline: `Send parcels anywhere in India at ${formatInr(ratePerKg)}/KG`,
      description: `Door-to-door pan-India parcel delivery billed strictly at ${formatInr(ratePerKg)} per KG.`,
      basePrice: 0,
      perKgRate: ratePerKg,
      freePickupAvailable: true,
      codAvailable: true,
      estimatedDaysMin: 3,
      estimatedDaysMax: 5,
    },
    {
      serviceCode: 'courier_express',
      serviceName: 'Free Doorstep Pickup',
      tagline: `Home collection where available · ${formatInr(ratePerKg)}/KG`,
      description: 'Schedule a convenient time slot and our executive picks up from home.',
      basePrice: 0,
      perKgRate: ratePerKg,
      freePickupAvailable: true,
      codAvailable: true,
      estimatedDaysMin: 2,
      estimatedDaysMax: 4,
    },
    {
      serviceCode: 'local_delivery',
      serviceName: 'Local Delivery',
      tagline: `Same-city & nearby town delivery · ${formatInr(ratePerKg)}/KG`,
      description: 'Fast intracity and district parcel delivery within 24 hours.',
      basePrice: 0,
      perKgRate: ratePerKg,
      freePickupAvailable: true,
      codAvailable: true,
      estimatedDaysMin: 0,
      estimatedDaysMax: 1,
    },
    {
      serviceCode: 'surface_heavy',
      serviceName: 'Heavy Parcel Cargo',
      tagline: `Multi-box & heavy shipments · ${formatInr(ratePerKg)}/KG`,
      description: 'Value ground transport for multi-package and heavy boxes with zero hidden fees.',
      basePrice: 0,
      perKgRate: ratePerKg,
      freePickupAvailable: true,
      codAvailable: true,
      estimatedDaysMin: 4,
      estimatedDaysMax: 7,
    },
  ];

  const firstName = profile?.fullName?.split(' ')[0] || user?.displayName?.split(' ')[0] || '';

  return (
    <div className="space-y-7 pb-6">
      {/* Greeting + Account Banner */}
      <section className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold text-[#16A34A]">
            {firstName ? `Welcome back, ${firstName}` : 'Welcome to GramReach Logistics'}
          </p>
          <h1 className="mt-1 font-display text-2xl font-extrabold tracking-tight text-[#0F1F18] sm:text-3xl">
            Your Parcel, Our Responsibility.
          </h1>
          <p className="mt-1 text-sm text-[#4A6156]">
            {user
              ? `${activeBookingsCount} active shipment${activeBookingsCount === 1 ? '' : 's'} · ${addresses.length} saved address${addresses.length === 1 ? '' : 'es'}`
              : 'Book doorstep pickups, check transparent PIN-to-PIN rates, and track pan-India deliveries.'}
          </p>
        </div>

        {!user && (
          <button
            type="button"
            onClick={() => setShowAuthModal(true)}
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl border border-[#064E3B] bg-white px-4 text-sm font-semibold text-[#064E3B] transition-colors hover:bg-[#ECFDF5]"
          >
            Login / Register
          </button>
        )}
      </section>

      {/* GramReach Delivery Charge Calculator Card */}
      <DeliveryChargeCalculator />

      {/* Hero Split Grid (Desktop 12-col stretch, Mobile stacked) */}
      <section className="grid gap-5 lg:grid-cols-12 lg:items-stretch">
        {/* Dominant Hero Focal Card */}
        <div className="relative overflow-hidden rounded-3xl bg-[#064E3B] text-white lg:col-span-7">
          <ResilientImage
            src="/src/assets/images/hero_courier_banner_1795881377842.jpg"
            alt="GramReach Logistics executive handing over a sealed parcel at a doorstep"
            fallbackTitle="GramReach Doorstep Pickup"
            className="absolute inset-0 h-full w-full"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#022C22]/95 via-[#064E3B]/75 to-[#064E3B]/25" />

          <div className="relative flex h-full min-h-[270px] flex-col justify-end p-6 sm:min-h-[300px] sm:p-8">
            <p className="text-xs font-semibold text-emerald-300">
              Pan-India Doorstep Courier Network
            </p>
            <h2 className="mt-1.5 max-w-lg font-display text-2xl font-extrabold leading-tight sm:text-3xl">
              Send parcels from your doorstep to anywhere in India.
            </h2>
            <p className="mt-2 max-w-md text-sm text-emerald-50/90">
              Simple flat shipping at only {formatInr(ratePerKg)} per KG — scheduled doorstep pickup, Razorpay online checkout, or Cash on Delivery where permitted.
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => setActiveTab('book')}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#16A34A] px-6 text-sm font-bold text-white shadow-sm transition-colors hover:bg-[#15803D] active:scale-[0.98]"
              >
                <Package className="h-4 w-4" />
                <span>Book a Parcel</span>
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('track')}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-white/15 px-5 text-sm font-semibold text-white backdrop-blur-sm transition-colors hover:bg-white/25"
              >
                Track Shipment
              </button>
            </div>
          </div>
        </div>

        {/* Right Column: Quick Track + Address Shortcuts */}
        <div className="flex flex-col justify-between gap-4 lg:col-span-5">
          {/* Quick Track Card */}
          <div className="rounded-2xl border border-[#E2EAE5] bg-white p-5">
            <h3 className="font-display text-base font-bold text-[#0F1F18]">
              Track Your Parcel
            </h3>
            <p className="mt-1 text-xs text-[#52685D]">
              Enter your AWB / Tracking Number or Booking ID for real-time status.
            </p>
            <form onSubmit={handleTrackSubmit} className="mt-3.5 flex gap-2">
              <div className="flex flex-1 items-center rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 focus-within:border-[#16A34A] focus-within:bg-white">
                <Search className="h-4 w-4 shrink-0 text-[#6C8277]" />
                <input
                  type="text"
                  value={quickAwb}
                  onChange={(e) => setQuickAwb(e.target.value)}
                  placeholder="e.g. GRL8492014412"
                  className="w-full bg-transparent px-2.5 py-2.5 font-mono text-sm text-[#0F1F18] outline-none placeholder:font-sans placeholder:text-[#8CA096]"
                />
              </div>
              <button
                type="submit"
                className="min-h-[44px] shrink-0 rounded-xl bg-[#064E3B] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#022C22]"
              >
                Track
              </button>
            </form>
          </div>

          {/* Pickup & Delivery Address Shortcuts */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => {
                if (defaultPickup) {
                  startBookingWithAddress('pickup', defaultPickup);
                } else {
                  setActiveTab(user ? 'book' : 'profile');
                }
              }}
              className="flex min-h-[100px] flex-col justify-between rounded-2xl border border-[#E2EAE5] bg-white p-4 text-left transition-colors hover:border-[#16A34A] hover:bg-[#F9FCFA]"
            >
              <div className="flex items-center justify-between">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#ECFDF5] text-[#064E3B]">
                  <Home className="h-4 w-4" />
                </span>
                <ArrowRight className="h-4 w-4 text-[#6C8277]" />
              </div>
              <div className="mt-3">
                <p className="text-xs font-semibold text-[#52685D]">Pickup Shortcut</p>
                <p className="mt-0.5 truncate text-sm font-bold text-[#0F1F18]">
                  {defaultPickup
                    ? `${defaultPickup.label} · ${defaultPickup.city}`
                    : 'Set Pickup Address'}
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                if (defaultDelivery) {
                  startBookingWithAddress('delivery', defaultDelivery);
                } else {
                  setActiveTab(user ? 'book' : 'profile');
                }
              }}
              className="flex min-h-[100px] flex-col justify-between rounded-2xl border border-[#E2EAE5] bg-white p-4 text-left transition-colors hover:border-[#16A34A] hover:bg-[#F9FCFA]"
            >
              <div className="flex items-center justify-between">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#EEF3F0] text-[#064E3B]">
                  <MapPin className="h-4 w-4" />
                </span>
                <ArrowRight className="h-4 w-4 text-[#6C8277]" />
              </div>
              <div className="mt-3">
                <p className="text-xs font-semibold text-[#52685D]">Delivery Shortcut</p>
                <p className="mt-0.5 truncate text-sm font-bold text-[#0F1F18]">
                  {defaultDelivery
                    ? `${defaultDelivery.label} · ${defaultDelivery.city}`
                    : 'Add Receiver Address'}
                </p>
              </div>
            </button>
          </div>
        </div>
      </section>

      {/* Available Services */}
      <section>
        <div className="mb-4 flex items-baseline justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-bold text-[#0F1F18] sm:text-xl">
              Available Services
            </h2>
            <p className="text-xs text-[#52685D]">
              Transparent flat shipping at {formatInr(ratePerKg)}/KG across India — no distance or volumetric fees
            </p>
          </div>
          <a
            href="#delivery-charge-calculator"
            className="shrink-0 text-xs font-semibold text-[#16A34A] hover:text-[#15803D]"
          >
            Calculate Rate →
          </a>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {services.map((svc) => (
            <button
              key={svc.serviceCode}
              type="button"
              onClick={() => startBookingWithService(svc.serviceCode)}
              className="group flex flex-col justify-between rounded-2xl border border-[#E2EAE5] bg-white p-5 text-left transition-all hover:border-[#16A34A] hover:shadow-sm"
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#ECFDF5] text-[#064E3B] transition-colors group-hover:bg-[#16A34A] group-hover:text-white">
                    {svc.serviceCode === 'local_delivery' ? (
                      <Truck className="h-5 w-5" />
                    ) : svc.serviceCode === 'courier_express' ? (
                      <ShieldCheck className="h-5 w-5" />
                    ) : (
                      <Package className="h-5 w-5" />
                    )}
                  </span>
                  <span className="font-mono text-xs font-bold tabular-nums text-[#064E3B]">
                    {formatInr(svc.perKgRate || ratePerKg)}/KG
                  </span>
                </div>
                <h3 className="mt-4 font-display text-base font-bold text-[#0F1F18]">
                  {svc.serviceName}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-[#4A6156]">
                  {svc.tagline}
                </p>
              </div>

              <div className="mt-4 flex items-center gap-2 border-t border-[#EEF3F0] pt-3 text-[11px] text-[#52685D]">
                <span>
                  {svc.estimatedDaysMax <= 1
                    ? 'Same / Next Day'
                    : `${svc.estimatedDaysMin}–${svc.estimatedDaysMax} Days`}
                </span>
                <span aria-hidden="true">·</span>
                <span>{svc.codAvailable ? 'COD Eligible' : 'Prepaid Only'}</span>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Recent Bookings + Promotional / Support Strip */}
      <section className="grid gap-6 lg:grid-cols-12">
        {/* Recent Bookings */}
        <div className="lg:col-span-8">
          <div className="mb-3 flex items-baseline justify-between">
            <h2 className="font-display text-lg font-bold text-[#0F1F18]">Recent Bookings</h2>
            <button
              type="button"
              onClick={() => setActiveTab('bookings')}
              className="text-xs font-semibold text-[#16A34A] hover:text-[#15803D]"
            >
              View All ({bookings.length})
            </button>
          </div>

          {!user ? (
            <div className="rounded-2xl border border-[#E2EAE5] bg-white p-6 text-center">
              <p className="font-display text-sm font-bold text-[#0F1F18]">
                Sign in to view your shipment history
              </p>
              <p className="mt-1 text-xs text-[#52685D]">
                Your booked parcels, receipts, and live delivery status sync securely across devices.
              </p>
              <button
                type="button"
                onClick={() => setShowAuthModal(true)}
                className="mt-4 inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#16A34A] px-5 text-xs font-bold text-white hover:bg-[#15803D]"
              >
                Sign In Now
              </button>
            </div>
          ) : bookings.length === 0 ? (
            <div className="rounded-2xl border border-[#E2EAE5] bg-white p-6 text-center">
              <p className="font-display text-sm font-bold text-[#0F1F18]">
                No parcel bookings yet
              </p>
              <p className="mt-1 text-xs text-[#52685D]">
                Schedule your first doorstep pickup in under two minutes.
              </p>
              <button
                type="button"
                onClick={() => setActiveTab('book')}
                className="mt-4 inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#16A34A] px-5 text-xs font-bold text-white hover:bg-[#15803D]"
              >
                <Package className="h-4 w-4" />
                Book Your First Parcel
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[#EEF3F0] overflow-hidden rounded-2xl border border-[#E2EAE5] bg-white">
              {bookings.slice(0, 4).map((b) => (
                <div
                  key={b.id}
                  className="flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#52685D]">
                      <span className="font-mono font-semibold text-[#064E3B]">{b.awbNumber}</span>
                      <span aria-hidden="true">·</span>
                      <StatusIndicator status={b.status} />
                    </div>
                    <p className="mt-1 truncate text-sm font-bold text-[#0F1F18]">
                      {b.pickupAddress.city} → {b.deliveryAddress.city}
                    </p>
                    <p className="mt-0.5 text-xs text-[#52685D] tabular-nums">
                      {b.serviceName} · {b.parcelSummary.actualWeightKg} KG · {formatInr(b.pricing.totalAmount)} (
                      {b.paymentMethod.toUpperCase()})
                    </p>
                    {b.lastHubLocation && (
                      <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-[#064E3B]">
                        <MapPin className="h-3 w-3 text-[#16A34A]" />
                        Hub: {b.lastHubLocation}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => openTrackShipment(b.awbNumber)}
                    className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-4 text-xs font-semibold text-[#064E3B] transition-colors hover:border-[#16A34A] hover:bg-[#ECFDF5]"
                  >
                    Track Parcel
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Promotional Assurance & Customer Support Card */}
        <div className="flex flex-col gap-4 lg:col-span-4">
          <div className="rounded-2xl bg-[#064E3B] p-5 text-white">
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-300">
              <CheckCircle2 className="h-4 w-4" />
              <span>Free Doorstep Pickup Zones</span>
            </div>
            <h3 className="mt-2 font-display text-base font-bold">
              Zero pickup fee across Metro, Tier-1 &amp; Tier-2 PINs
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-emerald-100/85">
              Enter your 6-digit pickup PIN during booking to verify free doorstep pickup and Cash on Delivery eligibility automatically.
            </p>
            <button
              type="button"
              onClick={() => setActiveTab('book')}
              className="mt-4 inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-white px-4 text-xs font-bold text-[#064E3B] transition-colors hover:bg-emerald-50"
            >
              Check Your PIN
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="rounded-2xl border border-[#E2EAE5] bg-white p-5">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#ECFDF5] text-[#064E3B]">
                <Headphones className="h-4 w-4" />
              </span>
              <div>
                <h3 className="font-display text-sm font-bold text-[#0F1F18]">
                  Customer Support
                </h3>
                <p className="text-xs text-[#52685D]">
                  {publicConfig?.support.workingHours || 'Mon – Sun, 7:00 AM to 10:00 PM IST'}
                </p>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <a
                href={`tel:${publicConfig?.support.supportPhoneRaw || '+9118002024726'}`}
                className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 text-xs font-semibold text-[#064E3B] hover:bg-[#ECFDF5]"
              >
                <Phone className="h-3.5 w-3.5" />
                Call Care
              </a>
              <button
                type="button"
                onClick={() => setActiveTab('profile')}
                className="inline-flex min-h-[42px] flex-1 items-center justify-center rounded-xl bg-[#064E3B] px-3 text-xs font-semibold text-white hover:bg-[#022C22]"
              >
                Help &amp; FAQs
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
