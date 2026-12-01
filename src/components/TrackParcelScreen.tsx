import React, { useEffect, useMemo, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  CheckCircle2,
  Clock,
  Download,
  MapPin,
  Package,
  Phone,
  QrCode,
  Search,
  Truck,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  subscribeDeliveryAssignment,
  subscribeTrackingEvents,
} from '../lib/firestoreService';
import { downloadBookingReceipt } from '../lib/receipt';
import {
  buildCustomerTrackQrValue,
  buildMerchantScanQrValue,
  normalizeTrackingCodeInput,
} from '../lib/qrPayloads';
import { ShipmentTrackingMap } from './GoogleMapsWrapper';
import { SHIPMENT_STAGES, type DeliveryAssignmentRecord, type ShipmentTrackingEvent } from '../types/logistics';

export function TrackParcelScreen() {
  const { user, bookings, selectedTrackingAwb, setShowAuthModal, setActiveTab } = useApp();

  const [queryInput, setQueryInput] = useState(selectedTrackingAwb || '');
  const [activeCode, setActiveCode] = useState(selectedTrackingAwb || '');
  const [trackingEvents, setTrackingEvents] = useState<ShipmentTrackingEvent[]>([]);
  const [assignment, setAssignment] = useState<DeliveryAssignmentRecord | null>(null);
  const [showQrModal, setShowQrModal] = useState(false);

  useEffect(() => {
    if (selectedTrackingAwb) {
      setQueryInput(selectedTrackingAwb);
      setActiveCode(selectedTrackingAwb);
    } else if (!activeCode && bookings.length > 0) {
      setActiveCode(bookings[0].awbNumber);
      setQueryInput(bookings[0].awbNumber);
    }
  }, [selectedTrackingAwb, bookings, activeCode]);

  const activeBooking = useMemo(() => {
    const clean = normalizeTrackingCodeInput(activeCode);
    if (!clean) return bookings[0] || null;
    return (
      bookings.find(
        (b) =>
          b.awbNumber.toUpperCase() === clean ||
          b.bookingId.toUpperCase() === clean
      ) || null
    );
  }, [bookings, activeCode]);

  // Real-time Firestore tracking & live employee GPS listeners
  useEffect(() => {
    if (!user || !activeBooking) {
      setTrackingEvents([]);
      setAssignment(null);
      return;
    }

    const unsubTrack = subscribeTrackingEvents(
      user.uid,
      activeBooking.bookingId,
      setTrackingEvents
    );
    const unsubAssign = subscribeDeliveryAssignment(
      user.uid,
      activeBooking.bookingId,
      setAssignment
    );

    return () => {
      unsubTrack();
      unsubAssign();
    };
  }, [user, activeBooking]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setActiveCode(normalizeTrackingCodeInput(queryInput));
  };

  const currentStageIndex = useMemo(() => {
    if (!activeBooking) return -1;
    if (activeBooking.status === 'cancelled') return -1;
    return SHIPMENT_STAGES.findIndex((s) => s.key === activeBooking.status);
  }, [activeBooking]);

  // Strictly real GPS coordinates from assigned delivery executive — NEVER simulated!
  const liveCourierPosition = useMemo(() => {
    if (
      assignment &&
      typeof assignment.currentLat === 'number' &&
      typeof assignment.currentLng === 'number'
    ) {
      return {
        lat: assignment.currentLat,
        lng: assignment.currentLng,
        employeeName: assignment.employeeName,
        updatedLabel: assignment.gpsUpdatedAt?.toDate
          ? assignment.gpsUpdatedAt.toDate().toLocaleTimeString('en-IN', {
              hour: '2-digit',
              minute: '2-digit',
            })
          : undefined,
      };
    }
    const gpsEvent = trackingEvents.find(
      (ev) => typeof ev.liveGpsLat === 'number' && typeof ev.liveGpsLng === 'number'
    );
    if (gpsEvent && typeof gpsEvent.liveGpsLat === 'number' && typeof gpsEvent.liveGpsLng === 'number') {
      return {
        lat: gpsEvent.liveGpsLat,
        lng: gpsEvent.liveGpsLng,
        employeeName: activeBooking?.assignedEmployeeName || 'Delivery Executive',
        updatedLabel: gpsEvent.timestamp?.toDate
          ? gpsEvent.timestamp.toDate().toLocaleTimeString('en-IN', {
              hour: '2-digit',
              minute: '2-digit',
            })
          : undefined,
      };
    }
    return null;
  }, [assignment, trackingEvents, activeBooking]);

  const lastUpdatedText = useMemo(() => {
    const latest = trackingEvents[0]?.timestamp || activeBooking?.updatedAt || activeBooking?.createdAt;
    if (!latest?.toDate) return 'Just updated';
    return latest.toDate().toLocaleString('en-IN', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  }, [trackingEvents, activeBooking]);

  return (
    <div className="space-y-6 pb-10">
      {/* Header + AWB Search */}
      <div className="rounded-3xl border border-[#E2EAE5] bg-white p-5 sm:p-6">
        <h1 className="font-display text-2xl font-extrabold text-[#0F1F18]">
          Live Parcel Tracking
        </h1>
        <p className="mt-1 text-xs text-[#52685D]">
          Enter your AWB Tracking Number or select from your recent bookings.
        </p>

        <form onSubmit={handleSearch} className="mt-4 flex flex-col gap-2.5 sm:flex-row">
          <div className="flex flex-1 items-center rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3.5 focus-within:border-[#16A34A] focus-within:bg-white">
            <Search className="h-4 w-4 shrink-0 text-[#6C8277]" />
            <input
              type="text"
              value={queryInput}
              onChange={(e) => setQueryInput(e.target.value)}
              placeholder="Enter AWB (e.g. GRL8492014412) or Booking ID"
              className="w-full bg-transparent px-2.5 py-3 font-mono text-sm text-[#0F1F18] outline-none placeholder:font-sans placeholder:text-[#8CA096]"
            />
          </div>
          <button
            type="submit"
            className="min-h-[46px] shrink-0 rounded-xl bg-[#064E3B] px-6 text-sm font-bold text-white transition-colors hover:bg-[#022C22]"
          >
            Track Shipment
          </button>
        </form>

        {/* Quick Booking Selector */}
        {bookings.length > 0 && (
          <div className="mt-4 flex gap-2 overflow-x-auto pb-1 no-scrollbar">
            {bookings.slice(0, 6).map((b) => {
              const selected = activeBooking?.bookingId === b.bookingId;
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => {
                    setActiveCode(b.awbNumber);
                    setQueryInput(b.awbNumber);
                  }}
                  className={`shrink-0 rounded-xl border px-3 py-2 text-left text-xs transition-colors ${
                    selected
                      ? 'border-[#16A34A] bg-[#ECFDF5] font-bold text-[#064E3B]'
                      : 'border-[#E2EAE5] bg-[#F7F9F8] text-[#4A6156] hover:border-[#16A34A]'
                  }`}
                >
                  <span className="font-mono">{b.awbNumber}</span> · {b.deliveryAddress.city}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Unauthenticated / Empty / Not Found States */}
      {!user ? (
        <div className="rounded-3xl border border-[#E2EAE5] bg-white p-8 text-center">
          <Package className="mx-auto h-10 w-10 text-[#064E3B]" />
          <h2 className="mt-3 font-display text-lg font-bold text-[#0F1F18]">
            Sign in to track your shipments
          </h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-[#52685D]">
            For customer privacy and data protection, live shipment details and delivery executive info are accessible only to the booking owner.
          </p>
          <button
            type="button"
            onClick={() => setShowAuthModal(true)}
            className="mt-5 inline-flex min-h-[46px] items-center justify-center rounded-xl bg-[#16A34A] px-6 text-sm font-bold text-white hover:bg-[#15803D]"
          >
            Sign In to Track
          </button>
        </div>
      ) : !activeBooking ? (
        <div className="rounded-3xl border border-[#E2EAE5] bg-white p-8 text-center">
          <Truck className="mx-auto h-10 w-10 text-[#52685D]" />
          <h2 className="mt-3 font-display text-lg font-bold text-[#0F1F18]">
            {activeCode ? `No shipment found for "${activeCode}"` : 'No shipments to track yet'}
          </h2>
          <p className="mt-1 text-sm text-[#52685D]">
            {activeCode
              ? 'Check your AWB number or select one of your booked parcels above.'
              : 'Book your first parcel to see live 9-stage milestone tracking here.'}
          </p>
          <button
            type="button"
            onClick={() => setActiveTab('book')}
            className="mt-5 inline-flex min-h-[46px] items-center justify-center rounded-xl bg-[#16A34A] px-6 text-sm font-bold text-white hover:bg-[#15803D]"
          >
            Book a Parcel
          </button>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Left Column: Map + Summary + Assigned Executive */}
          <div className="space-y-5 lg:col-span-7">
            {/* Shipment Header Card */}
            <div className="rounded-3xl border border-[#E2EAE5] bg-white p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="font-mono text-xs font-semibold text-[#16A34A]">
                    AWB {activeBooking.awbNumber} · {activeBooking.serviceName}
                  </p>
                  <h2 className="mt-1 font-display text-xl font-extrabold text-[#0F1F18]">
                    {activeBooking.pickupAddress.city} → {activeBooking.deliveryAddress.city}
                  </h2>
                  <p className="mt-1 text-xs text-[#52685D]">
                    Last updated: {lastUpdatedText} · Est. Delivery: {activeBooking.estimatedDeliveryDate}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowQrModal((v) => !v)}
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3.5 text-xs font-semibold text-[#064E3B] hover:bg-[#ECFDF5]"
                  >
                    <QrCode className="h-4 w-4" />
                    AWB QR
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadBookingReceipt(activeBooking)}
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3.5 text-xs font-semibold text-[#064E3B] hover:bg-[#ECFDF5]"
                  >
                    <Download className="h-4 w-4" />
                    Receipt
                  </button>
                </div>
              </div>

              {activeBooking.lastHubLocation && (
                <div className="mt-4 flex items-start gap-3 rounded-2xl border border-[#B7E4C7] bg-[#ECFDF5] p-4 text-xs text-[#064E3B]">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#16A34A]" />
                  <div>
                    <p className="font-bold">
                      Latest Hub Scan Location: {activeBooking.lastHubLocation}
                    </p>
                    <p className="mt-0.5 text-[#2E5442]">
                      {activeBooking.lastScannedMerchantName
                        ? `Scanned at ${activeBooking.lastScannedMerchantName} Hub`
                        : 'Verified hub scan recorded'}
                    </p>
                  </div>
                </div>
              )}

              {showQrModal && (
                <div className="mt-4 grid gap-3 rounded-2xl border border-[#E2EAE5] bg-[#F7F9F8] p-4 sm:grid-cols-2">
                  <div className="flex items-center gap-3 rounded-xl bg-white p-3">
                    <div className="shrink-0 rounded-lg border border-[#E2EAE5] p-1.5">
                      <QRCodeSVG
                        value={buildCustomerTrackQrValue(activeBooking.awbNumber)}
                        size={84}
                        fgColor="#064E3B"
                      />
                    </div>
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold uppercase text-[#064E3B]">
                        QR 1 · Customer Track
                      </p>
                      <p className="mt-0.5 truncate font-mono text-xs font-bold text-[#0F1F18]">
                        {activeBooking.awbNumber}
                      </p>
                      <p className="mt-0.5 text-[11px] text-[#52685D]">
                        Customer order tracking QR
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 rounded-xl bg-white p-3">
                    <div className="shrink-0 rounded-lg border border-[#E2EAE5] p-1.5">
                      <QRCodeSVG
                        value={buildMerchantScanQrValue(
                          activeBooking.bookingId,
                          activeBooking.awbNumber
                        )}
                        size={84}
                        fgColor="#0F1F18"
                      />
                    </div>
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold uppercase text-[#0F1F18]">
                        QR 2 · Merchant Hub
                      </p>
                      <p className="mt-0.5 truncate font-mono text-xs font-bold text-[#0F1F18]">
                        {activeBooking.bookingId}
                      </p>
                      <p className="mt-0.5 text-[11px] text-[#52685D]">
                        Merchant scanner updates hub location
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {activeBooking.status === 'cancelled' && (
                <div className="mt-4 flex items-center gap-2.5 rounded-2xl border border-red-200 bg-red-50 p-3.5 text-xs font-medium text-red-800">
                  <XCircle className="h-4 w-4 shrink-0 text-red-600" />
                  <span>
                    Shipment Cancelled
                    {activeBooking.cancellationReason ? ` · ${activeBooking.cancellationReason}` : ''}
                  </span>
                </div>
              )}
            </div>

            {/* Interactive Google Maps Tracking */}
            <ShipmentTrackingMap
              origin={
                typeof activeBooking.pickupAddress.lat === 'number' &&
                typeof activeBooking.pickupAddress.lng === 'number'
                  ? {
                      lat: activeBooking.pickupAddress.lat,
                      lng: activeBooking.pickupAddress.lng,
                      label: `${activeBooking.pickupAddress.city} (${activeBooking.pickupAddress.pincode})`,
                    }
                  : null
              }
              destination={
                typeof activeBooking.deliveryAddress.lat === 'number' &&
                typeof activeBooking.deliveryAddress.lng === 'number'
                  ? {
                      lat: activeBooking.deliveryAddress.lat,
                      lng: activeBooking.deliveryAddress.lng,
                      label: `${activeBooking.deliveryAddress.city} (${activeBooking.deliveryAddress.pincode})`,
                    }
                  : null
              }
              liveCourier={liveCourierPosition}
            />

            {/* Assigned Delivery Executive Card (Only shown when genuinely assigned) */}
            {(assignment || activeBooking.assignedEmployeeName) ? (
              <div className="flex items-center justify-between gap-4 rounded-2xl border border-[#E2EAE5] bg-white p-5">
                <div className="flex items-center gap-3.5">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#ECFDF5] text-[#064E3B]">
                    <UserCheck className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-[#52685D]">
                      Assigned Delivery Executive
                    </p>
                    <p className="font-display text-base font-bold text-[#0F1F18]">
                      {assignment?.employeeName || activeBooking.assignedEmployeeName}
                    </p>
                  </div>
                </div>
                {(assignment?.employeePhone || activeBooking.assignedEmployeePhone) && (
                  <a
                    href={`tel:${assignment?.employeePhone || activeBooking.assignedEmployeePhone}`}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#16A34A] px-4 text-xs font-bold text-white hover:bg-[#15803D]"
                  >
                    <Phone className="h-4 w-4" />
                    Call Executive
                  </a>
                )}
              </div>
            ) : (
              <div className="flex items-start gap-3 rounded-2xl border border-[#E2EAE5] bg-white p-4 text-xs text-[#4A6156]">
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#064E3B]" />
                <div>
                  <p className="font-semibold text-[#0F1F18]">Executive Assignment Pending</p>
                  <p className="mt-0.5">
                    As soon as a GramReach pickup or delivery executive is assigned to AWB{' '}
                    <span className="font-mono">{activeBooking.awbNumber}</span>, their name, verified contact option, and real-time GPS updates will appear here.
                  </p>
                </div>
              </div>
            )}

            {/* Scan Timeline Log */}
            <div className="rounded-3xl border border-[#E2EAE5] bg-white p-5 sm:p-6">
              <h3 className="font-display text-base font-bold text-[#0F1F18]">
                Tracking Activity Log
              </h3>
              <div className="mt-4 space-y-4">
                {trackingEvents.length === 0 ? (
                  <p className="text-xs text-[#52685D]">
                    Booking confirmed. Further hub and transit scans will stream here in real time.
                  </p>
                ) : (
                  trackingEvents.map((ev) => {
                    const ts = ev.timestamp?.toDate
                      ? ev.timestamp.toDate().toLocaleString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : 'Recorded';
                    return (
                      <div key={ev.id} className="flex gap-3">
                        <div className="mt-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#ECFDF5] text-[#16A34A]">
                          <MapPin className="h-3.5 w-3.5" />
                        </div>
                        <div className="min-w-0 flex-1 border-b border-[#EEF3F0] pb-3.5 last:border-b-0">
                          <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <p className="text-sm font-bold text-[#0F1F18]">{ev.title}</p>
                            <span className="font-mono text-[11px] text-[#6C8277]">{ts}</span>
                          </div>
                          <p className="mt-0.5 text-xs text-[#4A6156]">{ev.description}</p>
                          <p className="mt-1 text-[11px] font-medium text-[#064E3B]">
                            {ev.locationLabel}
                          </p>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          {/* Right Column: Complete 9-Stage Shipment Progress */}
          <div className="lg:col-span-5">
            <div className="rounded-3xl border border-[#E2EAE5] bg-white p-5 sm:p-6">
              <h3 className="font-display text-base font-bold text-[#0F1F18]">
                9-Stage Shipment Progress
              </h3>
              <p className="mt-1 text-xs text-[#52685D]">
                Live status synchronized with GramReach hub &amp; fleet scanners
              </p>

              <ol className="mt-5 space-y-0">
                {SHIPMENT_STAGES.map((stage, idx) => {
                  const completed = currentStageIndex >= idx;
                  const isCurrent = currentStageIndex === idx;
                  const isLast = idx === SHIPMENT_STAGES.length - 1;

                  return (
                    <li key={stage.key} className="relative flex gap-3.5 pb-5 last:pb-0">
                      {!isLast && (
                        <div
                          className={`absolute left-[13px] top-7 h-[calc(100%-20px)] w-0.5 ${
                            currentStageIndex > idx ? 'bg-[#16A34A]' : 'bg-[#E2EAE5]'
                          }`}
                        />
                      )}
                      <div
                        className={`relative z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                          completed
                            ? 'bg-[#16A34A] text-white'
                            : 'border border-[#CBD8D1] bg-white text-[#7A9085]'
                        }`}
                      >
                        {completed ? <CheckCircle2 className="h-4 w-4" /> : idx + 1}
                      </div>
                      <div className="min-w-0 pt-0.5">
                        <p
                          className={`text-sm font-bold ${
                            isCurrent
                              ? 'text-[#064E3B]'
                              : completed
                                ? 'text-[#0F1F18]'
                                : 'text-[#6C8277]'
                          }`}
                        >
                          {stage.label}
                        </p>
                        <p className="mt-0.5 text-xs text-[#52685D]">{stage.description}</p>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
