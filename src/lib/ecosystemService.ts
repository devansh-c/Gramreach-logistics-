import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  SHIPMENT_STAGES,
  type BookingRecord,
  type BranchRecord,
  type DeliveryAssignmentRecord,
  type EmployeeRecord,
  type NotificationRecord,
  type ShipmentStatus,
  type SupportTicketRecord,
} from '../types/logistics';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'shopykarttt@gmail.com';

function trimLimit(val: string | undefined | null, maxLen: number): string {
  return (val || '').trim().slice(0, maxLen);
}

function makeDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

function mapStatusToNotificationEvent(
  status: ShipmentStatus
): NotificationRecord['eventType'] {
  switch (status) {
    case 'booking_confirmed':
      return 'booking_confirmed';
    case 'pickup_assigned':
      return 'pickup_assigned';
    case 'pickup_boy_on_the_way':
      return 'pickup_boy_on_the_way';
    case 'parcel_picked_up':
      return 'parcel_picked_up';
    case 'reached_origin_hub':
    case 'reached_destination_hub':
      return 'reached_hub';
    case 'in_transit':
      return 'in_transit';
    case 'out_for_delivery':
      return 'out_for_delivery';
    case 'delivered':
      return 'delivered';
    case 'cancelled':
      return 'booking_cancelled';
  }
}

// =============================================================================
// EMPLOYEE / DELIVERY BOY APP OPERATIONS
// =============================================================================

export async function getEmployeeRecord(uid: string): Promise<EmployeeRecord | null> {
  const path = `employees/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'employees', uid));
    if (!snap.exists()) return null;
    return { id: snap.id, ...(snap.data() as Omit<EmployeeRecord, 'id'>) };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export function subscribeEmployeeAssignedBookings(
  employeeUid: string,
  onData: (items: BookingRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'bookings';
  const q = query(collection(db, 'bookings'), where('assignedEmployeeId', '==', employeeUid));
  return onSnapshot(
    q,
    (snap) => {
      const items: BookingRecord[] = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<BookingRecord, 'id'>) }))
        .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e) {
        onError?.(e as Error);
      }
    }
  );
}

export function subscribeEmployeeAssignments(
  employeeUid: string,
  onData: (items: DeliveryAssignmentRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'delivery_assignments';
  const q = query(collection(db, 'delivery_assignments'), where('employeeId', '==', employeeUid));
  return onSnapshot(
    q,
    (snap) => {
      const items: DeliveryAssignmentRecord[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<DeliveryAssignmentRecord, 'id'>),
      }));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e) {
        onError?.(e as Error);
      }
    }
  );
}

export async function employeeAdvanceShipmentStage(input: {
  booking: BookingRecord;
  assignmentId?: string;
  nextStatus: ShipmentStatus;
  locationLabel: string;
  note?: string;
  collectCod?: boolean;
  gpsCoords?: { lat: number; lng: number } | null;
  updatedByRole?: 'delivery_boy' | 'admin';
}): Promise<void> {
  const path = `bookings/${input.booking.bookingId}`;
  try {
    const batch = writeBatch(db);
    const stageMeta = SHIPMENT_STAGES.find((s) => s.key === input.nextStatus);
    const title = stageMeta?.label || 'Shipment Updated';
    const description =
      trimLimit(input.note, 260) ||
      stageMeta?.description ||
      `Shipment updated to ${title}.`;

    const nextPaymentStatus =
      input.nextStatus === 'delivered' &&
      input.booking.paymentMethod === 'cod' &&
      input.collectCod !== false
        ? 'cod_collected'
        : input.booking.paymentStatus;

    // 1. Update booking status (+ COD collection on delivery)
    batch.update(doc(db, 'bookings', input.booking.bookingId), {
      status: input.nextStatus,
      paymentStatus: nextPaymentStatus,
      updatedAt: serverTimestamp(),
    });

    // 2. Append shipment tracking milestone (includes genuine GPS only when captured)
    const trackingId = makeDocId('trk');
    const trackingPayload: Record<string, unknown> = {
      bookingId: input.booking.bookingId,
      awbNumber: input.booking.awbNumber,
      customerId: input.booking.customerId,
      status: input.nextStatus,
      title: trimLimit(title, 100),
      description: trimLimit(description, 300),
      locationLabel: trimLimit(input.locationLabel, 150),
      updatedByRole: input.updatedByRole || 'delivery_boy',
      timestamp: serverTimestamp(),
    };
    if (
      input.gpsCoords &&
      Number.isFinite(input.gpsCoords.lat) &&
      Number.isFinite(input.gpsCoords.lng)
    ) {
      trackingPayload.liveGpsLat = input.gpsCoords.lat;
      trackingPayload.liveGpsLng = input.gpsCoords.lng;
    }
    batch.set(doc(db, 'shipment_tracking', trackingId), trackingPayload);

    // 3. Update active delivery assignment status & live GPS if assignment exists
    if (input.assignmentId) {
      const assignStatus =
        input.nextStatus === 'delivered'
          ? 'completed'
          : input.nextStatus === 'pickup_boy_on_the_way' ||
              input.nextStatus === 'out_for_delivery'
            ? 'en_route'
            : 'accepted';
      const assignUpdate: Record<string, unknown> = {
        status: assignStatus,
        updatedAt: serverTimestamp(),
      };
      if (
        input.gpsCoords &&
        Number.isFinite(input.gpsCoords.lat) &&
        Number.isFinite(input.gpsCoords.lng)
      ) {
        assignUpdate.currentLat = input.gpsCoords.lat;
        assignUpdate.currentLng = input.gpsCoords.lng;
        assignUpdate.gpsUpdatedAt = serverTimestamp();
      }
      batch.update(doc(db, 'delivery_assignments', input.assignmentId), assignUpdate);
    }

    // 4. Notify customer
    const notifId = makeDocId('ntf');
    batch.set(doc(db, 'notifications', notifId), {
      customerId: input.booking.customerId,
      bookingId: input.booking.bookingId,
      awbNumber: input.booking.awbNumber,
      eventType: mapStatusToNotificationEvent(input.nextStatus),
      title: trimLimit(`${title} · ${input.booking.awbNumber}`, 120),
      message: trimLimit(
        `${description} (${trimLimit(input.locationLabel, 80)})`,
        350
      ),
      isRead: false,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function employeeTransmitLiveGps(input: {
  assignmentId: string;
  booking: BookingRecord;
  lat: number;
  lng: number;
  employeeName: string;
}): Promise<void> {
  const path = `delivery_assignments/${input.assignmentId}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'delivery_assignments', input.assignmentId), {
      status: 'en_route',
      currentLat: input.lat,
      currentLng: input.lng,
      gpsUpdatedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const trackingId = makeDocId('gps');
    batch.set(doc(db, 'shipment_tracking', trackingId), {
      bookingId: input.booking.bookingId,
      awbNumber: input.booking.awbNumber,
      customerId: input.booking.customerId,
      status: input.booking.status,
      title: 'Live Executive GPS Ping',
      description: `Verified GPS coordinates transmitted by ${trimLimit(input.employeeName, 80)}.`,
      locationLabel: `${input.lat.toFixed(4)}, ${input.lng.toFixed(4)}`,
      updatedByRole: 'delivery_boy',
      liveGpsLat: input.lat,
      liveGpsLng: input.lng,
      timestamp: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// =============================================================================
// ADMIN PANEL OPERATIONS (ALL BOOKINGS, RATES, FLEET, BRANCHES, SUPPORT)
// =============================================================================

export function subscribeAllBookingsAdmin(
  onData: (items: BookingRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'bookings';
  return onSnapshot(
    collection(db, 'bookings'),
    (snap) => {
      const items: BookingRecord[] = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<BookingRecord, 'id'>) }))
        .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e) {
        onError?.(e as Error);
      }
    }
  );
}

