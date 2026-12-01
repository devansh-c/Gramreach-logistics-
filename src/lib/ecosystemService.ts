import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  runTransaction,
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
  type BookingAddressSnapshot,
  type BookingRecord,
  type BranchRecord,
  type CustomerProfile,
  type DeliveryAssignmentRecord,
  type EmployeeRecord,
  type MerchantProfile,
  type MerchantScanRecord,
  type MerchantScanStatus,
  type NotificationRecord,
  type ParcelSummary,
  type PaymentMethod,
  type PaymentStatus,
  type PricingBreakdown,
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

export async function adminDeleteSupportTicket(ticketId: string): Promise<void> {
  const path = `support_tickets/${ticketId}`;
  try {
    await deleteDoc(doc(db, 'support_tickets', ticketId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function adminDeleteEmployee(uid: string): Promise<void> {
  const path = `employees/${uid}`;
  try {
    await deleteDoc(doc(db, 'employees', uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function adminDeleteBranch(branchCode: string): Promise<void> {
  const path = `branches/${branchCode}`;
  try {
    await deleteDoc(doc(db, 'branches', branchCode));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// =============================================================================
// MERCHANT KYC REGISTRATION & HUB QR SCAN OPERATIONS
// =============================================================================

export async function getMerchantProfile(uid: string): Promise<MerchantProfile | null> {
  const path = `merchants/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'merchants', uid));
    if (!snap.exists()) return null;
    return { id: snap.id, ...(snap.data() as Omit<MerchantProfile, 'id'>) };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export function subscribeMerchantProfile(
  uid: string,
  onData: (profile: MerchantProfile | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = `merchants/${uid}`;
  return onSnapshot(
    doc(db, 'merchants', uid),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData({ id: snap.id, ...(snap.data() as Omit<MerchantProfile, 'id'>) });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (e) {
        onError?.(e as Error);
      }
    }
  );
}

export async function upsertMerchantProfile(
  uid: string,
  input: {
    fullName: string;
    pincode: string;
    town: string;
    city: string;
    aadhaarNumber: string;
    email: string;
    mobile?: string;
  }
): Promise<void> {
  const path = `merchants/${uid}`;
  try {
    const ref = doc(db, 'merchants', uid);
    const cleanPincode = input.pincode.replace(/\D/g, '').slice(0, 6);
    const cleanAadhaar = input.aadhaarNumber.replace(/\D/g, '').slice(0, 12);
    const cleanMobile = (input.mobile || '').replace(/[^+\d]/g, '').slice(0, 20);
    const fullName = trimLimit(input.fullName, 100);
    const town = trimLimit(input.town, 100);
    const city = trimLimit(input.city, 80);
    const email = trimLimit(input.email.toLowerCase(), 160);

    await runTransaction(db, async (tx) => {
      const existingSnap = await tx.get(ref);
      if (!existingSnap.exists()) {
        tx.set(ref, {
          uid,
          fullName,
          pincode: cleanPincode,
          town,
          city,
          aadhaarNumber: cleanAadhaar,
          email,
          mobile: cleanMobile,
          isActive: true,
          isApproved: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.update(ref, {
          fullName,
          pincode: cleanPincode,
          town,
          city,
          aadhaarNumber: cleanAadhaar,
          email,
          mobile: cleanMobile,
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeAllMerchantsAdmin(
  onData: (items: MerchantProfile[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'merchants';
  return onSnapshot(
    collection(db, 'merchants'),
    (snap) => {
      const items: MerchantProfile[] = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<MerchantProfile, 'id'>) }))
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

export async function adminUpdateMerchant(
  uid: string,
  updates: {
    fullName: string;
    pincode: string;
    town: string;
    city: string;
    aadhaarNumber: string;
    email: string;
    mobile?: string;
    isActive: boolean;
    isApproved: boolean;
  }
): Promise<void> {
  const path = `merchants/${uid}`;
  try {
    await updateDoc(doc(db, 'merchants', uid), {
      fullName: trimLimit(updates.fullName, 100),
      pincode: updates.pincode.replace(/\D/g, '').slice(0, 6),
      town: trimLimit(updates.town, 100),
      city: trimLimit(updates.city, 80),
      aadhaarNumber: updates.aadhaarNumber.replace(/\D/g, '').slice(0, 12),
      email: trimLimit(updates.email.toLowerCase(), 160),
      mobile: (updates.mobile || '').replace(/[^+\d]/g, '').slice(0, 20),
      isActive: Boolean(updates.isActive),
      isApproved: Boolean(updates.isApproved),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminDeleteMerchant(uid: string): Promise<void> {
  const path = `merchants/${uid}`;
  try {
    await deleteDoc(doc(db, 'merchants', uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchBookingByMerchantQr(bookingId: string): Promise<BookingRecord | null> {
  const cleanId = trimLimit(bookingId, 64).replace(/[^a-zA-Z0-9_-]/g, '');
  if (!cleanId) return null;
  const path = `bookings/${cleanId}`;
  try {
    const snap = await getDoc(doc(db, 'bookings', cleanId));
    if (!snap.exists()) return null;
    return { id: snap.id, ...(snap.data() as Omit<BookingRecord, 'id'>) };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export function subscribeMerchantScans(
  merchantUid: string,
  onData: (items: MerchantScanRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'merchant_scans';
  const q = query(collection(db, 'merchant_scans'), where('merchantId', '==', merchantUid));
  return onSnapshot(
    q,
    (snap) => {
      const items: MerchantScanRecord[] = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<MerchantScanRecord, 'id'>) }))
        .sort((a, b) => (b.scannedAt?.toMillis?.() || 0) - (a.scannedAt?.toMillis?.() || 0));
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

export async function merchantScanParcelQr(input: {
  merchant: MerchantProfile;
  booking: BookingRecord;
  scanStatus: MerchantScanStatus;
  locationLabel?: string;
  note?: string;
}): Promise<string> {
  const scanId = makeDocId('msc');
  const path = `merchant_scans/${scanId}`;
  const hubLocation = trimLimit(
    input.locationLabel ||
      `${input.merchant.town}, ${input.merchant.city} (${input.merchant.pincode})`,
    180
  );

  try {
    const batch = writeBatch(db);
    const receiverAddrText = `${input.booking.deliveryAddress.houseFlat}, ${input.booking.deliveryAddress.streetArea}, ${input.booking.deliveryAddress.city} - ${input.booking.deliveryAddress.pincode}`;

    // 1. Add item to Merchant's Scan / Delivery History
    batch.set(doc(db, 'merchant_scans', scanId), {
      scanId,
      merchantId: input.merchant.uid,
      merchantName: trimLimit(input.merchant.fullName, 100),
      merchantTown: trimLimit(input.merchant.town, 100),
      merchantCity: trimLimit(input.merchant.city, 80),
      merchantPincode: input.merchant.pincode,
      bookingId: input.booking.bookingId,
      awbNumber: input.booking.awbNumber,
      customerId: input.booking.customerId,
      senderName: trimLimit(input.booking.pickupAddress.contactName, 100),
      senderCity: trimLimit(input.booking.pickupAddress.city, 80),
      receiverName: trimLimit(input.booking.deliveryAddress.contactName, 100),
      receiverMobile: trimLimit(input.booking.deliveryAddress.mobile, 20),
      receiverAddress: trimLimit(receiverAddrText, 300),
      receiverCity: trimLimit(input.booking.deliveryAddress.city, 80),
      receiverPincode: input.booking.deliveryAddress.pincode,
      parcelType: trimLimit(input.booking.parcelSummary.parcelType, 80),
      parcelWeightKg: Number(input.booking.parcelSummary.actualWeightKg) || 1,
      paymentMethod: input.booking.paymentMethod,
      totalAmount: Number(input.booking.pricing.totalAmount) || 0,
      scanStatus: input.scanStatus,
      locationLabel: hubLocation,
      note: trimLimit(input.note || 'QR scanned at Merchant Hub for delivery dispatch', 300),
      scannedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // 2. Update Booking live hub location & shipment status
    batch.update(doc(db, 'bookings', input.booking.bookingId), {
      status: input.scanStatus,
      lastHubLocation: hubLocation,
      lastScannedMerchantId: input.merchant.uid,
      lastScannedMerchantName: trimLimit(input.merchant.fullName, 100),
      updatedAt: serverTimestamp(),
    });

    // 3. Append Customer Tracking Timeline milestone with exact hub location
    const stageMeta = SHIPMENT_STAGES.find((s) => s.key === input.scanStatus);
    const trackingId = makeDocId('trk');
    const stageLabel = stageMeta?.label || 'Hub Scan Update';
    batch.set(doc(db, 'shipment_tracking', trackingId), {
      bookingId: input.booking.bookingId,
      awbNumber: input.booking.awbNumber,
      customerId: input.booking.customerId,
      status: input.scanStatus,
      title: trimLimit(`Scanned at ${input.merchant.town} Hub`, 100),
      description: trimLimit(
        input.note ||
          `Parcel scanned by ${input.merchant.fullName} at ${hubLocation} (${stageLabel}).`,
        300
      ),
      locationLabel: hubLocation,
      updatedByRole: 'merchant',
      timestamp: serverTimestamp(),
    });

    // 4. Send real-time Notification Message to Customer showing hub location
    const notifId = makeDocId('ntf');
    const notifEvent = mapStatusToNotificationEvent(input.scanStatus);
    const allowedNotifEvent =
      notifEvent === 'reached_hub' ||
      notifEvent === 'in_transit' ||
      notifEvent === 'out_for_delivery' ||
      notifEvent === 'delivered'
        ? notifEvent
        : 'reached_hub';

    batch.set(doc(db, 'notifications', notifId), {
      customerId: input.booking.customerId,
      bookingId: input.booking.bookingId,
      awbNumber: input.booking.awbNumber,
      eventType: allowedNotifEvent,
      title: trimLimit(
        `Parcel at ${input.merchant.town}, ${input.merchant.city} Hub · ${input.booking.awbNumber}`,
        120
      ),
      message: trimLimit(
        `Your parcel (AWB ${input.booking.awbNumber}) was scanned at ${input.merchant.fullName} Hub, ${hubLocation}. Status: ${stageLabel}.`,
        400
      ),
      isRead: false,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    return scanId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function merchantUpdateScanHistoryStatus(input: {
  scan: MerchantScanRecord;
  nextStatus: MerchantScanStatus;
  note?: string;
}): Promise<void> {
  const path = `merchant_scans/${input.scan.scanId}`;
  try {
    const batch = writeBatch(db);
    const hubLocation = input.scan.locationLabel;
    const stageLabel =
      SHIPMENT_STAGES.find((s) => s.key === input.nextStatus)?.label || input.nextStatus;

    batch.update(doc(db, 'merchant_scans', input.scan.scanId), {
      scanStatus: input.nextStatus,
      note: trimLimit(input.note || `Updated to ${stageLabel} at ${hubLocation}`, 300),
      updatedAt: serverTimestamp(),
    });

    batch.update(doc(db, 'bookings', input.scan.bookingId), {
      status: input.nextStatus,
      lastHubLocation: hubLocation,
      lastScannedMerchantId: input.scan.merchantId,
      lastScannedMerchantName: trimLimit(input.scan.merchantName, 100),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'shipment_tracking', makeDocId('trk')), {
      bookingId: input.scan.bookingId,
      awbNumber: input.scan.awbNumber,
      customerId: input.scan.customerId,
      status: input.nextStatus,
      title: trimLimit(`${stageLabel} · ${input.scan.merchantTown} Hub`, 100),
      description: trimLimit(
        input.note || `Updated by ${input.scan.merchantName} at ${hubLocation}.`,
        300
      ),
      locationLabel: hubLocation,
      updatedByRole: 'merchant',
      timestamp: serverTimestamp(),
    });

    const notifEvent = mapStatusToNotificationEvent(input.nextStatus);
    const allowedNotifEvent =
      notifEvent === 'reached_hub' ||
      notifEvent === 'in_transit' ||
      notifEvent === 'out_for_delivery' ||
      notifEvent === 'delivered'
        ? notifEvent
        : 'reached_hub';

    batch.set(doc(db, 'notifications', makeDocId('ntf')), {
      customerId: input.scan.customerId,
      bookingId: input.scan.bookingId,
      awbNumber: input.scan.awbNumber,
      eventType: allowedNotifEvent,
      title: trimLimit(`${stageLabel} · ${input.scan.awbNumber}`, 120),
      message: trimLimit(
        `Your parcel AWB ${input.scan.awbNumber} is now ${stageLabel} at ${hubLocation} (${input.scan.merchantName}).`,
        400
      ),
      isRead: false,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// =============================================================================
// ADMIN SUPER-CONTROL: CUSTOMERS, CREATE NEW LOGISTICS, FULL EDIT & DELETE
// =============================================================================

export function subscribeAllCustomersAdmin(
  onData: (items: CustomerProfile[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'customers';
  return onSnapshot(
    collection(db, 'customers'),
    (snap) => {
      const items: CustomerProfile[] = snap.docs
        .map((d) => ({ ...(d.data() as CustomerProfile) }))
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

export async function adminUpdateCustomerProfile(
  uid: string,
  updates: {
    fullName: string;
    mobile: string;
    email?: string;
    notificationsEnabled: boolean;
  }
): Promise<void> {
  const path = `customers/${uid}`;
  try {
    await updateDoc(doc(db, 'customers', uid), {
      fullName: trimLimit(updates.fullName, 100),
      mobile: updates.mobile.replace(/[^+\d]/g, '').slice(0, 20),
      email: trimLimit(updates.email || '', 160),
      notificationsEnabled: Boolean(updates.notificationsEnabled),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminCreateLogisticsBooking(input: {
  customerId: string;
  pickupAddress: BookingAddressSnapshot;
  deliveryAddress: BookingAddressSnapshot;
  parcelSummary: ParcelSummary;
  pricing: PricingBreakdown;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  initialStatus: ShipmentStatus;
  estimatedDeliveryDate: string;
  serviceName?: string;
  assignedEmployee?: EmployeeRecord | null;
}): Promise<BookingRecord> {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const randHex = Math.random().toString(16).slice(2, 8).toUpperCase();
  const awbDigits = String(1000000000 + Math.floor(Math.random() * 8999999999));

  const bookingId = `GRL-${y}${m}${d}-${randHex}`;
  const awbNumber = `GRL${awbDigits}`;
  const idempotencyKey = `adm_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `bookings/${bookingId}`;

  const todayLabel = now.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  const pickupSchedule = {
    scheduledDate: todayLabel,
    timeSlot: 'Admin Dispatch',
    doorstepPickup: true,
    pickupInstructions: input.pickupAddress.instructions || 'Created via Admin Panel',
  };

  try {
    const batch = writeBatch(db);
    const parcelId = makeDocId('prc');
    const trackingId = makeDocId('trk');
    const pickupReqId = makeDocId('pkr');
    const paymentId = makeDocId('pay');
    const notifId = makeDocId('ntf');

    const bookingDoc: Record<string, unknown> = {
      bookingId,
      awbNumber,
      idempotencyKey,
      customerId: input.customerId,
      serviceCode: 'courier_standard',
      serviceName: trimLimit(input.serviceName || 'GramReach Express Logistics', 80),
      pickupAddress: input.pickupAddress,
      deliveryAddress: input.deliveryAddress,
      parcelSummary: input.parcelSummary,
      pricing: input.pricing,
      pickupSchedule,
      paymentMethod: input.paymentMethod,
      paymentStatus: input.paymentStatus,
      paymentId,
      status: input.initialStatus,
      estimatedDeliveryDate: trimLimit(input.estimatedDeliveryDate, 40),
      sourceApp: 'admin_panel',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    if (input.assignedEmployee) {
      bookingDoc.assignedEmployeeId = input.assignedEmployee.uid;
      bookingDoc.assignedEmployeeName = trimLimit(input.assignedEmployee.fullName, 100);
      bookingDoc.assignedEmployeePhone = trimLimit(input.assignedEmployee.phone, 20);
    }

    batch.set(doc(db, 'bookings', bookingId), bookingDoc);

    batch.set(doc(db, 'parcels', parcelId), {
      customerId: input.customerId,
      bookingId,
      parcelType: trimLimit(input.parcelSummary.parcelType, 60),
      description: trimLimit(input.parcelSummary.description, 300),
      actualWeightKg: input.parcelSummary.actualWeightKg,
      lengthCm: input.parcelSummary.lengthCm,
      widthCm: input.parcelSummary.widthCm,
      heightCm: input.parcelSummary.heightCm,
      volumetricWeightKg: input.parcelSummary.volumetricWeightKg,
      chargeableWeightKg: input.parcelSummary.chargeableWeightKg,
      packageCount: Math.max(1, Math.round(input.parcelSummary.packageCount)),
      isFragile: Boolean(input.parcelSummary.isFragile),
      declaredValue: input.parcelSummary.declaredValue ?? 0,
      photoUrl: '',
      createdAt: serverTimestamp(),
    });

    const stageLabel =
      SHIPMENT_STAGES.find((s) => s.key === input.initialStatus)?.label || 'Booking Confirmed';

    batch.set(doc(db, 'shipment_tracking', trackingId), {
      bookingId,
      awbNumber,
      customerId: input.customerId,
      status: input.initialStatus,
      title: stageLabel,
      description: `Logistics shipment created by Admin (${input.pickupAddress.city} → ${input.deliveryAddress.city}).`,
      locationLabel: `${input.pickupAddress.city}, ${input.pickupAddress.state} - ${input.pickupAddress.pincode}`,
      updatedByRole: 'admin',
      timestamp: serverTimestamp(),
    });

    batch.set(doc(db, 'pickup_requests', pickupReqId), {
      bookingId,
      awbNumber,
      customerId: input.customerId,
      pickupPincode: input.pickupAddress.pincode,
      pickupCity: trimLimit(input.pickupAddress.city, 80),
      scheduledDate: todayLabel,
      timeSlot: 'Admin Dispatch',
      doorstepPickup: true,
      status: 'requested',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'payments', paymentId), {
      bookingId,
      awbNumber,
      customerId: input.customerId,
      amount: Math.max(1, Number(input.pricing.totalAmount) || 1),
      currency: 'INR',
      method: input.paymentMethod,
      gateway: input.paymentMethod === 'online' ? 'razorpay' : 'cod',
      razorpayOrderId: '',
      razorpayPaymentId: '',
      verifiedServerSide: input.paymentMethod === 'online',
      status: input.paymentStatus,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'notifications', notifId), {
      customerId: input.customerId,
      bookingId,
      awbNumber,
      eventType: mapStatusToNotificationEvent(input.initialStatus),
      title: trimLimit(`New Logistics Created · ${awbNumber}`, 120),
      message: trimLimit(
        `Shipment ${awbNumber} (${input.pickupAddress.city} → ${input.deliveryAddress.city}, ₹${input.pricing.totalAmount}) created by GramReach Operations.`,
        400
      ),
      isRead: false,
      createdAt: serverTimestamp(),
    });

    if (input.assignedEmployee) {
      batch.set(doc(db, 'delivery_assignments', makeDocId('asg')), {
        bookingId,
        awbNumber,
        customerId: input.customerId,
        employeeId: input.assignedEmployee.uid,
        employeeName: trimLimit(input.assignedEmployee.fullName, 100),
        employeePhone: trimLimit(input.assignedEmployee.phone, 20),
        taskType: 'pickup',
        status: 'assigned',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();

    return {
      id: bookingId,
      bookingId,
      awbNumber,
      idempotencyKey,
      customerId: input.customerId,
      serviceCode: 'courier_standard',
      serviceName: trimLimit(input.serviceName || 'GramReach Express Logistics', 80),
      pickupAddress: input.pickupAddress,
      deliveryAddress: input.deliveryAddress,
      parcelSummary: input.parcelSummary,
      pricing: input.pricing,
      pickupSchedule,
      paymentMethod: input.paymentMethod,
      paymentStatus: input.paymentStatus,
      paymentId,
      status: input.initialStatus,
      assignedEmployeeId: input.assignedEmployee?.uid,
      assignedEmployeeName: input.assignedEmployee?.fullName,
      assignedEmployeePhone: input.assignedEmployee?.phone,
      estimatedDeliveryDate: trimLimit(input.estimatedDeliveryDate, 40),
      sourceApp: 'admin_panel',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function adminUpdateFullBooking(input: {
  booking: BookingRecord;
  pickupAddress: BookingAddressSnapshot;
  deliveryAddress: BookingAddressSnapshot;
  parcelSummary: ParcelSummary;
  pricing: PricingBreakdown;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  status: ShipmentStatus;
  estimatedDeliveryDate: string;
  serviceName: string;
  lastHubLocation?: string;
  cancellationReason?: string;
  assignedEmployee?: EmployeeRecord | null;
  note?: string;
}): Promise<void> {
  const path = `bookings/${input.booking.bookingId}`;
  try {
    const batch = writeBatch(db);
    const updateData: Record<string, unknown> = {
      serviceName: trimLimit(input.serviceName, 80),
      pickupAddress: input.pickupAddress,
      deliveryAddress: input.deliveryAddress,
      parcelSummary: input.parcelSummary,
      pricing: input.pricing,
      paymentMethod: input.paymentMethod,
      paymentStatus: input.paymentStatus,
      status: input.status,
      estimatedDeliveryDate: trimLimit(input.estimatedDeliveryDate, 40),
      lastHubLocation: trimLimit(input.lastHubLocation, 180),
      cancellationReason: trimLimit(input.cancellationReason, 250),
      updatedAt: serverTimestamp(),
    };

    if (input.assignedEmployee) {
      updateData.assignedEmployeeId = input.assignedEmployee.uid;
      updateData.assignedEmployeeName = trimLimit(input.assignedEmployee.fullName, 100);
      updateData.assignedEmployeePhone = trimLimit(input.assignedEmployee.phone, 20);
    } else if (input.assignedEmployee === null) {
      updateData.assignedEmployeeId = '';
      updateData.assignedEmployeeName = '';
      updateData.assignedEmployeePhone = '';
    }

    batch.update(doc(db, 'bookings', input.booking.bookingId), updateData);

    const statusChanged = input.status !== input.booking.status;
    if (statusChanged || input.note) {
      const stageLabel =
        SHIPMENT_STAGES.find((s) => s.key === input.status)?.label ||
        input.status.replace(/_/g, ' ');
      const loc =
        trimLimit(input.lastHubLocation, 180) ||
        `${input.deliveryAddress.city} (${input.deliveryAddress.pincode})`;

      batch.set(doc(db, 'shipment_tracking', makeDocId('trk')), {
        bookingId: input.booking.bookingId,
        awbNumber: input.booking.awbNumber,
        customerId: input.booking.customerId,
        status: input.status,
        title: trimLimit(`Admin Update: ${stageLabel}`, 100),
        description: trimLimit(
          input.note || `Shipment details updated by Admin (${stageLabel}).`,
          300
        ),
        locationLabel: loc,
        updatedByRole: 'admin',
        timestamp: serverTimestamp(),
      });

      batch.set(doc(db, 'notifications', makeDocId('ntf')), {
        customerId: input.booking.customerId,
        bookingId: input.booking.bookingId,
        awbNumber: input.booking.awbNumber,
        eventType: mapStatusToNotificationEvent(input.status),
        title: trimLimit(`${stageLabel} · ${input.booking.awbNumber}`, 120),
        message: trimLimit(
          input.note ||
            `Shipment ${input.booking.awbNumber} updated by Admin. Current status: ${stageLabel} (${loc}).`,
          400
        ),
        isRead: false,
        createdAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminDeleteBooking(bookingId: string): Promise<void> {
  const path = `bookings/${bookingId}`;
  try {
    await deleteDoc(doc(db, 'bookings', bookingId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

