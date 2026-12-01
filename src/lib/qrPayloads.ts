export function buildCustomerTrackQrValue(awbNumber: string): string {
  return `GRL-TRACK:${awbNumber.trim().toUpperCase()}`;
}

export function buildMerchantScanQrValue(bookingId: string, awbNumber: string): string {
  return `GRL-MERCHANT:${bookingId.trim()}:${awbNumber.trim().toUpperCase()}`;
}

export type ParsedQrScan =
  | { kind: 'merchant'; bookingId: string; awbNumber: string }
  | { kind: 'customer_track'; awbNumber: string }
  | { kind: 'raw'; code: string };

export function parseQrScanPayload(rawText: string): ParsedQrScan {
  const clean = (rawText || '').trim();
  if (!clean) {
    return { kind: 'raw', code: '' };
  }

  // Structured Merchant QR: GRL-MERCHANT:<bookingId>:<awbNumber>
  if (clean.toUpperCase().startsWith('GRL-MERCHANT:')) {
    const rest = clean.slice('GRL-MERCHANT:'.length);
    const parts = rest.split(':').map((p) => p.trim()).filter(Boolean);
    if (parts.length >= 2) {
      return {
        kind: 'merchant',
        bookingId: parts[0],
        awbNumber: parts[1].toUpperCase(),
      };
    }
    if (parts.length === 1) {
      return {
        kind: 'merchant',
        bookingId: parts[0],
        awbNumber: parts[0].toUpperCase(),
      };
    }
  }

  // Structured Customer Tracking QR: GRL-TRACK:<awbNumber>
  if (clean.toUpperCase().startsWith('GRL-TRACK:')) {
    const awb = clean.slice('GRL-TRACK:'.length).trim().toUpperCase();
    return {
      kind: 'customer_track',
      awbNumber: awb,
    };
  }

  // JSON QR fallback
  if (clean.startsWith('{') && clean.endsWith('}')) {
    try {
      const parsed = JSON.parse(clean) as {
        kind?: string;
        type?: string;
        bookingId?: string;
        awb?: string;
        awbNumber?: string;
      };
      const awb = (parsed.awbNumber || parsed.awb || '').trim().toUpperCase();
      if (
        (parsed.kind === 'merchant' || parsed.type === 'gramreach_merchant') &&
        parsed.bookingId
      ) {
        return {
          kind: 'merchant',
          bookingId: parsed.bookingId.trim(),
          awbNumber: awb || parsed.bookingId.trim().toUpperCase(),
        };
      }
      if (awb) {
        return { kind: 'customer_track', awbNumber: awb };
      }
    } catch {
      // fall through
    }
  }

  return {
    kind: 'raw',
    code: clean.toUpperCase(),
  };
}

export function normalizeTrackingCodeInput(rawInput: string): string {
  const parsed = parseQrScanPayload(rawInput);
  if (parsed.kind === 'customer_track') return parsed.awbNumber;
  if (parsed.kind === 'merchant') return parsed.awbNumber;
  return parsed.code;
}