export function subscribeAllSupportTicketsAdmin(
  onData: (items: SupportTicketRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'support_tickets';
  return onSnapshot(
    collection(db, 'support_tickets'),
    (snap) => {
      const items: SupportTicketRecord[] = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<SupportTicketRecord, 'id'>) }))
        .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e) {
        onError?.(e as Error);
      }
    }
  );
}

export function subscribeAllEmployeesAdmin(
  onData: (items: EmployeeRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'employees';
  return onSnapshot(
    collection(db, 'employees'),
    (snap) => {
      const items: EmployeeRecord[] = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<EmployeeRecord, 'id'>) }))
        .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e) {
        onError?.(e as Error);
      }
    }
  );
}

export function subscribeAllBranches(
  onData: (items: BranchRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'branches';
  return onSnapshot(
    collection(db, 'branches'),
    (snap) => {
      const items: BranchRecord[] = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<BranchRecord, 'id'>) }))
        .sort((a, b) => a.name.localeCompare(b.name));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e) {
        onError?.(e as Error);
      }
    }
  );
}

export async function adminSaveEmployee(input: {
  uid: string;
  fullName: string;
  phone: string;
  role: EmployeeRecord['role'];
  branchId: string;
  vehicleNumber?: string;
  isActive: boolean;
}): Promise<void> {
  const id = trimLimit(input.uid, 128).replace(/[^a-zA-Z0-9_-]/g, '');
  const path = `employees/${id}`;
  try {
    const ref = doc(db, 'employees', id);
    const existing = await getDoc(ref);
    const cleanPhone = input.phone.replace(/[^+\d]/g, '').slice(0, 20);

    if (existing.exists()) {
      await updateDoc(ref, {
        fullName: trimLimit(input.fullName, 100),
        phone: cleanPhone,
        role: input.role,
        branchId: trimLimit(input.branchId, 64),
        vehicleNumber: trimLimit(input.vehicleNumber, 32),
        isActive: Boolean(input.isActive),
      });
    } else {
      await setDoc(ref, {
        uid: id,
        fullName: trimLimit(input.fullName, 100),
        phone: cleanPhone,
        role: input.role,
        branchId: trimLimit(input.branchId, 64),
        vehicleNumber: trimLimit(input.vehicleNumber, 32),
        isActive: Boolean(input.isActive),
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function adminSaveBranch(input: {
  branchCode: string;
  name: string;
  city: string;
  state: string;
  pincode: string;
  phone?: string;
  isActive: boolean;
}): Promise<void> {
  const id = trimLimit(input.branchCode, 24).toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  const path = `branches/${id}`;
  try {
    const ref = doc(db, 'branches', id);
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        name: trimLimit(input.name, 120),
        city: trimLimit(input.city, 80),
        state: trimLimit(input.state, 80),
        pincode: input.pincode.trim().slice(0, 6),
        phone: trimLimit(input.phone, 20),
        isActive: Boolean(input.isActive),
      });
    } else {
      await setDoc(ref, {
        branchCode: id,
        name: trimLimit(input.name, 120),
        city: trimLimit(input.city, 80),
        state: trimLimit(input.state, 80),
        pincode: input.pincode.trim().slice(0, 6),
        phone: trimLimit(input.phone, 20),
        isActive: Boolean(input.isActive),
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function adminAssignExecutiveToBooking(input: {
  booking: BookingRecord;
  employee: EmployeeRecord;
  taskType?: 'pickup' | 'delivery';
}): Promise<void> {
  const path = `bookings/${input.booking.bookingId}`;
  try {
    const batch = writeBatch(db);
    const nextStatus: ShipmentStatus =
      input.booking.status === 'booking_confirmed'
        ? 'pickup_assigned'
        : input.booking.status;

    // 1. Update booking with assigned executive
    batch.update(doc(db, 'bookings', input.booking.bookingId), {
      assignedEmployeeId: input.employee.uid,
      assignedEmployeeName: trimLimit(input.employee.fullName, 100),
      assignedEmployeePhone: trimLimit(input.employee.phone, 20),
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });

    // 2. Create delivery assignment record
    const assignmentId = makeDocId('asg');
    batch.set(doc(db, 'delivery_assignments', assignmentId), {
      bookingId: input.booking.bookingId,
      awbNumber: input.booking.awbNumber,
      customerId: input.booking.customerId,
      employeeId: input.employee.uid,
      employeeName: trimLimit(input.employee.fullName, 100),
      employeePhone: trimLimit(input.employee.phone, 20),
      taskType: input.taskType || 'pickup',
      status: 'assigned',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // 3. Append tracking milestone
    const trackingId = makeDocId('trk');
    batch.set(doc(db, 'shipment_tracking', trackingId), {
      bookingId: input.booking.bookingId,
      awbNumber: input.booking.awbNumber,
      customerId: input.booking.customerId,
      status: nextStatus,
      title: 'Pickup Executive Assigned',
      description: `${trimLimit(input.employee.fullName, 80)} has been assigned to your shipment.`,
      locationLabel: `${input.booking.pickupAddress.city} (${input.booking.pickupAddress.pincode})`,
      updatedByRole: 'admin',
      timestamp: serverTimestamp(),
    });

    // 4. Notify customer
    const notifId = makeDocId('ntf');
    batch.set(doc(db, 'notifications', notifId), {
      customerId: input.booking.customerId,
      bookingId: input.booking.bookingId,
      awbNumber: input.booking.awbNumber,
      eventType: 'pickup_assigned',
      title: `Executive Assigned · ${input.booking.awbNumber}`,
      message: `${trimLimit(input.employee.fullName, 80)} has been assigned for your parcel pickup.`,
      isRead: false,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function adminSaveRateAndAppConfig(input: {
  flatRatePerKg: number;
  supportPhone: string;
  whatsappNumber: string;
  supportEmail: string;
  workingHours: string;
}): Promise<void> {
  const path = 'app_config/public';
  try {
    const rate = Math.round(input.flatRatePerKg * 100) / 100;
    const batch = writeBatch(db);

    batch.set(doc(db, 'app_config', 'public'), {
      supportPhone: trimLimit(input.supportPhone, 25),
      whatsappNumber: trimLimit(input.whatsappNumber, 25),
      supportEmail: trimLimit(input.supportEmail, 160),
      workingHours: trimLimit(input.workingHours, 120),
      flatRatePerKg: rate,
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'shipping_rates', 'courier_standard'), {
      serviceCode: 'courier_standard',
      serviceName: 'Courier Service',
      tagline: `Send parcels anywhere in India at ₹${rate}/KG`,
      description: `Reliable pan-India door-to-door courier billed strictly at ₹${rate} per KG.`,
      basePrice: 0,
      perKgRate: rate,
      perKmRate: 0,
      volumetricDivisor: 5000,
      gstPercent: 0,
      codAvailable: true,
      codFeeFlat: 0,
      freePickupAvailable: true,
      estimatedDaysMin: 3,
      estimatedDaysMax: 5,
      isActive: true,
      displayOrder: 1,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function adminUpdateSupportTicketStatus(
  ticketId: string,
  status: SupportTicketRecord['status']
): Promise<void> {
  const path = `support_tickets/${ticketId}`;
  try {
    await updateDoc(doc(db, 'support_tickets', ticketId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
