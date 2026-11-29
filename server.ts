import crypto from 'crypto';
import dotenv from 'dotenv';
import express, { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  calculateShippingQuotes,
  DEFAULT_RATE_PER_KG,
  DEFAULT_SHIPPING_RATES,
  isValidIndianPincode,
  PUBLIC_SUPPORT_CONFIG,
  resolvePincodeServiceability,
} from './server/pricingEngine.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = 3000;

// Ephemeral HMAC key for server-issued payment verification proofs (never hardcoded)
const PROOF_SIGNING_SECRET =
  process.env.PROOF_SIGNING_SECRET || crypto.randomBytes(32).toString('hex');

// In-memory idempotency cache to prevent duplicate booking submissions within a session
interface PreparedBookingResult {
  bookingId: string;
  awbNumber: string;
  quote: ReturnType<typeof calculateShippingQuotes>['quotes'][number];
  paymentMethod: 'online' | 'cod';
  paymentStatus: 'paid' | 'cod_pending';
  verifiedServerSide: boolean;
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  createdAtMs: number;
}
const idempotencyStore = new Map<string, PreparedBookingResult>();

// Cleanup old idempotency entries periodically
setInterval(() => {
  const cutoff = Date.now() - 30 * 60 * 1000;
  for (const [key, val] of idempotencyStore.entries()) {
    if (val.createdAtMs < cutoff) {
      idempotencyStore.delete(key);
    }
  }
}, 5 * 60 * 1000);

app.use(express.json({ limit: '1mb' }));

// Allow Capacitor Android/iOS WebView origins to call API endpoints when hosted remotely
app.use((req, res, next) => {
  const origin = req.headers.origin;
  const allowedOrigins = new Set([
    'https://localhost',
    'http://localhost',
    'capacitor://localhost',
    'ionic://localhost',
  ]);
  if (origin && (allowedOrigins.has(origin) || origin.startsWith('http://localhost:'))) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
  }
  if (req.method === 'OPTIONS') {
    res.sendStatus(204);
    return;
  }
  next();
});

function signPaymentProof(orderId: string, paymentId: string, amountPaise: number): string {
  return crypto
    .createHmac('sha256', PROOF_SIGNING_SECRET)
    .update(`${orderId}|${paymentId}|${amountPaise}`)
    .digest('hex');
}

function generateBookingIdentifiers(): { bookingId: string; awbNumber: string } {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const randomSuffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  const awbDigits = String(crypto.randomInt(1000000000, 9999999999));
  return {
    bookingId: `GRL-${y}${m}${d}-${randomSuffix}`,
    awbNumber: `GRL${awbDigits}`,
  };
}

// =============================================================================
// API ROUTES
// =============================================================================

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    service: 'GramReach Logistics API',
    razorpayConfigured: Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET),
    mapsConfigured: Boolean(process.env.VITE_GOOGLE_MAPS_API_KEY),
  });
});

app.get('/api/config/public', (_req: Request, res: Response) => {
  res.json({
    support: PUBLIC_SUPPORT_CONFIG,
    services: DEFAULT_SHIPPING_RATES,
    ratePerKg: DEFAULT_RATE_PER_KG,
    razorpayConfigured: Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET),
  });
});

app.get('/api/serviceability/:pincode', (req: Request, res: Response) => {
  const pincode = String(req.params.pincode || '').trim();
  if (!isValidIndianPincode(pincode)) {
    res.status(400).json({ error: 'Please enter a valid 6-digit Indian PIN code.' });
    return;
  }
  const region = resolvePincodeServiceability(pincode);
  if (!region) {
    res.status(404).json({ error: 'This PIN code is currently outside our service network.' });
    return;
  }
  res.json({ serviceable: true, region });
});

