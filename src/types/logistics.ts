import type { Timestamp } from 'firebase/firestore';

export type AppPortal = 'customer' | 'delivery' | 'merchant' | 'admin';

export type AppTab = 'home' | 'book' | 'track' | 'bookings' | 'profile';

export type ShipmentStatus =
  | 'booking_confirmed'
  | 'pickup_assigned'
  | 'pickup_boy_on_the_way'
  | 'parcel_picked_up'
  | 'reached_origin_hub'
  | 'in_transit'
  | 'reached_destination_hub'
  | 'out_for_delivery'
  | 'delivered'
  | 'cancelled';

export type PaymentMethod = 'online' | 'cod';
export type PaymentStatus = 'pending' | 'paid' | 'cod_pending' | 'cod_collected' | 'refunded' | 'failed';

export interface CustomerProfile {
  uid: string;
  fullName: string;
  mobile: string;
  email?: string;
  photoUrl?: string;
  role: 'customer';
  fcmToken?: string;
  notificationsEnabled?: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface SavedAddress {
  id: string;
  customerId: string;
  addressType: 'pickup' | 'delivery' | 'both';
  label: string;
  contactName: string;
  mobile: string;
  houseFlat: string;
  streetArea: string;
  landmark?: string;
  city: string;
  state: string;
  pincode: string;
  instructions?: string;
  lat?: number | null;
  lng?: number | null;
  isDefault: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface BookingAddressSnapshot {
  contactName: string;
  mobile: string;
  houseFlat: string;
  streetArea: string;
  landmark?: string;
  city: string;
  state: string;
  pincode: string;
  instructions?: string;
  lat?: number | null;
  lng?: number | null;
}

export interface ParcelSummary {
  parcelType: string;
  description: string;
  actualWeightKg: number;
  lengthCm: number;
  widthCm: number;
  heightCm: number;
  volumetricWeightKg: number;
  chargeableWeightKg: number;
  packageCount: number;
  isFragile: boolean;
  declaredValue?: number;
  photoUrl?: string;
}

export interface PricingBreakdown {
  distanceKm: number;
  baseShippingPrice: number;
  weightCharge: number;
  distanceCharge: number;
  fragileCharge: number;
  doorstepPickupCharge: number;
  freeDoorstepPickup: boolean;
  subtotal: number;
  gstPercent: number;
  gstAmount: number;
  codCharge: number;
  totalAmount: number;
}

export interface PickupScheduleInfo {
  scheduledDate: string;
  timeSlot: string;
  doorstepPickup: boolean;
  pickupInstructions?: string;
}

export interface BookingRecord {
  id: string;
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
  paymentId?: string;
  status: ShipmentStatus;
  assignedEmployeeId?: string;
  assignedEmployeeName?: string;
  assignedEmployeePhone?: string;
  estimatedDeliveryDate: string;
  sourceApp: 'customer_app' | 'merchant_app' | 'admin_panel';
  cancellationReason?: string;
  lastHubLocation?: string;
  lastScannedMerchantId?: string;
  lastScannedMerchantName?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ShipmentTrackingEvent {
  id: string;
  bookingId: string;
  awbNumber: string;
  customerId: string;
  status: ShipmentStatus;
  title: string;
  description: string;
  locationLabel: string;
  updatedByRole: 'customer' | 'delivery_boy' | 'merchant' | 'admin' | 'system';
  liveGpsLat?: number | null;
  liveGpsLng?: number | null;
  timestamp?: Timestamp;
}

export interface DeliveryAssignmentRecord {
  id: string;
  bookingId: string;
  awbNumber: string;
  customerId: string;
  employeeId: string;
  employeeName: string;
  employeePhone?: string;
  taskType: 'pickup' | 'delivery';
  status: 'assigned' | 'accepted' | 'en_route' | 'completed' | 'rejected';
  currentLat?: number | null;
  currentLng?: number | null;
  gpsUpdatedAt?: Timestamp;
}

export interface EmployeeRecord {
  id: string;
  uid: string;
  fullName: string;
  phone: string;
  role: 'delivery_boy' | 'branch_manager' | 'admin';
  branchId: string;
  vehicleNumber?: string;
  isActive: boolean;
  createdAt?: Timestamp;
}

export interface MerchantProfile {
  id: string;
  uid: string;
  fullName: string;
  pincode: string;
  town: string;
  city: string;
  aadhaarNumber: string;
  email: string;
  mobile?: string;
  isActive: boolean;
  isApproved: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type MerchantScanStatus =
  | 'reached_origin_hub'
  | 'in_transit'
  | 'reached_destination_hub'
  | 'out_for_delivery'
  | 'delivered';

export interface MerchantScanRecord {
  id: string;
  scanId: string;
  merchantId: string;
  merchantName: string;
  merchantTown: string;
  merchantCity: string;
  merchantPincode: string;
  bookingId: string;
  awbNumber: string;
  customerId: string;
  senderName?: string;
  senderCity?: string;
  receiverName: string;
  receiverMobile?: string;
  receiverAddress?: string;
  receiverCity: string;
  receiverPincode: string;
  parcelType?: string;
  parcelWeightKg: number;
  paymentMethod: PaymentMethod;
  totalAmount: number;
  scanStatus: MerchantScanStatus;
  locationLabel: string;
  note?: string;
  scannedAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface BranchRecord {
  id: string;
  branchCode: string;
  name: string;
  city: string;
  state: string;
  pincode: string;
  phone?: string;
  lat?: number | null;
  lng?: number | null;
  isActive: boolean;
  createdAt?: Timestamp;
}

export interface PaymentRecord {
  id: string;
  bookingId: string;
  awbNumber: string;
  customerId: string;
  amount: number;
  currency: 'INR';
  method: PaymentMethod;
  gateway: 'razorpay' | 'cod';
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  verifiedServerSide: boolean;
  status: PaymentStatus;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface NotificationRecord {
  id: string;
  customerId: string;
  bookingId?: string;
  awbNumber?: string;
  eventType:
    | 'booking_confirmed'
    | 'pickup_assigned'
    | 'pickup_boy_on_the_way'
    | 'parcel_picked_up'
    | 'reached_hub'
    | 'in_transit'
    | 'out_for_delivery'
    | 'delivered'
    | 'payment_successful'
    | 'booking_cancelled';
  title: string;
  message: string;
  isRead: boolean;
  createdAt?: Timestamp;
}

export interface SupportTicketRecord {
  id: string;
  customerId: string;
  bookingId?: string;
  awbNumber?: string;
  category: 'shipment_complaint' | 'payment_complaint' | 'pickup_issue' | 'general_inquiry';
  subject: string;
  description: string;
  contactPhone?: string;
  status: 'open' | 'in_progress' | 'resolved' | 'closed';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ServiceQuote {
  serviceCode: string;
  serviceName: string;
  tagline: string;
  description: string;
  available: boolean;
  unavailableReason?: string;
  ratePerKg: number;
  distanceKm: number;
  actualWeightKg: number;
  volumetricWeightKg: number;
  chargeableWeightKg: number;
  baseShippingPrice: number;
  weightCharge: number;
  distanceCharge: number;
  fragileCharge: number;
  doorstepPickupCharge: number;
  freeDoorstepPickup: boolean;
  subtotal: number;
  gstPercent: number;
  gstAmount: number;
  codAllowed: boolean;
  codCharge: number;
  maxCodAmount: number;
  totalOnline: number;
  totalCod: number;
  totalPayable: number;
  estimatedDaysMin: number;
  estimatedDaysMax: number;
  estimatedDeliveryDate: string;
  pickupRegion: {
    pincode: string;
    city: string;
    state: string;
    zone: string;
    pickupAvailable: boolean;
    freeDoorstepPickup: boolean;
    codAllowed: boolean;
    maxCodAmount: number;
    branchId: string;
    branchName: string;
    lat: number;
    lng: number;
  };
  deliveryRegion: {
    pincode: string;
    city: string;
    state: string;
    zone: string;
    deliveryAvailable: boolean;
    codAllowed: boolean;
    maxCodAmount: number;
    branchId: string;
    branchName: string;
    lat: number;
    lng: number;
  };
}

export interface SupportPublicConfig {
  supportPhone: string;
  supportPhoneRaw: string;
  whatsappNumber: string;
  supportEmail: string;
  workingHours: string;
  pickupTimeSlots: Array<{ id: string; label: string; tag: string }>;
  faqs: Array<{ q: string; a: string }>;
}

export const SHIPMENT_STAGES: Array<{
  key: ShipmentStatus;
  label: string;
  shortLabel: string;
  description: string;
}> = [
  { key: 'booking_confirmed', label: 'Booking Confirmed', shortLabel: 'Confirmed', description: 'Parcel booking verified and AWB generated' },
  { key: 'pickup_assigned', label: 'Pickup Assigned', shortLabel: 'Assigned', description: 'Local GramReach executive assigned for collection' },
  { key: 'pickup_boy_on_the_way', label: 'Pickup Boy On The Way', shortLabel: 'En Route', description: 'Executive heading to your pickup address' },
  { key: 'parcel_picked_up', label: 'Parcel Picked Up', shortLabel: 'Picked Up', description: 'Parcel collected and sealed at doorstep' },
  { key: 'reached_origin_hub', label: 'Reached Origin Hub', shortLabel: 'Origin Hub', description: 'Scanned and sorted at origin dispatch center' },
  { key: 'in_transit', label: 'In Transit', shortLabel: 'In Transit', description: 'Moving across GramReach intercity network' },
  { key: 'reached_destination_hub', label: 'Reached Destination Hub', shortLabel: 'Dest. Hub', description: 'Arrived at destination city hub' },
  { key: 'out_for_delivery', label: 'Out For Delivery', shortLabel: 'Out for Delivery', description: 'Delivery executive on the way to receiver' },
  { key: 'delivered', label: 'Delivered', shortLabel: 'Delivered', description: 'Handed over to recipient safely' },
];
