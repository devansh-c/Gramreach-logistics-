import { useMemo, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  AlertTriangle,
  Download,
  Eye,
  MapPin,
  Package,
  Truck,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { cancelCustomerBooking } from '../lib/firestoreService';
import { downloadBookingReceipt } from '../lib/receipt';
import {
  buildCustomerTrackQrValue,
  buildMerchantScanQrValue,
} from '../lib/qrPayloads';
import { StatusIndicator } from './HomeDashboard';
import type { BookingRecord } from '../types/logistics';

type FilterKey = 'all' | 'pending' | 'confirmed' | 'in_transit' | 'delivered' | 'cancelled';

const FILTER_TABS: Array<{ key: FilterKey; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'pending', label: 'Pending' },
  { key: 'confirmed', label: 'Confirmed' },
  { key: 'in_transit', label: 'In Transit' },
  { key: 'delivered', label: 'Delivered' },
  { key: 'cancelled', label: 'Cancelled' },
];

export function MyBookingsScreen() {
  const { user, bookings, openTrackShipment, setActiveTab, setShowAuthModal, showToast } = useApp();

  const [filter, setFilter] = useState<FilterKey>('all');
  const [selectedBooking, setSelectedBooking] = useState<BookingRecord | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  const filteredBookings = useMemo(() => {
    return bookings.filter((b) => {
      if (filter === 'all') return true;
      if (filter === 'pending') {
        return b.paymentStatus === 'pending' || b.status === 'pickup_assigned';
      }
      if (filter === 'confirmed') {
        return b.status === 'booking_confirmed' || b.status === 'pickup_assigned';
      }
      if (filter === 'in_transit') {
        return [
          'pickup_boy_on_the_way',
          'parcel_picked_up',
          'reached_origin_hub',
          'in_transit',
          'reached_destination_hub',
          'out_for_delivery',
        ].includes(b.status);
      }
      if (filter === 'delivered') return b.status === 'delivered';
      if (filter === 'cancelled') return b.status === 'cancelled';
      return true;
    });
  }, [bookings, filter]);

  const handleCancelBooking = async (booking: BookingRecord) => {
    setCancellingId(booking.bookingId);
    try {
      await cancelCustomerBooking(booking, 'Cancelled by customer via GramReach Customer App');
      showToast(`Booking ${booking.awbNumber} cancelled.`, 'info');
      setSelectedBooking(null);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Unable to cancel booking.',
        'error'
      );
    } finally {
      setCancellingId(null);
    }
  };

  if (!user) {
    return (
      <div className="rounded-3xl border border-[#E2EAE5] bg-white p-8 text-center">
        <Package className="mx-auto h-10 w-10 text-[#064E3B]" />
        <h1 className="mt-3 font-display text-xl font-bold text-[#0F1F18]">My Bookings</h1>
        <p className="mx-auto mt-1 max-w-md text-sm text-[#52685D]">
          Sign in to access all your parcel bookings, download receipts, and track live delivery progress.
        </p>
        <button
          type="button"
          onClick={() => setShowAuthModal(true)}
          className="mt-5 inline-flex min-h-[46px] items-center justify-center rounded-xl bg-[#16A34A] px-6 text-sm font-bold text-white hover:bg-[#15803D]"
        >
          Sign In
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-[#0F1F18]">My Bookings</h1>
          <p className="mt-1 text-xs text-[#52685D]">
            {bookings.length} total shipment{bookings.length === 1 ? '' : 's'} booked on your account
          </p>
        </div>
        <button
          type="button"
          onClick={() => setActiveTab('book')}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#16A34A] px-5 text-xs font-bold text-white hover:bg-[#15803D]"
        >
          <Package className="h-4 w-4" />
          New Booking
        </button>
      </div>

      {/* Interactive Filter Tabs */}
      <div className="flex gap-1.5 overflow-x-auto rounded-2xl bg-[#EEF3F0] p-1.5 no-scrollbar">
        {FILTER_TABS.map((t) => {
          const active = filter === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setFilter(t.key)}
              className={`min-h-[40px] shrink-0 whitespace-nowrap rounded-xl px-4 text-xs font-semibold transition-colors ${
                active
                  ? 'bg-white text-[#064E3B] shadow-sm'
                  : 'text-[#4A6156] hover:text-[#0F1F18]'
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Bookings List */}
      {filteredBookings.length === 0 ? (
        <div className="rounded-3xl border border-[#E2EAE5] bg-white p-10 text-center">
          <p className="font-display text-base font-bold text-[#0F1F18]">
            No bookings in this category
          </p>
          <p className="mt-1 text-xs text-[#52685D]">
            {filter === 'all'
              ? 'Book your first doorstep pickup to get started.'
              : 'Switch tabs or book a new parcel shipment.'}
          </p>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {filteredBookings.map((b) => {
            const dateStr = b.createdAt?.toDate
              ? b.createdAt.toDate().toLocaleDateString('en-IN', {
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric',
                })
              : 'Recent';

            return (
              <div
                key={b.id}
                className="flex flex-col justify-between rounded-2xl border border-[#E2EAE5] bg-white p-5"
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#52685D]">
                    <span className="font-mono font-bold text-[#064E3B]">{b.awbNumber}</span>
                    <span>{dateStr}</span>
                  </div>

                  <div className="mt-2.5 flex items-baseline justify-between gap-2">
                    <h2 className="font-display text-base font-bold text-[#0F1F18]">
                      {b.pickupAddress.city} → {b.deliveryAddress.city}
                    </h2>
                    <span className="font-mono text-base font-extrabold tabular-nums text-[#064E3B]">
                      ₹{b.pricing.totalAmount}
                    </span>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#52685D] tabular-nums">
                    <StatusIndicator status={b.status} />
                    <span aria-hidden="true">·</span>
                    <span>{b.parcelSummary.chargeableWeightKg} kg</span>
                    <span aria-hidden="true">·</span>
                    <span>{b.serviceName}</span>
                    <span aria-hidden="true">·</span>
                    <span>{b.paymentMethod.toUpperCase()}</span>
                  </div>
                  {b.lastHubLocation && (
                    <div className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-[#ECFDF5] px-2.5 py-1 text-[11px] font-semibold text-[#064E3B]">
                      <MapPin className="h-3 w-3 shrink-0 text-[#16A34A]" />
                      <span>
                        Hub Scan: {b.lastHubLocation}
                        {b.lastScannedMerchantName ? ` (${b.lastScannedMerchantName})` : ''}
                      </span>
                    </div>
                  )}
                </div>

                <div className="mt-4 flex flex-wrap gap-2 border-t border-[#EEF3F0] pt-4">
                  <button
                    type="button"
                    onClick={() => openTrackShipment(b.awbNumber)}
                    className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#064E3B] px-3.5 text-xs font-bold text-white hover:bg-[#022C22]"
                  >
                    <Truck className="h-3.5 w-3.5" />
                    Track Parcel
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedBooking(b)}
                    className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3.5 text-xs font-semibold text-[#064E3B] hover:bg-[#ECFDF5]"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    View Details
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadBookingReceipt(b)}
                    aria-label="Download receipt"
                    className="inline-flex min-h-[42px] min-w-[42px] items-center justify-center rounded-xl border border-[#D4E0D9] bg-white text-[#064E3B] hover:bg-[#ECFDF5]"
                  >
                    <Download className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Booking Details Modal / Bottom Sheet */}
      {selectedBooking && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#022C22]/50 p-0 backdrop-blur-sm sm:items-center sm:p-4">
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-t-3xl bg-white p-6 shadow-2xl sm:rounded-3xl">
            <div className="flex items-start justify-between gap-4 border-b border-[#EEF3F0] pb-4">
              <div>
                <p className="font-mono text-xs font-semibold text-[#16A34A]">
                  AWB {selectedBooking.awbNumber}
                </p>
                <h3 className="mt-0.5 font-display text-lg font-extrabold text-[#0F1F18]">
                  Booking Details
                </h3>
                <p className="font-mono text-[11px] text-[#52685D]">
                  ID: {selectedBooking.bookingId}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedBooking(null)}
                aria-label="Close booking details"
                className="flex h-10 w-10 items-center justify-center rounded-xl text-[#4A6156] hover:bg-[#EEF3F0]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-4 text-sm">
              <div className="flex items-center justify-between">
                <StatusIndicator status={selectedBooking.status} />
                <span className="text-xs text-[#52685D]">
                  Est. Delivery: {selectedBooking.estimatedDeliveryDate}
                </span>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-2xl bg-[#F7F9F8] p-4">
                  <p className="text-xs font-semibold text-[#52685D]">Pickup From</p>
                  <p className="mt-1 font-bold text-[#0F1F18]">
                    {selectedBooking.pickupAddress.contactName}
                  </p>
                  <p className="mt-0.5 text-xs text-[#4A6156]">
                    {selectedBooking.pickupAddress.houseFlat}, {selectedBooking.pickupAddress.streetArea},{' '}
                    {selectedBooking.pickupAddress.city}, {selectedBooking.pickupAddress.state} –{' '}
                    {selectedBooking.pickupAddress.pincode}
                  </p>
                  <p className="mt-1 font-mono text-xs text-[#064E3B]">
                    {selectedBooking.pickupAddress.mobile}
                  </p>
                </div>

                <div className="rounded-2xl bg-[#F7F9F8] p-4">
                  <p className="text-xs font-semibold text-[#52685D]">Deliver To</p>
                  <p className="mt-1 font-bold text-[#0F1F18]">
                    {selectedBooking.deliveryAddress.contactName}
                  </p>
                  <p className="mt-0.5 text-xs text-[#4A6156]">
                    {selectedBooking.deliveryAddress.houseFlat}, {selectedBooking.deliveryAddress.streetArea},{' '}
                    {selectedBooking.deliveryAddress.city}, {selectedBooking.deliveryAddress.state} –{' '}
                    {selectedBooking.deliveryAddress.pincode}
                  </p>
                  <p className="mt-1 font-mono text-xs text-[#064E3B]">
                    {selectedBooking.deliveryAddress.mobile}
                  </p>
                </div>
              </div>

              <div className="rounded-2xl border border-[#E2EAE5] p-4 text-xs">
                <p className="font-bold text-[#0F1F18]">Parcel &amp; Pricing</p>
                <p className="mt-1 text-[#4A6156]">
                  {selectedBooking.parcelSummary.parcelType} · {selectedBooking.parcelSummary.packageCount} pkg ·{' '}
                  {selectedBooking.parcelSummary.actualWeightKg} kg actual /{' '}
                  {selectedBooking.parcelSummary.chargeableWeightKg} kg chargeable
                </p>
                <div className="mt-3 flex items-baseline justify-between border-t border-[#EEF3F0] pt-2.5 text-sm font-bold text-[#064E3B]">
                  <span>
                    Total ({selectedBooking.paymentMethod.toUpperCase()} ·{' '}
                    {selectedBooking.paymentStatus.replace('_', ' ').toUpperCase()})
                  </span>
                  <span className="font-mono tabular-nums">₹{selectedBooking.pricing.totalAmount}</span>
                </div>
              </div>

              {selectedBooking.lastHubLocation && (
                <div className="flex items-start gap-2.5 rounded-2xl border border-[#B7E4C7] bg-[#ECFDF5] p-3.5 text-xs text-[#064E3B]">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#16A34A]" />
                  <div>
                    <p className="font-bold">Latest Hub Scan Location</p>
                    <p className="mt-0.5 font-medium">
                      {selectedBooking.lastHubLocation}
                      {selectedBooking.lastScannedMerchantName
                        ? ` · Scanned by ${selectedBooking.lastScannedMerchantName}`
                        : ''}
                    </p>
                  </div>
                </div>
              )}

              {/* Dual QR Codes (Customer Track + Merchant Hub Scan) */}
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="flex flex-col items-center rounded-2xl border border-[#E2EAE5] bg-[#F7F9F8] p-3.5 text-center">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#064E3B]">
                    QR 1 · Customer Order Track
                  </p>
                  <div className="mt-2 rounded-xl bg-white p-2">
                    <QRCodeSVG
                      value={buildCustomerTrackQrValue(selectedBooking.awbNumber)}
                      size={92}
                      fgColor="#064E3B"
                    />
                  </div>
                  <p className="mt-1.5 text-[11px] text-[#52685D]">
                    Scan to track live order progress
                  </p>
                </div>

                <div className="flex flex-col items-center rounded-2xl border border-[#E2EAE5] bg-[#F7F9F8] p-3.5 text-center">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#0F1F18]">
                    QR 2 · Merchant Hub Scan
                  </p>
                  <div className="mt-2 rounded-xl bg-white p-2">
                    <QRCodeSVG
                      value={buildMerchantScanQrValue(
                        selectedBooking.bookingId,
                        selectedBooking.awbNumber
                      )}
                      size={92}
                      fgColor="#0F1F18"
                    />
                  </div>
                  <p className="mt-1.5 text-[11px] text-[#52685D]">
                    For Merchant Hub dispatch &amp; delivery scan
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => downloadBookingReceipt(selectedBooking)}
                  className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#064E3B] px-4 text-xs font-bold text-white hover:bg-[#022C22]"
                >
                  <Download className="h-4 w-4" />
                  Download Receipt
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const awb = selectedBooking.awbNumber;
                    setSelectedBooking(null);
                    openTrackShipment(awb);
                  }}
                  className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#16A34A] px-4 text-xs font-bold text-white hover:bg-[#15803D]"
                >
                  <Truck className="h-4 w-4" />
                  Track Live
                </button>
              </div>

              {(selectedBooking.status === 'booking_confirmed' ||
                selectedBooking.status === 'pickup_assigned') && (
                <button
                  type="button"
                  disabled={cancellingId === selectedBooking.bookingId}
                  onClick={() => handleCancelBooking(selectedBooking)}
                  className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50"
                >
                  <AlertTriangle className="h-4 w-4" />
                  {cancellingId === selectedBooking.bookingId
                    ? 'Cancelling...'
                    : 'Cancel Booking (Before Pickup)'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
