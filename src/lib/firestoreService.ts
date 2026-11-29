import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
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
import type {
  BookingAddressSnapshot,
  BookingRecord,
  CustomerProfile,
  DeliveryAssignmentRecord,
  NotificationRecord,
  ParcelSummary,
  PaymentMethod,
  PaymentRecord,
  PaymentStatus,
  PickupScheduleInfo,
  PricingBreakdown,
  SavedAddress,
  ShipmentTrackingEvent,
  SupportTicketRecord,
} from '../types/logistics';

function trimLimit(val: string | undefined | null, maxLen: number): string {
  return (val || '').trim().slice(0, maxLen);
}

function makeDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

// =============================================================================
// CUSTOMER PROFILE
// =============================================================================

export async function getCustomerProfile(uid: string): Promise<CustomerProfile | null> {
  const path = `customers/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'customers', uid));
    if (!snap.exists()) return null;
    return snap.data() as CustomerProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function upsertCustomerProfile(
  uid: string,
  input: {
    fullName: string;
    mobile: string;
    email?: string;
    photoUrl?: string;
    notificationsEnabled?: boolean;
  }
): Promise<void> {
  const path = `customers/${uid}`;
  try {
    const ref = doc(db, 'customers', uid);
    const cleanPhone = input.mobile.replace(/[^+\d]/g, '').slice(0, 20);
    const fullName = trimLimit(input.fullName, 100);
    const email = trimLimit(input.email, 160);
    const photoUrl = trimLimit(input.photoUrl, 500);

    await runTransaction(db, async (tx) => {
      const existingSnap = await tx.get(ref);
      if (!existingSnap.exists()) {
        tx.set(ref, {
          uid,
          fullName: fullName.length >= 2 ? fullName : 'GramReach Customer',
          mobile: cleanPhone,
          email: email || '',
          photoUrl: photoUrl || '',
          role: 'customer',
          notificationsEnabled: input.notificationsEnabled ?? true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        const prev = existingSnap.data();
        const isIncomingPlaceholderName =
          fullName.length < 2 || fullName === 'GramReach Customer';
        const nextFullName =
          isIncomingPlaceholderName && typeof prev.fullName === 'string' && prev.fullName.length >= 2
            ? prev.fullName
            : fullName.length >= 2
              ? fullName
              : 'GramReach Customer';
        const nextMobile =
          cleanPhone.length >= 10
            ? cleanPhone
            : typeof prev.mobile === 'string'
              ? prev.mobile
              : '';
        const nextEmail = email || (typeof prev.email === 'string' ? prev.email : '');
        const nextPhoto = photoUrl || (typeof prev.photoUrl === 'string' ? prev.photoUrl : '');

        tx.update(ref, {
          fullName: nextFullName,
          mobile: nextMobile,
          email: nextEmail,
          photoUrl: nextPhoto,
          notificationsEnabled: input.notificationsEnabled ?? prev.notificationsEnabled ?? true,
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// =============================================================================
// SAVED ADDRESSES
// =============================================================================

export function subscribeCustomerAddresses(
  customerId: string,
  onData: (items: SavedAddress[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'addresses';
  const q = query(collection(db, 'addresses'), where('customerId', '==', customerId));
  return onSnapshot(
    q,
    (snap) => {
      const items: SavedAddress[] = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<SavedAddress, 'id'>) }))
        .sort((a, b) => (b.isDefault ? 1 : 0) - (a.isDefault ? 1 : 0));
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

export async function saveCustomerAddress(
  customerId: string,
  address: Omit<SavedAddress, 'id' | 'customerId' | 'createdAt' | 'updatedAt'>,
  existingId?: string
): Promise<string> {
  const id = existingId || makeDocId('addr');
  const path = `addresses/${id}`;
  try {
    const cleanPayload: Record<string, unknown> = {
      customerId,
      addressType: address.addressType,
      label: trimLimit(address.label || 'Home', 40),
      contactName: trimLimit(address.contactName, 100),
      mobile: address.mobile.replace(/[^+\d]/g, '').slice(0, 20),
      houseFlat: trimLimit(address.houseFlat, 120),
      streetArea: trimLimit(address.streetArea, 200),
      landmark: trimLimit(address.landmark, 150),
      city: trimLimit(address.city, 80),
      state: trimLimit(address.state, 80),
      pincode: address.pincode.trim().slice(0, 6),
      instructions: trimLimit(address.instructions, 300),
      lat: typeof address.lat === 'number' && Number.isFinite(address.lat) ? address.lat : null,
      lng: typeof address.lng === 'number' && Number.isFinite(address.lng) ? address.lng : null,
      isDefault: Boolean(address.isDefault),
      updatedAt: serverTimestamp(),
    };

    if (existingId) {
      await updateDoc(doc(db, 'addresses', id), cleanPayload);
    } else {
      await setDoc(doc(db, 'addresses', id), {
        ...cleanPayload,
        createdAt: serverTimestamp(),
      });
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, existingId ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteCustomerAddress(addressId: string): Promise<void> {
  const path = `addresses/${addressId}`;
  try {
    await deleteDoc(doc(db, 'addresses', addressId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// =============================================================================
// BOOKINGS (ATOMIC MULTI-COLLECTION WRITE)
// =============================================================================

export interface CreateBookingAtomicInput {
  bookingId: string;
  awbNumber: string;
  idempotencyKey: string;
  customerId: string;
  serviceCode: string;
  serviceName: string;
  pickupAddress: BookingAddressSnapshot;
  deliveryAddress: BookingAddressSnapshot;
  parcelSummary: ParcelSummary;
  pricing: PricingBreakdown;
  pickupSchedule: PickupScheduleInfo;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  verifiedServerSide: boolean;
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  estimatedDeliveryDate: string;
  sourceApp?: 'customer_app' | 'merchant_app';
}

export async function createBookingAtomic(input: CreateBookingAtomicInput): Promise<void> {
  const path = `bookings/${input.bookingId}`;
  try {
    const batch = writeBatch(db);
    const parcelId = makeDocId('prc');
    const trackingId = makeDocId('trk');
    const pickupReqId = makeDocId('pkr');
    const paymentId = makeDocId('pay');
    const notifBookingId = makeDocId('ntf');

    // 1. Core Booking Document
    const bookingRef = doc(db, 'bookings', input.bookingId);
    batch.set(bookingRef, {
      bookingId: input.bookingId,
      awbNumber: input.awbNumber,
      idempotencyKey: input.idempotencyKey,
      customerId: input.customerId,
      serviceCode: trimLimit(input.serviceCode, 40),
      serviceName: trimLimit(input.serviceName, 80),
      pickupAddress: input.pickupAddress,
      deliveryAddress: input.deliveryAddress,
      parcelSummary: input.parcelSummary,
      pricing: input.pricing,
      pickupSchedule: input.pickupSchedule,
      paymentMethod: input.paymentMethod,
      paymentStatus: input.paymentStatus,
      paymentId,
      status: 'booking_confirmed',
      estimatedDeliveryDate: trimLimit(input.estimatedDeliveryDate, 40),
      sourceApp: input.sourceApp || 'customer_app',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // 2. Parcel Specification Document
    const parcelRef = doc(db, 'parcels', parcelId);
    batch.set(parcelRef, {
      customerId: input.customerId,
      bookingId: input.bookingId,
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
      photoUrl: trimLimit(input.parcelSummary.photoUrl, 500),
      createdAt: serverTimestamp(),
    });

    // 3. Initial Shipment Tracking Event (No fake GPS)
    const trackingRef = doc(db, 'shipment_tracking', trackingId);
    batch.set(trackingRef, {
      bookingId: input.bookingId,
      awbNumber: input.awbNumber,
      customerId: input.customerId,
      status: 'booking_confirmed',
      title: 'Booking Confirmed',
      description: `Shipment booked via ${input.serviceName}. Pickup scheduled for ${input.pickupSchedule.scheduledDate} (${input.pickupSchedule.timeSlot}).`,
      locationLabel: `${input.pickupAddress.city}, ${input.pickupAddress.state} - ${input.pickupAddress.pincode}`,
      updatedByRole: 'customer',
      timestamp: serverTimestamp(),
    });

    // 4. Pickup Request Document (for future Delivery Boy App & Admin dispatch)
    const pickupRef = doc(db, 'pickup_requests', pickupReqId);
    batch.set(pickupRef, {
      bookingId: input.bookingId,
      awbNumber: input.awbNumber,
      customerId: input.customerId,
      pickupPincode: input.pickupAddress.pincode,
      pickupCity: trimLimit(input.pickupAddress.city, 80),
      scheduledDate: trimLimit(input.pickupSchedule.scheduledDate, 30),
      timeSlot: trimLimit(input.pickupSchedule.timeSlot, 50),
      doorstepPickup: Boolean(input.pickupSchedule.doorstepPickup),
      status: 'requested',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // 5. Payment Record Document
    const paymentRef = doc(db, 'payments', paymentId);
    batch.set(paymentRef, {
      bookingId: input.bookingId,
      awbNumber: input.awbNumber,
      customerId: input.customerId,
      amount: input.pricing.totalAmount,
      currency: 'INR',
      method: input.paymentMethod,
      gateway: input.paymentMethod === 'online' ? 'razorpay' : 'cod',
      razorpayOrderId: input.razorpayOrderId || '',
      razorpayPaymentId: input.razorpayPaymentId || '',
      verifiedServerSide: input.verifiedServerSide,
      status: input.paymentStatus,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // 6. Customer Booking Confirmation Notification
    const notifRef = doc(db, 'notifications', notifBookingId);
    batch.set(notifRef, {
      customerId: input.customerId,
      bookingId: input.bookingId,
      awbNumber: input.awbNumber,
      eventType: 'booking_confirmed',
      title: 'Parcel Booking Confirmed',
      message: `AWB ${input.awbNumber} from ${input.pickupAddress.city} to ${input.deliveryAddress.city} is confirmed. Total ₹${input.pricing.totalAmount}.`,
      isRead: false,
      createdAt: serverTimestamp(),
    });

    if (input.paymentMethod === 'online' && input.paymentStatus === 'paid') {
      const notifPayRef = doc(db, 'notifications', makeDocId('ntf_pay'));
      batch.set(notifPayRef, {
        customerId: input.customerId,
        bookingId: input.bookingId,
        awbNumber: input.awbNumber,
        eventType: 'payment_successful',
        title: 'Online Payment Successful',
        message: `₹${input.pricing.totalAmount} received via Razorpay for AWB ${input.awbNumber}.`,
        isRead: false,
        createdAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function cancelCustomerBooking(
  booking: BookingRecord,
  reason: string
): Promise<void> {
  const path = `bookings/${booking.bookingId}`;
  try {
    const batch = writeBatch(db);

    batch.update(doc(db, 'bookings', booking.bookingId), {
      status: 'cancelled',
      cancellationReason: trimLimit(reason || 'Cancelled by customer', 250),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'shipment_tracking', makeDocId('trk_can')), {
      bookingId: booking.bookingId,
      awbNumber: booking.awbNumber,
      customerId: booking.customerId,
      status: 'cancelled',
      title: 'Booking Cancelled',
      description: trimLimit(reason || 'Booking cancelled by customer before pickup.', 300),
      locationLabel: `${booking.pickupAddress.city}, ${booking.pickupAddress.pincode}`,
      updatedByRole: 'customer',
      timestamp: serverTimestamp(),
    });

    batch.set(doc(db, 'notifications', makeDocId('ntf_can')), {
      customerId: booking.customerId,
      bookingId: booking.bookingId,
      awbNumber: booking.awbNumber,
      eventType: 'booking_cancelled',
      title: 'Booking Cancelled',
      message: `Shipment ${booking.awbNumber} has been cancelled prior to pickup.`,
      isRead: false,
      createdAt: serverTimestamp(),
    });

    // Also cancel associated pickup request if present
    const prQuery = query(
      collection(db, 'pickup_requests'),
      where('customerId', '==', booking.customerId),
      where('bookingId', '==', booking.bookingId)
    );
    const prSnap = await getDocs(prQuery);
    prSnap.docs.forEach((prDoc) => {
      const data = prDoc.data();
      if (data.status === 'requested' || data.status === 'assigned') {
        batch.update(prDoc.ref, {
          status: 'cancelled',
          updatedAt: serverTimestamp(),
        });
      }
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeCustomerBookings(
  customerId: string,
  onData: (items: BookingRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'bookings';
  const q = query(collection(db, 'bookings'), where('customerId', '==', customerId));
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

// =============================================================================
// SHIPMENT TRACKING & LIVE DELIVERY ASSIGNMENTS
// =============================================================================

export function subscribeTrackingEvents(
  customerId: string,
  bookingId: string,
  onData: (items: ShipmentTrackingEvent[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'shipment_tracking';
  const q = query(
    collection(db, 'shipment_tracking'),
    where('customerId', '==', customerId),
    where('bookingId', '==', bookingId)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items: ShipmentTrackingEvent[] = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<ShipmentTrackingEvent, 'id'>) }))
        .sort((a, b) => (b.timestamp?.toMillis?.() || 0) - (a.timestamp?.toMillis?.() || 0));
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

export function subscribeDeliveryAssignment(
  customerId: string,
  bookingId: string,
  onData: (assignment: DeliveryAssignmentRecord | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'delivery_assignments';
  const q = query(
    collection(db, 'delivery_assignments'),
    where('customerId', '==', customerId),
    where('bookingId', '==', bookingId)
  );
  return onSnapshot(
    q,
    (snap) => {
      if (snap.empty) {
        onData(null);
        return;
      }
      const docSnap = snap.docs[0];
      onData({ id: docSnap.id, ...(docSnap.data() as Omit<DeliveryAssignmentRecord, 'id'>) });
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

// =============================================================================
// PAYMENTS, NOTIFICATIONS & SUPPORT TICKETS
// =============================================================================

export function subscribeCustomerPayments(
  customerId: string,
  onData: (items: PaymentRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'payments';
  const q = query(collection(db, 'payments'), where('customerId', '==', customerId));
  return onSnapshot(
    q,
    (snap) => {
      const items: PaymentRecord[] = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<PaymentRecord, 'id'>) }))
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

export function subscribeCustomerNotifications(
  customerId: string,
  onData: (items: NotificationRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'notifications';
  const q = query(collection(db, 'notifications'), where('customerId', '==', customerId));
  return onSnapshot(
    q,
    (snap) => {
      const items: NotificationRecord[] = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<NotificationRecord, 'id'>) }))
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

export async function markNotificationRead(notificationId: string): Promise<void> {
  const path = `notifications/${notificationId}`;
  try {
    await updateDoc(doc(db, 'notifications', notificationId), { isRead: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function markAllNotificationsRead(notifications: NotificationRecord[]): Promise<void> {
  const unread = notifications.filter((n) => !n.isRead);
  if (unread.length === 0) return;
  try {
    const batch = writeBatch(db);
    unread.forEach((n) => {
      batch.update(doc(db, 'notifications', n.id), { isRead: true });
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'notifications');
  }
}

export function subscribeSupportTickets(
  customerId: string,
  onData: (items: SupportTicketRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'support_tickets';
  const q = query(collection(db, 'support_tickets'), where('customerId', '==', customerId));
  return onSnapshot(
    q,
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

export async function createSupportTicket(
  customerId: string,
  ticket: {
    category: SupportTicketRecord['category'];
    subject: string;
    description: string;
    bookingId?: string;
    awbNumber?: string;
    contactPhone?: string;
  }
): Promise<string> {
  const id = makeDocId('tkt');
  const path = `support_tickets/${id}`;
  try {
    await setDoc(doc(db, 'support_tickets', id), {
      customerId,
      category: ticket.category,
      subject: trimLimit(ticket.subject, 140),
      description: trimLimit(ticket.description, 1500),
      bookingId: trimLimit(ticket.bookingId, 64),
      awbNumber: trimLimit(ticket.awbNumber, 32),
      contactPhone: trimLimit(ticket.contactPhone, 20),
      status: 'open',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

// =============================================================================
// ADMIN-CONFIGURABLE SHIPPING RATE (READ-ONLY FROM CUSTOMER APP)
// =============================================================================

export async function getActiveRatePerKg(): Promise<number | null> {
  try {
    const cfgSnap = await getDoc(doc(db, 'app_config', 'public'));
    if (cfgSnap.exists()) {
      const val = Number(cfgSnap.data()?.flatRatePerKg);
      if (Number.isFinite(val) && val > 0) return val;
    }
  } catch {
    // Non-blocking fallback when admin config doc is not yet seeded
  }

  try {
    const rateSnap = await getDoc(doc(db, 'shipping_rates', 'courier_standard'));
    if (rateSnap.exists()) {
      const data = rateSnap.data();
      const val = Number(data?.perKgRate);
      if (data?.isActive !== false && Number.isFinite(val) && val > 0) return val;
    }
  } catch {
    // Non-blocking fallback to server default rate (₹20/KG)
  }

  return null;
}