app.post('/api/pricing/calculate', (req: Request, res: Response) => {
  try {
    const body = req.body || {};
    const pickupPincode = String(body.pickupPincode || '').trim();
    const deliveryPincode = String(body.deliveryPincode || '').trim();
    const actualWeightKg = Number(body.actualWeightKg);
    const lengthCm = Number(body.lengthCm);
    const widthCm = Number(body.widthCm);
    const heightCm = Number(body.heightCm);
    const packageCount = Number(body.packageCount || 1);
    const isFragile = Boolean(body.isFragile);
    const declaredValue = Number(body.declaredValue || 0);
    const paymentMethod = body.paymentMethod === 'cod' ? 'cod' : 'online';

    if (!isValidIndianPincode(pickupPincode) || !isValidIndianPincode(deliveryPincode)) {
      res.status(400).json({ error: 'Both pickup and delivery PIN codes must be valid 6-digit Indian PINs.' });
      return;
    }
    if (!Number.isFinite(actualWeightKg) || actualWeightKg <= 0 || actualWeightKg > 5000) {
      res.status(400).json({ error: 'Parcel weight must be greater than 0 kg (up to 5,000 kg).' });
      return;
    }
    if (
      !Number.isFinite(lengthCm) || lengthCm <= 0 || lengthCm > 300 ||
      !Number.isFinite(widthCm) || widthCm <= 0 || widthCm > 300 ||
      !Number.isFinite(heightCm) || heightCm <= 0 || heightCm > 300
    ) {
      res.status(400).json({ error: 'Parcel dimensions (L, W, H) must be between 1 cm and 300 cm.' });
      return;
    }

    const result = calculateShippingQuotes({
      pickupPincode,
      deliveryPincode,
      actualWeightKg,
      lengthCm,
      widthCm,
      heightCm,
      packageCount,
      isFragile,
      declaredValue,
      paymentMethod,
    });

    res.json({
      ...result,
      tariffSource: 'server_rate_schedule',
    });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Unable to calculate shipping charges.',
    });
  }
});

