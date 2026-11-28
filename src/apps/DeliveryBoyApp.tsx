import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  IndianRupee,
  Loader2,
  MapPin,
  Navigation,
  PackageCheck,
  Phone,
  Radio,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  adminSaveEmployee,
  BOOTSTRAPPED_ADMIN_EMAIL,
  employeeAdvanceShipmentStage,
  employeeTransmitLiveGps,
  getEmployeeRecord,
  subscribeEmployeeAssignedBookings,
  subscribeEmployeeAssignments,
} from '../lib/ecosystemService';
import { formatInr, formatWeightKg } from '../lib/currency';
import { StatusIndicator } from '../components/HomeDashboard';
import {
  SHIPMENT_STAGES,
  type BookingRecord,
  type DeliveryAssignmentRecord,
  type EmployeeRecord,
  type ShipmentStatus,
} from '../types/logistics';

const STAGE_ORDER: ShipmentStatus[] = SHIPMENT_STAGES.map((s) => s.key);

function getNextStage(current: ShipmentStatus): ShipmentStatus | null {
  const idx = STAGE_ORDER.indexOf(current);
  if (idx < 0 || idx >= STAGE_ORDER.length - 1) return null;
  return STAGE_ORDER[idx + 1];
}

export function DeliveryBoyApp() {
  const { user, authReady, profile, setShowAuthModal, showToast } = useApp();

  const [tab, setTab] = useState<'tasks' | 'gps' | 'completed'>('tasks');
  const [employee, setEmployee] = useState<EmployeeRecord | null>(null);
  const [loadingEmployee, setLoadingEmployee] = useState(false);
  const [assignedBookings, setAssignedBookings] = useState<BookingRecord[]>([]);
  const [assignments, setAssignments] = useState<DeliveryAssignmentRecord[]>([]);
  const [busyBookingId, setBusyBookingId] = useState<string | null>(null);
  const [activatingSelf, setActivatingSelf] = useState(false);

  // Genuine Live GPS tracking state (never simulated)
  const [liveTrackingBookingId, setLiveTrackingBookingId] = useState<string | null>(null);
  const [lastGpsFix, setLastGpsFix] = useState<{
    lat: number;
    lng: number;
    time: string;
    awb: string;
  } | null>(null);
  const gpsWatchIdRef = useRef<number | null>(null);

  const isAdminUser = Boolean(
    user?.email && user.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()
  );

  // Load employee profile
  useEffect(() => {
    if (!authReady || !user) {
      setEmployee(null);
      return;
    }
    let cancelled = false;
    setLoadingEmployee(true);
    getEmployeeRecord(user.uid)
      .then((rec) => {
        if (!cancelled) setEmployee(rec);
      })
      .catch(() => {
        if (!cancelled) setEmployee(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingEmployee(false);
      });
    return () => {
      cancelled = true;
    };
  }, [authReady, user]);

  // Subscribe to bookings & delivery_assignments assigned to this executive
  useEffect(() => {
    if (!authReady || !user) {
      setAssignedBookings([]);
      setAssignments([]);
      return;
    }
    const unsubBookings = subscribeEmployeeAssignedBookings(user.uid, setAssignedBookings);
    const unsubAssign = subscribeEmployeeAssignments(user.uid, setAssignments);
    return () => {
      unsubBookings();
      unsubAssign();
    };
  }, [authReady, user]);

  // Cleanup GPS watch on unmount
  useEffect(() => {
    return () => {
      if (gpsWatchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(gpsWatchIdRef.current);
      }
    };
  }, []);

  const activeTasks = useMemo(
    () => assignedBookings.filter((b) => b.status !== 'delivered' && b.status !== 'cancelled'),
    [assignedBookings]
  );

  const completedTasks = useMemo(
    () => assignedBookings.filter((b) => b.status === 'delivered'),
    [assignedBookings]
  );

  const codToCollect = useMemo(
    () =>
      activeTasks
        .filter((b) => b.paymentMethod === 'cod' && b.paymentStatus !== 'cod_collected')
        .reduce((sum, b) => sum + (b.pricing?.totalAmount || 0), 0),
    [activeTasks]
  );

  const assignmentByBooking = useMemo(() => {
    const map = new Map<string, DeliveryAssignmentRecord>();
    assignments.forEach((a) => {
      if (!map.has(a.bookingId) || a.status !== 'completed') {
        map.set(a.bookingId, a);
      }
    });
    return map;
  }, [assignments]);

  const handleActivateSelfAsExecutive = async () => {
    if (!user) return;
    setActivatingSelf(true);
    try {
      await adminSaveEmployee({
        uid: user.uid,
        fullName: profile?.fullName || user.displayName || 'GramReach Executive',
        phone: profile?.mobile || '+919876543210',
        role: 'delivery_boy',
        branchId: 'BR-DEL-01',
        vehicleNumber: 'GRL-EV-01',
        isActive: true,
      });
      const rec = await getEmployeeRecord(user.uid);
      setEmployee(rec);
      showToast('Executive profile activated! You can now accept and deliver assigned parcels.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to activate executive profile.', 'error');
    } finally {
      setActivatingSelf(false);
    }
  };

  const captureOptionalGps = (): Promise<{ lat: number; lng: number } | null> => {
    return new Promise((resolve) => {
      if (!navigator.geolocation) {
        resolve(null);
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
        () => resolve(null),
        { enableHighAccuracy: true, timeout: 6000 }
      );
    });
  };

  const handleAdvanceStage = async (booking: BookingRecord, targetStage?: ShipmentStatus) => {
    const nextStage = targetStage || getNextStage(booking.status);
    if (!nextStage) return;
    setBusyBookingId(booking.bookingId);
    try {
      const gps = await captureOptionalGps();
      const assignment = assignmentByBooking.get(booking.bookingId);
      const locationLabel =
        nextStage === 'pickup_boy_on_the_way' || nextStage === 'parcel_picked_up'
          ? `${booking.pickupAddress.city} (${booking.pickupAddress.pincode})`
          : nextStage === 'out_for_delivery' || nextStage === 'delivered'
            ? `${booking.deliveryAddress.city} (${booking.deliveryAddress.pincode})`
            : `${booking.pickupAddress.city} → ${booking.deliveryAddress.city} Hub`;

      await employeeAdvanceShipmentStage({
        booking,
        assignmentId: assignment?.id,
        nextStatus: nextStage,
        locationLabel,
        gpsCoords: gps,
        collectCod: nextStage === 'delivered' && booking.paymentMethod === 'cod',
        updatedByRole: employee?.isActive ? 'delivery_boy' : 'admin',
      });
      const label = SHIPMENT_STAGES.find((s) => s.key === nextStage)?.label || nextStage;
      showToast(`${booking.awbNumber} updated to ${label}.`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update shipment stage.', 'error');
    } finally {
      setBusyBookingId(null);
    }
  };

  const stopLiveGps = () => {
    if (gpsWatchIdRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(gpsWatchIdRef.current);
      gpsWatchIdRef.current = null;
    }
    setLiveTrackingBookingId(null);
  };

  const handleToggleLiveGps = (booking: BookingRecord) => {
    if (liveTrackingBookingId === booking.bookingId) {
      stopLiveGps();
      showToast('Live GPS broadcast stopped.', 'info');
      return;
    }

    const assignment = assignmentByBooking.get(booking.bookingId);
    if (!assignment) {
      showToast('This shipment needs an active delivery assignment before GPS can be streamed.', 'error');
      return;
    }
    if (!navigator.geolocation) {
      showToast('Device geolocation is not available in this browser.', 'error');
      return;
    }

    stopLiveGps();
    setLiveTrackingBookingId(booking.bookingId);
    const execName = employee?.fullName || profile?.fullName || 'Delivery Executive';

    const pushCoords = async (lat: number, lng: number) => {
      try {
        await employeeTransmitLiveGps({
          assignmentId: assignment.id,
          booking,
          lat,
          lng,
          employeeName: execName,
        });
        setLastGpsFix({
          lat,
          lng,
          awb: booking.awbNumber,
          time: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        });
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not publish GPS fix.', 'error');
        stopLiveGps();
      }
    };

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        pushCoords(pos.coords.latitude, pos.coords.longitude);
      },
      () => {
        showToast('Location permission denied. Live GPS requires real device coordinates.', 'error');
        stopLiveGps();
      },
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 15000 }
    );
    gpsWatchIdRef.current = watchId;
    showToast(`Transmitting live GPS for ${booking.awbNumber}.`, 'success');
  };

  if (!user) {
    return (
      <div className="mx-auto max-w-lg rounded-3xl border border-[#E2EAE5] bg-white p-8 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#ECFDF5] text-[#064E3B]">
          <Truck className="h-6 w-6" />
        </div>
        <h1 className="mt-4 font-display text-2xl font-extrabold text-[#0F1F18]">
          GramReach Delivery Boy App
        </h1>
        <p className="mt-2 text-sm text-[#4A6156]">
          Sign in with your authorized GramReach executive account to view assigned pickups, advance shipment scans, collect COD, and broadcast real-time GPS.
        </p>
        <button
          type="button"
          onClick={() => setShowAuthModal(true)}
          className="mt-6 inline-flex min-h-[48px] items-center justify-center rounded-xl bg-[#16A34A] px-6 text-sm font-bold text-white hover:bg-[#15803D]"
        >
          Sign In as Delivery Executive
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-8">
      {/* Header Banner */}
      <section className="flex flex-col justify-between gap-4 rounded-3xl bg-[#064E3B] p-6 text-white sm:flex-row sm:items-center">
        <div>
          <p className="text-xs font-semibold text-emerald-300">
            GramReach Logistics · Field Executive Portal
          </p>
          <h1 className="mt-1 font-display text-2xl font-extrabold">
            {employee ? `Hello, ${employee.fullName}` : 'Delivery Boy Workspace'}
          </h1>
          <p className="mt-1 text-xs text-emerald-100/85">
            {employee
              ? `Branch: ${employee.branchId} · Vehicle: ${employee.vehicleNumber || 'Assigned'} · Real-time Firestore Dispatch`
              : 'Your assigned pickups, deliveries, and genuine GPS broadcast sync directly with Customer Live Tracking.'}
          </p>
        </div>

        <div className="grid grid-cols-3 gap-2.5 text-center sm:min-w-[290px]">
          <div className="rounded-2xl bg-white/10 p-3">
            <p className="font-mono text-xl font-extrabold tabular-nums">{activeTasks.length}</p>
            <p className="text-[11px] text-emerald-200">Active</p>
          </div>
          <div className="rounded-2xl bg-white/10 p-3">
            <p className="font-mono text-xl font-extrabold tabular-nums">{completedTasks.length}</p>
            <p className="text-[11px] text-emerald-200">Delivered</p>
          </div>
          <div className="rounded-2xl bg-white/10 p-3">
            <p className="font-mono text-base font-extrabold tabular-nums">
              {formatInr(codToCollect)}
            </p>
            <p className="text-[11px] text-emerald-200">COD Due</p>
          </div>
        </div>
      </section>

      {/* Executive Enrollment Notice if not yet registered in `employees` */}
      {!loadingEmployee && !employee && (
        <div className="flex flex-col justify-between gap-4 rounded-2xl border border-amber-200 bg-amber-50 p-5 sm:flex-row sm:items-center">
          <div>
            <p className="text-sm font-bold text-amber-950">
              Your account is not registered as an active Delivery Executive yet
            </p>
            <p className="mt-1 text-xs text-amber-900/90">
              Ask your GramReach Admin to add your UID (<code className="font-mono">{user.uid}</code>) under Admin Panel → Fleet &amp; Branches.
            </p>
          </div>
          {isAdminUser && (
            <button
              type="button"
              disabled={activatingSelf}
              onClick={handleActivateSelfAsExecutive}
              className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl bg-[#064E3B] px-4 text-xs font-bold text-white hover:bg-[#022C22] disabled:opacity-60"
            >
              {activatingSelf ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
              Activate Myself as Executive
            </button>
          )}
        </div>
      )}

      {/* Sub-navigation tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'tasks' as const, label: `Active Assignments (${activeTasks.length})` },
          { id: 'gps' as const, label: 'Live GPS Broadcast' },
          { id: 'completed' as const, label: `Completed (${completedTasks.length})` },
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

      {/* TAB 1: ACTIVE TASKS */}
      {tab === 'tasks' && (
        <div className="space-y-4">
          {activeTasks.length === 0 ? (
            <div className="rounded-3xl border border-[#E2EAE5] bg-white p-8 text-center">
              <ClipboardCheck className="mx-auto h-8 w-8 text-[#6C8277]" />
              <h2 className="mt-3 font-display text-base font-bold text-[#0F1F18]">
                No active pickup or delivery tasks assigned yet
              </h2>
              <p className="mt-1 text-xs text-[#52685D]">
                When an Admin assigns a shipment to your executive account from the Admin Panel, it appears here in real time.
              </p>
            </div>
          ) : (
            activeTasks.map((b) => {
              const nextStage = getNextStage(b.status);
              const nextLabel = nextStage
                ? SHIPMENT_STAGES.find((s) => s.key === nextStage)?.label
                : null;
              const isStreaming = liveTrackingBookingId === b.bookingId;

              return (
                <div
                  key={b.bookingId}
                  className="rounded-3xl border border-[#E2EAE5] bg-white p-5 sm:p-6"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono font-bold text-[#064E3B]">{b.awbNumber}</span>
                        <span aria-hidden="true">·</span>
                        <StatusIndicator status={b.status} />
                      </div>
                      <h3 className="mt-1 font-display text-lg font-extrabold text-[#0F1F18]">
                        {b.pickupAddress.city} ({b.pickupAddress.pincode}) → {b.deliveryAddress.city} ({b.deliveryAddress.pincode})
                      </h3>
                      <p className="mt-0.5 text-xs text-[#52685D] tabular-nums">
                        {formatWeightKg(b.parcelSummary.actualWeightKg)} KG · {b.parcelSummary.parcelType} ·{' '}
                        {b.paymentMethod === 'cod'
                          ? `Collect COD ${formatInr(b.pricing.totalAmount)}`
                          : `Prepaid ${formatInr(b.pricing.totalAmount)}`}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleToggleLiveGps(b)}
                      className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold transition-colors ${
                        isStreaming
                          ? 'bg-amber-600 text-white hover:bg-amber-700'
                          : 'border border-[#D4E0D9] bg-[#F7F9F8] text-[#064E3B] hover:border-[#16A34A] hover:bg-[#ECFDF5]'
                      }`}
                    >
                      <Radio className={`h-3.5 w-3.5 ${isStreaming ? 'animate-pulse' : ''}`} />
                      {isStreaming ? 'Stop Live GPS' : 'Start Live GPS'}
                    </button>
                  </div>

                  {/* Pickup & Delivery Contact Cards */}
                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    <div className="rounded-2xl border border-[#EEF3F0] bg-[#F7F9F8] p-3.5 text-xs">
                      <p className="font-bold text-[#064E3B]">Pickup Point</p>
                      <p className="mt-1 font-semibold text-[#0F1F18]">{b.pickupAddress.contactName}</p>
                      <p className="mt-0.5 text-[#4A6156]">
                        {b.pickupAddress.houseFlat}, {b.pickupAddress.streetArea}, {b.pickupAddress.city} – {b.pickupAddress.pincode}
                      </p>
                      <a
                        href={`tel:${b.pickupAddress.mobile}`}
                        className="mt-2 inline-flex items-center gap-1 font-mono font-semibold text-[#16A34A] hover:underline"
                      >
                        <Phone className="h-3 w-3" />
                        {b.pickupAddress.mobile}
                      </a>
                    </div>

                    <div className="rounded-2xl border border-[#EEF3F0] bg-[#F7F9F8] p-3.5 text-xs">
                      <p className="font-bold text-[#064E3B]">Delivery Destination</p>
                      <p className="mt-1 font-semibold text-[#0F1F18]">{b.deliveryAddress.contactName}</p>
                      <p className="mt-0.5 text-[#4A6156]">
                        {b.deliveryAddress.houseFlat}, {b.deliveryAddress.streetArea}, {b.deliveryAddress.city} – {b.deliveryAddress.pincode}
                      </p>
                      <a
                        href={`tel:${b.deliveryAddress.mobile}`}
                        className="mt-2 inline-flex items-center gap-1 font-mono font-semibold text-[#16A34A] hover:underline"
                      >
                        <Phone className="h-3 w-3" />
                        {b.deliveryAddress.mobile}
                      </a>
                    </div>
                  </div>

                  {/* Action Row */}
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#EEF3F0] pt-4">
                    <div className="flex items-center gap-2 text-xs text-[#52685D]">
                      <IndianRupee className="h-3.5 w-3.5 text-[#16A34A]" />
                      <span>
                        {b.paymentMethod === 'cod'
                          ? `COD Receivable: ${formatInr(b.pricing.totalAmount)}`
                          : 'Paid Online — No cash to collect'}
                      </span>
                    </div>

                    {nextStage && (
                      <button
                        type="button"
                        disabled={busyBookingId === b.bookingId}
                        onClick={() => handleAdvanceStage(b, nextStage)}
                        className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#16A34A] px-5 text-xs font-bold text-white hover:bg-[#15803D] disabled:opacity-60"
                      >
                        {busyBookingId === b.bookingId ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <CheckCircle2 className="h-4 w-4" />
                        )}
                        <span>Mark as {nextLabel}</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* TAB 2: LIVE GPS BROADCAST STATUS */}
      {tab === 'gps' && (
        <div className="rounded-3xl border border-[#E2EAE5] bg-white p-6">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#ECFDF5] text-[#064E3B]">
              <Navigation className="h-5 w-5" />
            </span>
            <div>
              <h2 className="font-display text-lg font-bold text-[#0F1F18]">
                Verified Executive GPS Stream
              </h2>
              <p className="text-xs text-[#52685D]">
                Only genuine device GPS coordinates are sent to Firestore. Customers see your live pin on Google Maps strictly while broadcast is active.
              </p>
            </div>
          </div>

          {lastGpsFix ? (
            <div className="mt-5 rounded-2xl border border-[#B7E4C7] bg-[#ECFDF5] p-4 text-xs text-[#064E3B]">
              <p className="font-bold">Last Verified GPS Fix Published</p>
              <p className="mt-1 font-mono tabular-nums">
                AWB: {lastGpsFix.awb} · Lat {lastGpsFix.lat.toFixed(5)}, Lng {lastGpsFix.lng.toFixed(5)} · {lastGpsFix.time}
              </p>
            </div>
          ) : (
            <div className="mt-5 rounded-2xl border border-[#E2EAE5] bg-[#F7F9F8] p-4 text-xs text-[#52685D]">
              No live GPS ping sent in this session yet. Tap <strong>Start Live GPS</strong> on any assigned task to begin transmitting your real location.
            </div>
          )}

          {liveTrackingBookingId && (
            <button
              type="button"
              onClick={stopLiveGps}
              className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-amber-600 px-5 text-xs font-bold text-white hover:bg-amber-700"
            >
              <MapPin className="h-4 w-4" />
              Stop Active GPS Stream
            </button>
          )}
        </div>
      )}

      {/* TAB 3: COMPLETED DELIVERIES */}
      {tab === 'completed' && (
        <div className="space-y-3">
          {completedTasks.length === 0 ? (
            <div className="rounded-3xl border border-[#E2EAE5] bg-white p-8 text-center text-xs text-[#52685D]">
              Completed deliveries will appear here once marked Delivered.
            </div>
          ) : (
            completedTasks.map((b) => (
              <div
                key={b.bookingId}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E2EAE5] bg-white p-4"
              >
                <div>
                  <p className="font-mono text-xs font-bold text-[#064E3B]">{b.awbNumber}</p>
                  <p className="mt-0.5 text-sm font-bold text-[#0F1F18]">
                    {b.pickupAddress.city} → {b.deliveryAddress.city}
                  </p>
                  <p className="text-xs text-[#52685D] tabular-nums">
                    {formatWeightKg(b.parcelSummary.actualWeightKg)} KG · {formatInr(b.pricing.totalAmount)} ({b.paymentStatus.replace('_', ' ')})
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-bold text-[#15803D]">
                  <PackageCheck className="h-4 w-4" />
                  Delivered
                </span>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
