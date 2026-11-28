import type { PaymentMethod, ServiceQuote, SupportPublicConfig } from '../types/logistics';

export interface PublicConfigResponse {
  support: SupportPublicConfig;
  services: Array<{
    serviceCode: string;
    serviceName: string;
    tagline: string;
    description: string;
    basePrice: number;
    perKgRate: number;
    freePickupAvailable: boolean;
    codAvailable: boolean;
    estimatedDaysMin: number;
    estimatedDaysMax: number;
  }>;
  ratePerKg: number;
  razorpayConfigured: boolean;
}

export interface PincodeServiceabilityResponse {
  serviceable: boolean;
  region: ServiceQuote['pickupRegion'] & { deliveryAvailable: boolean };
}

export interface CalculatePricingResponse {
  quotes: ServiceQuote[];
  pickupRegion: ServiceQuote['pickupRegion'];
  deliveryRegion: ServiceQuote['deliveryRegion'];
  distanceKm: number;
  tariffSource: string;
}

export interface PreparedBookingResponse {
  duplicatePrevented: boolean;
  bookingId: string;
  awbNumber: string;
  quote: ServiceQuote;
  paymentMethod: PaymentMethod;
  paymentStatus: 'paid' | 'cod_pending';
  verifiedServerSide: boolean;
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
}

export interface ReverseGeocodeResponse {
  formattedAddress: string;
  houseFlat: string;
  streetArea: string;
  city: string;
  state: string;
  pincode: string;
  lat: number;
  lng: number;
}

async function parseJson<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (res.status === 429 || data?.error?.status === 'RESOURCE_EXHAUSTED') {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  }
  if (!res.ok) {
    const msg =
      typeof data?.error === 'string'
        ? data.error
        : data?.error?.message || `Request failed (${res.status})`;
    throw new Error(msg);
  }
  return data as T;
}

export async function fetchPublicConfig(): Promise<PublicConfigResponse> {
  const res = await fetch('/api/config/public');
  return parseJson<PublicConfigResponse>(res);
}

export async function checkPincodeServiceability(
  pincode: string
): Promise<PincodeServiceabilityResponse> {
  const res = await fetch(`/api/serviceability/${encodeURIComponent(pincode.trim())}`);
  return parseJson<PincodeServiceabilityResponse>(res);
}

export async function calculateShippingRates(payload: {
  pickupPincode: string;
  deliveryPincode: string;
  actualWeightKg: number;
  lengthCm: number;
  widthCm: number;
  heightCm: number;
  packageCount: number;
  isFragile: boolean;
  declaredValue?: number;
  paymentMethod?: PaymentMethod;
}): Promise<CalculatePricingResponse> {
  const res = await fetch('/api/pricing/calculate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJson<CalculatePricingResponse>(res);
}

export async function createRazorpayOrder(payload: {
  pickupPincode: string;
  deliveryPincode: string;
  actualWeightKg: number;
  lengthCm: number;
  widthCm: number;
  heightCm: number;
  packageCount: number;
  isFragile: boolean;
  serviceCode: string;
}): Promise<{
  configured: boolean;
  keyId: string;
  orderId: string;
  amount: number;
  currency: string;
  totalRupees: number;
}> {
  const res = await fetch('/api/payments/razorpay/create-order', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJson(res);
}

export async function verifyRazorpayPayment(payload: {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
  amountPaise: number;
}): Promise<{
  verified: boolean;
  razorpayOrderId: string;
  razorpayPaymentId: string;
  paymentProofToken: string;
}> {
  const res = await fetch('/api/payments/razorpay/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJson(res);
}

export async function prepareBookingOnServer(payload: {
  idempotencyKey: string;
  pickupPincode: string;
  deliveryPincode: string;
  actualWeightKg: number;
  lengthCm: number;
  widthCm: number;
  heightCm: number;
  packageCount: number;
  isFragile: boolean;
  declaredValue?: number;
  serviceCode: string;
  paymentMethod: PaymentMethod;
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  paymentProofToken?: string;
}): Promise<PreparedBookingResponse> {
  const res = await fetch('/api/bookings/prepare', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJson<PreparedBookingResponse>(res);
}

export async function reverseGeocodeCoords(
  lat: number,
  lng: number
): Promise<ReverseGeocodeResponse> {
  const res = await fetch('/api/geocode/reverse', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ lat, lng }),
  });
  return parseJson<ReverseGeocodeResponse>(res);
}