// Server-side Razorpay Order Creation (Zero fake payment success)
app.post('/api/payments/razorpay/create-order', async (req: Request, res: Response) => {
  const keyId = process.env.RAZORPAY_KEY_ID?.trim();
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();

  if (!keyId || !keySecret) {
    res.status(503).json({
      configured: false,
      error:
        'Online payment gateway (Razorpay) is not configured on the server yet. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in Settings → Secrets to accept live UPI, Card, and Net Banking payments, or select Cash on Delivery (COD) if eligible.',
    });
    return;
  }

  try {
    const body = req.body || {};
    const pricing = calculateShippingQuotes({
      pickupPincode: String(body.pickupPincode || ''),
      deliveryPincode: String(body.deliveryPincode || ''),
      actualWeightKg: Number(body.actualWeightKg),
      lengthCm: Number(body.lengthCm),
      widthCm: Number(body.widthCm),
      heightCm: Number(body.heightCm),
      packageCount: Number(body.packageCount || 1),
      isFragile: Boolean(body.isFragile),
      paymentMethod: 'online',
    });

    const selectedQuote = pricing.quotes.find(
      (q) => q.serviceCode === String(body.serviceCode || '') && q.available
    );
    if (!selectedQuote) {
      res.status(400).json({ error: 'Selected courier service is not available for this route.' });
      return;
    }

    const amountPaise = Math.round(selectedQuote.totalOnline * 100);
    const receiptId = `GRL_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
    const authHeader = Buffer.from(`${keyId}:${keySecret}`).toString('base64');

    const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${authHeader}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: amountPaise,
        currency: 'INR',
        receipt: receiptId,
        notes: {
          serviceCode: selectedQuote.serviceCode,
          pickupPincode: String(body.pickupPincode || ''),
          deliveryPincode: String(body.deliveryPincode || ''),
        },
      }),
    });

    const rzpData = (await rzpRes.json()) as { id?: string; amount?: number; currency?: string; error?: { description?: string } };
    if (!rzpRes.ok || !rzpData.id) {
      res.status(502).json({
        configured: true,
        error: rzpData.error?.description || 'Failed to create Razorpay payment order.',
      });
      return;
    }

    res.json({
      configured: true,
      keyId,
      orderId: rzpData.id,
      amount: rzpData.amount,
      currency: rzpData.currency || 'INR',
      totalRupees: selectedQuote.totalOnline,
    });
  } catch (err) {
    res.status(500).json({
      configured: true,
      error: err instanceof Error ? err.message : 'Unable to initialize Razorpay order.',
    });
  }
});

// Server-side Razorpay HMAC-SHA256 Signature Verification
app.post('/api/payments/razorpay/verify', (req: Request, res: Response) => {
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();
  if (!keySecret) {
    res.status(503).json({ verified: false, error: 'Razorpay verification secret is not configured.' });
    return;
  }

  const body = req.body || {};
  const razorpayOrderId = String(body.razorpay_order_id || '');
  const razorpayPaymentId = String(body.razorpay_payment_id || '');
  const razorpaySignature = String(body.razorpay_signature || '');
  const amountPaise = Number(body.amountPaise || 0);

  if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature || !Number.isFinite(amountPaise) || amountPaise <= 0) {
    res.status(400).json({ verified: false, error: 'Missing required Razorpay payment parameters.' });
    return;
  }

  const expectedSignature = crypto
    .createHmac('sha256', keySecret)
    .update(`${razorpayOrderId}|${razorpayPaymentId}`)
    .digest('hex');

  const sigBuf = Buffer.from(razorpaySignature, 'utf8');
  const expBuf = Buffer.from(expectedSignature, 'utf8');

  const valid = sigBuf.length === expBuf.length && crypto.timingSafeEqual(sigBuf, expBuf);
  if (!valid) {
    res.status(400).json({ verified: false, error: 'Payment signature verification failed.' });
    return;
  }

  const paymentProofToken = signPaymentProof(razorpayOrderId, razorpayPaymentId, amountPaise);
  res.json({
    verified: true,
    razorpayOrderId,
    razorpayPaymentId,
    paymentProofToken,
  });
});

// Server-side Booking Validation, Idempotency Guard & Unique ID / AWB Generator
app.post('/api/bookings/prepare', (req: Request, res: Response) => {
  try {
    const body = req.body || {};
    const idempotencyKey = String(body.idempotencyKey || '').trim();
    if (!/^[a-zA-Z0-9_\-]{8,128}$/.test(idempotencyKey)) {
      res.status(400).json({ error: 'Invalid booking idempotency key.' });
      return;
    }

    const existingPrepared = idempotencyStore.get(idempotencyKey);
    if (existingPrepared) {
      res.json({ duplicatePrevented: true, ...existingPrepared });
      return;
    }

    const paymentMethod: 'online' | 'cod' = body.paymentMethod === 'online' ? 'online' : 'cod';
    const pricing = calculateShippingQuotes({
      pickupPincode: String(body.pickupPincode || ''),
      deliveryPincode: String(body.deliveryPincode || ''),
      actualWeightKg: Number(body.actualWeightKg),
      lengthCm: Number(body.lengthCm),
      widthCm: Number(body.widthCm),
      heightCm: Number(body.heightCm),
      packageCount: Number(body.packageCount || 1),
      isFragile: Boolean(body.isFragile),
      declaredValue: Number(body.declaredValue || 0),
      paymentMethod,
    });

    const selectedQuote = pricing.quotes.find(
      (q) => q.serviceCode === String(body.serviceCode || '') && q.available
    );
    if (!selectedQuote) {
      res.status(400).json({ error: 'Selected service is unavailable for this shipment.' });
      return;
    }

    let paymentStatus: 'paid' | 'cod_pending' = 'cod_pending';
    let verifiedServerSide = false;
    let razorpayOrderId: string | undefined;
    let razorpayPaymentId: string | undefined;

    if (paymentMethod === 'cod') {
      if (!selectedQuote.codAllowed) {
        res.status(400).json({
          error: 'Cash on Delivery (COD) is not permitted for this PIN code, service, or order value.',
        });
        return;
      }
      paymentStatus = 'cod_pending';
      verifiedServerSide = true;
    } else {
      // Strictly verify server-signed Razorpay proof token
      razorpayOrderId = String(body.razorpayOrderId || '');
      razorpayPaymentId = String(body.razorpayPaymentId || '');
      const paymentProofToken = String(body.paymentProofToken || '');
      const expectedPaise = Math.round(selectedQuote.totalOnline * 100);
      const expectedProof = signPaymentProof(razorpayOrderId, razorpayPaymentId, expectedPaise);

      const tokBuf = Buffer.from(paymentProofToken, 'utf8');
      const expBuf = Buffer.from(expectedProof, 'utf8');
      if (
        !razorpayOrderId ||
        !razorpayPaymentId ||
        tokBuf.length !== expBuf.length ||
        !crypto.timingSafeEqual(tokBuf, expBuf)
      ) {
        res.status(403).json({
          error: 'Online payment could not be verified on the server. Booking was not confirmed.',
        });
        return;
      }
      paymentStatus = 'paid';
      verifiedServerSide = true;
    }

    const { bookingId, awbNumber } = generateBookingIdentifiers();
    const prepared: PreparedBookingResult = {
      bookingId,
      awbNumber,
      quote: selectedQuote,
      paymentMethod,
      paymentStatus,
      verifiedServerSide,
      razorpayOrderId,
      razorpayPaymentId,
      createdAtMs: Date.now(),
    };

    idempotencyStore.set(idempotencyKey, prepared);
    res.json({ duplicatePrevented: false, ...prepared });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Unable to validate booking request.',
    });
  }
});

// Server-side Google Geocoding REST API Proxy (avoids browser CORS trap CF1)
app.post('/api/geocode/reverse', async (req: Request, res: Response) => {
  const apiKey = process.env.VITE_GOOGLE_MAPS_API_KEY?.trim();
  const lat = Number(req.body?.lat);
  const lng = Number(req.body?.lng);

  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    res.status(400).json({ error: 'Valid latitude and longitude coordinates are required.' });
    return;
  }

  if (!apiKey) {
    res.status(503).json({ error: 'Google Maps API key is not configured.' });
    return;
  }

  try {
    const url = new URL('https://maps.googleapis.com/maps/api/geocode/json');
    url.searchParams.set('latlng', `${lat},${lng}`);
    url.searchParams.set('region', 'in');
    url.searchParams.set('key', apiKey);

    const gRes = await fetch(url.toString());
    if (gRes.status === 429) {
      res.status(429).json({ error: { status: 'RESOURCE_EXHAUSTED', message: 'Google Maps quota exceeded.' } });
      return;
    }

    const data = (await gRes.json()) as {
      status?: string;
      error_message?: string;
      results?: Array<{
        formatted_address?: string;
        address_components?: Array<{ long_name: string; short_name: string; types: string[] }>;
      }>;
    };

    if (data.status === 'OVER_QUERY_LIMIT' || data.status === 'OVER_DAILY_LIMIT') {
      res.status(429).json({ error: { status: 'RESOURCE_EXHAUSTED', message: data.error_message || 'OVER_QUERY_LIMIT' } });
      return;
    }

    const top = data.results?.[0];
    if (!top) {
      res.status(404).json({ error: 'No address found for these coordinates.' });
      return;
    }

    const comps = top.address_components || [];
    const pick = (...types: string[]) =>
      comps.find((c) => types.some((t) => c.types.includes(t)))?.long_name || '';

    const streetNumber = pick('street_number', 'premise', 'subpremise');
    const route = pick('route', 'sublocality_level_2', 'sublocality_level_1', 'neighborhood');
    const sublocality = pick('sublocality_level_1', 'sublocality');
    const city = pick('locality', 'administrative_area_level_2');
    const state = pick('administrative_area_level_1');
    const pincode = pick('postal_code');

    res.json({
      formattedAddress: top.formatted_address || '',
      houseFlat: streetNumber || '',
      streetArea: [route, sublocality].filter(Boolean).join(', ') || top.formatted_address || '',
      city,
      state,
      pincode: /^\d{6}$/.test(pincode) ? pincode : '',
      lat,
      lng,
    });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Unable to reverse geocode coordinates.',
    });
  }
});

// =============================================================================
// VITE MIDDLEWARE (DEV) / STATIC ASSETS (PROD)
// =============================================================================

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`GramReach Logistics server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
