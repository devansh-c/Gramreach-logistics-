import { Capacitor } from '@capacitor/core';
import {
  calculateShippingQuotes,
  DEFAULT_RATE_PER_KG,
  DEFAULT_SHIPPING_RATES,
  isValidIndianPincode,
  PUBLIC_SUPPORT_CONFIG,
  resolvePincodeServiceability,
} from '../../server/pricingEngine';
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

const API_BASE_URL = String(import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');

function apiUrl(path: string): string {
  return API_BASE_URL ? `${API_BASE_URL}${path}` : path;
}

function shouldUseStandaloneNativeFallback(): boolean {
  return Capacitor.isNativePlatform() && !API_BASE_URL;
}

function generateNativeBookingIdentifiers(): { bookingId: string; awbNumber: string } {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const bytes = new Uint8Array(6);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const suffix = Array.from(bytes.slice(0, 3))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
  const awbNum = 1000000000 + ((bytes[3] * 65536 + bytes[4] * 256 + bytes[5]) % 9000000000);
  return {
    bookingId: `GRL-${y}${m}${d}-${suffix}`,
    awbNumber: `GRL${String(awbNum).slice(0, 10)}`,
  };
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
  if (shouldUseStandaloneNativeFallback()) {
    return {
      support: PUBLIC_SUPPORT_CONFIG,
      services: DEFAULT_SHIPPING_RATES,
      ratePerKg: DEFAULT_RATE_PER_KG,
      razorpayConfigured: false,
    };
  }
  try {
    const res = await fetch(apiUrl('/api/config/public'));
    return await parseJson<PublicConfigResponse>(res);
  } catch (err) {
    if (Capacitor.isNativePlatform()) {
      return {
        support: PUBLIC_SUPPORT_CONFIG,
        services: DEFAULT_SHIPPING_RATES,
        ratePerKg: DEFAULT_RATE_PER_KG,
        razorpayConfigured: false,
      };
    }
    throw err;
  }
}

export async function checkPincodeServiceability(
  pincode: string
): Promise<PincodeServiceabilityResponse> {
  const cleanPin = pincode.trim();
  const localResolve = (): PincodeServiceabilityResponse => {
    if (!isValidIndianPincode(cleanPin)) {
      throw new Error('Please enter a valid 6-digit Indian PIN code.');
    }
    const region = resolvePincodeServiceability(cleanPin);
    if (!region) {
      throw new Error('This PIN code is currently outside our service network.');
    }
    return { serviceable: true, region };
  };

  if (shouldUseStandaloneNativeFallback()) {
    return localResolve();
  }
  try {
    const res = await fetch(apiUrl(`/api/serviceability/${encodeURIComponent(cleanPin)}`));
    return await parseJson<PincodeServiceabilityResponse>(res);
  } catch (err) {
    if (Capacitor.isNativePlatform()) {
      return localResolve();
    }
    throw err;
  }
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
  const localCalc = (): CalculatePricingResponse => ({
    ...calculateShippingQuotes({
      pickupPincode: payload.pickupPincode.trim(),
      deliveryPincode: payload.deliveryPincode.trim(),
      actualWeightKg: payload.actualWeightKg,
      lengthCm: payload.lengthCm,
      widthCm: payload.widthCm,
      heightCm: payload.heightCm,
      packageCount: payload.packageCount,
      isFragile: payload.isFragile,
      declaredValue: payload.declaredValue,
      paymentMethod: payload.paymentMethod || 'online',
    }),
    tariffSource: 'gramreach_flat_rate_v1',
  });

  if (shouldUseStandaloneNativeFallback()) {
    return localCalc();
  }
  try {
    const res = await fetch(apiUrl('/api/pricing/calculate'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return await parseJson<CalculatePricingResponse>(res);
  } catch (err) {
    if (Capacitor.isNativePlatform()) {
      return localCalc();
    }
    throw err;
  }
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
  if (shouldUseStandaloneNativeFallback()) {
    throw new Error(
      'Online Razorpay checkout requires VITE_API_BASE_URL to point to your GramReach backend server. You can complete this booking using Cash on Delivery.'
    );
  }
  const res = await fetch(apiUrl('/api/payments/razorpay/create-order'), {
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
  const res = await fetch(apiUrl('/api/payments/razorpay/verify'), {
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
  const localPrepareCod = (): PreparedBookingResponse => {
    if (payload.paymentMethod !== 'cod') {
      throw new Error(
        'Online payment verification requires a connected backend server (VITE_API_BASE_URL). Please select Cash on Delivery or configure your backend URL.'
      );
    }
    const calc = calculateShippingQuotes({
      pickupPincode: payload.pickupPincode.trim(),
      deliveryPincode: payload.deliveryPincode.trim(),
      actualWeightKg: payload.actualWeightKg,
      lengthCm: payload.lengthCm,
      widthCm: payload.widthCm,
      heightCm: payload.heightCm,
      packageCount: payload.packageCount,
      isFragile: payload.isFragile,
      declaredValue: payload.declaredValue,
      paymentMethod: 'cod',
    });
    const quote =
      calc.quotes.find((q) => q.serviceCode === payload.serviceCode) || calc.quotes[0];
    const { bookingId, awbNumber } = generateNativeBookingIdentifiers();
    return {
      duplicatePrevented: false,
      bookingId,
      awbNumber,
      quote,
      paymentMethod: 'cod',
      paymentStatus: 'cod_pending',
      verifiedServerSide: false,
    };
  };

  if (shouldUseStandaloneNativeFallback()) {
    return localPrepareCod();
  }
  try {
    const res = await fetch(apiUrl('/api/bookings/prepare'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return await parseJson<PreparedBookingResponse>(res);
  } catch (err) {
    if (Capacitor.isNativePlatform() && payload.paymentMethod === 'cod') {
      return localPrepareCod();
    }
    throw err;
  }
}

export async function reverseGeocodeCoords(
  lat: number,
  lng: number
): Promise<ReverseGeocodeResponse> {
  if (shouldUseStandaloneNativeFallback()) {
    return {
      formattedAddress: `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
      houseFlat: '',
      streetArea: '',
      city: '',
      state: '',
      pincode: '',
      lat,
      lng,
    };
  }
  const res = await fetch(apiUrl('/api/geocode/reverse'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ lat, lng }),
  });
  return parseJson<ReverseGeocodeResponse>(res);
}
