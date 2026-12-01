import QRCode from 'qrcode';
import type { BookingRecord } from '../types/logistics';
import { formatInr, formatWeightKg } from './currency';
import {
  buildCustomerTrackQrValue,
  buildMerchantScanQrValue,
} from './qrPayloads';

declare global {
  interface Window {
    GramReachAndroid?: {
      saveReceiptBase64: (fileName: string, mimeType: string, base64Data: string) => boolean;
    };
  }
}

function escapeHtml(text: string | number | undefined | null): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

async function generateQrDataUrl(value: string, darkColor = '#064E3B'): Promise<string | null> {
  try {
    return await QRCode.toDataURL(value, {
      width: 320,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: {
        dark: darkColor,
        light: '#FFFFFF',
      },
    });
  } catch {
    return null;
  }
}

/**
 * Generates a print-ready scannable QR code PNG Data URL for an AWB number
 * (or structured Merchant QR if bookingId is passed).
 */
export async function generateQRLabel(
  awbNumber: string,
  bookingId?: string
): Promise<string> {
  const payload = bookingId
    ? buildMerchantScanQrValue(bookingId, awbNumber)
    : buildCustomerTrackQrValue(awbNumber);
  const dataUrl = await generateQrDataUrl(payload, '#064E3B');
  if (!dataUrl) {
    throw new Error('Unable to generate QR label image.');
  }
  return dataUrl;
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : [''];
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

async function renderReceiptPngDataUrl(booking: BookingRecord): Promise<string | null> {
  try {
    const width = 1080;
    const height = 1720;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const bookedDate = booking.createdAt?.toDate
      ? booking.createdAt.toDate().toLocaleString('en-IN', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        })
      : new Date().toLocaleString('en-IN', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        });

    const customerQrPayload = buildCustomerTrackQrValue(booking.awbNumber);
    const merchantQrPayload = buildMerchantScanQrValue(booking.bookingId, booking.awbNumber);

    const [logoUrlData, customerQrDataUrl, merchantQrDataUrl] = await Promise.all([
      Promise.resolve(`${window.location.origin}/assets/aistudio/WA_1795885522008_61f55a18.jpeg`),
      generateQrDataUrl(customerQrPayload, '#064E3B'),
      generateQrDataUrl(merchantQrPayload, '#0F1F18'),
    ]);

    const [logoImg, customerQrImg, merchantQrImg] = await Promise.all([
      loadImage(logoUrlData),
      customerQrDataUrl ? loadImage(customerQrDataUrl) : Promise.resolve(null),
      merchantQrDataUrl ? loadImage(merchantQrDataUrl) : Promise.resolve(null),
    ]);

    // Outer Canvas Background
    ctx.fillStyle = '#F7F9F8';
    ctx.fillRect(0, 0, width, height);

    // Main Receipt Card
    const cardX = 48;
    const cardY = 44;
    const cardW = width - 96;
    const cardH = height - 88;
    ctx.fillStyle = '#FFFFFF';
    roundRectPath(ctx, cardX, cardY, cardW, cardH, 32);
    ctx.fill();
    ctx.strokeStyle = '#D9E5DE';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Header Banner
    ctx.save();
    roundRectPath(ctx, cardX, cardY, cardW, 200, 32);
    ctx.clip();
    ctx.fillStyle = '#064E3B';
    ctx.fillRect(cardX, cardY, cardW, 200);
    ctx.restore();
    ctx.fillStyle = '#064E3B';
    ctx.fillRect(cardX, cardY + 162, cardW, 38);

    // Logo Box
    ctx.fillStyle = '#FFFFFF';
    roundRectPath(ctx, cardX + 40, cardY + 42, 114, 114, 20);
    ctx.fill();
    if (logoImg) {
      ctx.drawImage(logoImg, cardX + 48, cardY + 50, 98, 98);
    }

    // Brand Title
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 35px system-ui, -apple-system, sans-serif';
    ctx.fillText('GRAMREACH LOGISTICS', cardX + 178, cardY + 90);
    ctx.fillStyle = '#A7F3D0';
    ctx.font = '600 19px system-ui, -apple-system, sans-serif';
    ctx.fillText('Connecting Roots to Reach · Dual-QR Parcel Receipt', cardX + 178, cardY + 124);

    // Payment Status Badge
    const paidLabel =
      booking.paymentMethod === 'online' || booking.paymentStatus === 'paid'
        ? 'PAID ONLINE'
        : 'CASH ON DELIVERY';
    ctx.fillStyle = '#16A34A';
    roundRectPath(ctx, cardX + 178, cardY + 142, 230, 36, 10);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 17px system-ui, -apple-system, sans-serif';
    ctx.fillText(paidLabel, cardX + 194, cardY + 166);

    // AWB Highlight Strip
    let y = cardY + 228;
    ctx.fillStyle = '#ECFDF5';
    roundRectPath(ctx, cardX + 40, y, cardW - 80, 128, 22);
    ctx.fill();
    ctx.strokeStyle = '#B7E4C7';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#2E5442';
    ctx.font = '700 17px system-ui, -apple-system, sans-serif';
    ctx.fillText('AWB / TRACKING NUMBER', cardX + 68, y + 42);

    ctx.fillStyle = '#064E3B';
    ctx.font = '800 38px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(booking.awbNumber, cardX + 68, y + 88);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#4A6156';
    ctx.font = '600 19px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(`Booking: ${booking.bookingId}`, cardX + cardW - 68, y + 72);
    ctx.textAlign = 'left';

    // Dual QR Code Panel (QR 1: Customer Track + QR 2: Merchant Hub Scan)
    y += 152;
    const qrBoxW = (cardW - 104) / 2;
    const qrBoxH = 264;

    // QR 1 Box — Customer Order Tracking
    ctx.fillStyle = '#F8FBF9';
    roundRectPath(ctx, cardX + 40, y, qrBoxW, qrBoxH, 22);
    ctx.fill();
    ctx.strokeStyle = '#CBE5D5';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#064E3B';
    ctx.font = '800 18px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('QR 1 · CUSTOMER TRACKING', cardX + 40 + qrBoxW / 2, y + 36);
    if (customerQrImg) {
      ctx.fillStyle = '#FFFFFF';
      roundRectPath(ctx, cardX + 40 + qrBoxW / 2 - 80, y + 48, 160, 160, 14);
      ctx.fill();
      ctx.drawImage(customerQrImg, cardX + 40 + qrBoxW / 2 - 72, y + 56, 144, 144);
    }
    ctx.fillStyle = '#33463D';
    ctx.font = '600 15px system-ui, -apple-system, sans-serif';
    ctx.fillText('Scan to track live order status', cardX + 40 + qrBoxW / 2, y + 236);

    // QR 2 Box — Merchant Hub Dispatch Scan
    const rightQrX = cardX + 40 + qrBoxW + 24;
    ctx.fillStyle = '#F7F9FB';
    roundRectPath(ctx, rightQrX, y, qrBoxW, qrBoxH, 22);
    ctx.fill();
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#0F1F18';
    ctx.font = '800 18px system-ui, -apple-system, sans-serif';
    ctx.fillText('QR 2 · MERCHANT HUB SCAN', rightQrX + qrBoxW / 2, y + 36);
    if (merchantQrImg) {
      ctx.fillStyle = '#FFFFFF';
      roundRectPath(ctx, rightQrX + qrBoxW / 2 - 80, y + 48, 160, 160, 14);
      ctx.fill();
      ctx.drawImage(merchantQrImg, rightQrX + qrBoxW / 2 - 72, y + 56, 144, 144);
    }
    ctx.fillStyle = '#33463D';
    ctx.font = '600 15px system-ui, -apple-system, sans-serif';
    ctx.fillText('For Merchant Hub dispatch & delivery scan', rightQrX + qrBoxW / 2, y + 236);
    ctx.textAlign = 'left';

    // Metadata Row
    y += qrBoxH + 34;
    const drawMetaCell = (label: string, val: string, x: number, rowY: number) => {
      ctx.fillStyle = '#6C8277';
      ctx.font = '700 15px system-ui, -apple-system, sans-serif';
      ctx.fillText(label.toUpperCase(), x, rowY);
      ctx.fillStyle = '#0F1F18';
      ctx.font = '700 21px system-ui, -apple-system, sans-serif';
      ctx.fillText(val, x, rowY + 30);
    };

    drawMetaCell('Booked On', bookedDate, cardX + 44, y);
    drawMetaCell('Service', booking.serviceName, cardX + 380, y);
    drawMetaCell('Est. Delivery', booking.estimatedDeliveryDate, cardX + 700, y);

    // Divider
    y += 58;
    ctx.strokeStyle = '#E2EAE5';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cardX + 40, y);
    ctx.lineTo(cardX + cardW - 40, y);
    ctx.stroke();

    // Sender & Receiver Columns
    y += 40;
    const colW = (cardW - 120) / 2;
    const leftX = cardX + 44;
    const rightX = cardX + 44 + colW + 40;

    const drawAddressBlock = (
      title: string,
      addr: BookingRecord['pickupAddress'],
      x: number,
      startY: number
    ) => {
      ctx.fillStyle = '#16A34A';
      ctx.font = '700 16px system-ui, -apple-system, sans-serif';
      ctx.fillText(title.toUpperCase(), x, startY);

      ctx.fillStyle = '#0F1F18';
      ctx.font = '800 23px system-ui, -apple-system, sans-serif';
      ctx.fillText(addr.contactName, x, startY + 34);

      ctx.fillStyle = '#33463D';
      ctx.font = '500 19px system-ui, -apple-system, sans-serif';
      const fullAddr = `${addr.houseFlat}, ${addr.streetArea}, ${addr.city}, ${addr.state} - ${addr.pincode}`;
      const lines = wrapText(ctx, fullAddr, colW).slice(0, 4);
      let lineY = startY + 68;
      for (const line of lines) {
        ctx.fillText(line, x, lineY);
        lineY += 28;
      }

      ctx.fillStyle = '#064E3B';
      ctx.font = '600 19px ui-monospace, SFMono-Regular, monospace';
      ctx.fillText(`Phone: ${addr.mobile}`, x, lineY + 8);
    };

    drawAddressBlock('Sender / Pickup Address', booking.pickupAddress, leftX, y);
    drawAddressBlock('Receiver / Delivery Address', booking.deliveryAddress, rightX, y);

    // Divider
    y += 235;
    ctx.strokeStyle = '#E2EAE5';
    ctx.beginPath();
    ctx.moveTo(cardX + 40, y);
    ctx.lineTo(cardX + cardW - 40, y);
    ctx.stroke();

    // Parcel & Charge Breakdown
    y += 44;
    ctx.fillStyle = '#0F1F18';
    ctx.font = '800 23px system-ui, -apple-system, sans-serif';
    ctx.fillText('Parcel & Payment Breakdown', cardX + 44, y);

    y += 32;
    ctx.fillStyle = '#4A6156';
    ctx.font = '500 19px system-ui, -apple-system, sans-serif';
    const parcelMeta = `${booking.parcelSummary.parcelType} · ${booking.parcelSummary.packageCount} Package(s) · Weight: ${formatWeightKg(booking.parcelSummary.actualWeightKg)} KG${booking.parcelSummary.isFragile ? ' · Fragile' : ''}`;
    ctx.fillText(parcelMeta, cardX + 44, y);

    y += 46;
    const drawLineItem = (label: string, value: string, highlight = false) => {
      ctx.fillStyle = highlight ? '#15803D' : '#33463D';
      ctx.font = '500 21px system-ui, -apple-system, sans-serif';
      ctx.fillText(label, cardX + 44, y);
      ctx.textAlign = 'right';
      ctx.font = '700 21px ui-monospace, SFMono-Regular, monospace';
      ctx.fillText(value, cardX + cardW - 44, y);
      ctx.textAlign = 'left';

      y += 18;
      ctx.strokeStyle = '#F1F5F3';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(cardX + 44, y);
      ctx.lineTo(cardX + cardW - 44, y);
      ctx.stroke();
      y += 36;
    };

    drawLineItem(
      `Delivery Charge (${formatWeightKg(booking.parcelSummary.actualWeightKg)} KG)`,
      formatInr(booking.pricing.weightCharge || booking.pricing.totalAmount)
    );
    drawLineItem('Doorstep Pickup', 'FREE', true);
    drawLineItem('Distance, Volumetric & Hidden Fees', '₹0', true);
    if (booking.pricing.gstAmount > 0) {
      drawLineItem(`GST (${booking.pricing.gstPercent}%)`, formatInr(booking.pricing.gstAmount));
    }
    if (booking.pricing.codCharge > 0) {
      drawLineItem('COD Handling Fee', formatInr(booking.pricing.codCharge));
    }

    // Total Payable Box
    ctx.fillStyle = '#064E3B';
    roundRectPath(ctx, cardX + 40, y + 6, cardW - 80, 84, 20);
    ctx.fill();

    ctx.fillStyle = '#D1FAE5';
    ctx.font = '700 19px system-ui, -apple-system, sans-serif';
    ctx.fillText(
      `TOTAL AMOUNT (${booking.paymentMethod.toUpperCase()} · ${booking.paymentStatus.replace('_', ' ').toUpperCase()})`,
      cardX + 68,
      y + 56
    );
    ctx.textAlign = 'right';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 32px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(formatInr(booking.pricing.totalAmount), cardX + cardW - 68, y + 58);
    ctx.textAlign = 'left';

    // Footer
    const footerY = cardY + cardH - 32;
    ctx.fillStyle = '#6C8277';
    ctx.font = '600 17px system-ui, -apple-system, sans-serif';
    ctx.fillText('Thank you for shipping with GramReach Logistics.', cardX + 44, footerY);
    ctx.textAlign = 'right';
    ctx.fillText('Your Parcel, Our Responsibility.', cardX + cardW - 44, footerY);
    ctx.textAlign = 'left';

    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

async function buildHtmlReceipt(booking: BookingRecord): Promise<string> {
  const bookedDate = booking.createdAt?.toDate
    ? booking.createdAt.toDate().toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : new Date().toLocaleString('en-IN');

  const [trackQrUrl, merchantQrUrl] = await Promise.all([
    generateQrDataUrl(buildCustomerTrackQrValue(booking.awbNumber), '#064E3B'),
    generateQrDataUrl(buildMerchantScanQrValue(booking.bookingId, booking.awbNumber), '#0F1F18'),
  ]);

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>GramReach Logistics Receipt — ${escapeHtml(booking.awbNumber)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #0f1f18; background: #f7f9f8; margin: 0; padding: 32px; }
    .card { max-width: 720px; margin: 0 auto; background: #fff; border: 1px solid #d9e5de; border-radius: 16px; overflow: hidden; }
    .header { background: #064E3B; color: #fff; padding: 24px 28px; display: flex; justify-content: space-between; align-items: center; }
    .brand { font-size: 20px; font-weight: 800; letter-spacing: -0.02em; }
    .tag { font-size: 12px; opacity: 0.85; margin-top: 2px; }
    .awb { text-align: right; font-family: ui-monospace, SFMono-Regular, monospace; }
    .awb-val { font-size: 18px; font-weight: 700; }
    .section { padding: 22px 28px; border-bottom: 1px solid #eef3f0; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; }
    .qr-box { background: #f7f9f8; border: 1px solid #d4e0d9; border-radius: 12px; padding: 14px; text-align: center; }
    .qr-box img { width: 130px; height: 130px; background: #fff; padding: 6px; border-radius: 8px; }
    .label { font-size: 11px; color: #52685d; text-transform: uppercase; letter-spacing: 0.06em; margin-bottom: 4px; }
    .val { font-size: 14px; font-weight: 600; line-height: 1.45; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; }
    td { padding: 8px 0; font-size: 14px; border-bottom: 1px solid #f1f5f3; }
    td.amt { text-align: right; font-family: ui-monospace, SFMono-Regular, monospace; }
    tr.total td { font-weight: 800; font-size: 16px; border-top: 2px solid #064E3B; border-bottom: none; padding-top: 12px; color: #064E3B; }
    .footer { padding: 18px 28px; font-size: 12px; color: #52685d; display: flex; justify-content: space-between; }
  </style>
</head>
<body>
  <div class="card">
    <div class="header">
      <div style="display:flex;align-items:center;gap:14px;">
        <img src="${escapeHtml(window.location.origin)}/assets/aistudio/WA_1795885522008_61f55a18.jpeg" alt="GramReach Logistics" style="height:46px;background:#fff;padding:4px 8px;border-radius:10px;object-fit:contain;" />
        <div>
          <div class="brand">GRAMREACH LOGISTICS</div>
          <div class="tag">Connecting Roots to Reach · Dual-QR Parcel Receipt</div>
        </div>
      </div>
      <div class="awb">
        <div style="font-size:11px;opacity:0.8">AWB / TRACKING NO.</div>
        <div class="awb-val">${escapeHtml(booking.awbNumber)}</div>
      </div>
    </div>
    <div class="section">
      <div class="grid">
        <div class="qr-box">
          <div class="label" style="color:#064E3B;font-weight:800;">QR 1 · Customer Order Track</div>
          ${trackQrUrl ? `<img src="${trackQrUrl}" alt="Customer Tracking QR" />` : ''}
          <div style="font-size:11px;color:#4a6156;margin-top:6px;">Scan to track shipment live</div>
        </div>
        <div class="qr-box">
          <div class="label" style="color:#0f1f18;font-weight:800;">QR 2 · Merchant Hub Scan</div>
          ${merchantQrUrl ? `<img src="${merchantQrUrl}" alt="Merchant Hub Scan QR" />` : ''}
          <div style="font-size:11px;color:#4a6156;margin-top:6px;">Merchant Hub dispatch &amp; delivery scan</div>
        </div>
      </div>
    </div>
    <div class="section">
      <div class="grid">
        <div>
          <div class="label">Booking ID</div>
          <div class="val">${escapeHtml(booking.bookingId)}</div>
        </div>
        <div>
          <div class="label">Booked On</div>
          <div class="val">${escapeHtml(bookedDate)}</div>
        </div>
        <div>
          <div class="label">Service Type</div>
          <div class="val">${escapeHtml(booking.serviceName)}</div>
        </div>
        <div>
          <div class="label">Est. Delivery Date</div>
          <div class="val">${escapeHtml(booking.estimatedDeliveryDate)}</div>
        </div>
      </div>
    </div>
    <div class="section">
      <div class="grid">
        <div>
          <div class="label">Sender / Pickup Address</div>
          <div class="val">${escapeHtml(booking.pickupAddress.contactName)}</div>
          <div style="font-size:13px;color:#33463d;margin-top:4px;">
            ${escapeHtml(booking.pickupAddress.houseFlat)}, ${escapeHtml(booking.pickupAddress.streetArea)}<br/>
            ${escapeHtml(booking.pickupAddress.city)}, ${escapeHtml(booking.pickupAddress.state)} – ${escapeHtml(booking.pickupAddress.pincode)}<br/>
            Phone: ${escapeHtml(booking.pickupAddress.mobile)}
          </div>
        </div>
        <div>
          <div class="label">Receiver / Delivery Address</div>
          <div class="val">${escapeHtml(booking.deliveryAddress.contactName)}</div>
          <div style="font-size:13px;color:#33463d;margin-top:4px;">
            ${escapeHtml(booking.deliveryAddress.houseFlat)}, ${escapeHtml(booking.deliveryAddress.streetArea)}<br/>
            ${escapeHtml(booking.deliveryAddress.city)}, ${escapeHtml(booking.deliveryAddress.state)} – ${escapeHtml(booking.deliveryAddress.pincode)}<br/>
            Phone: ${escapeHtml(booking.deliveryAddress.mobile)}
          </div>
        </div>
      </div>
    </div>
    <div class="section">
      <div class="label">Parcel &amp; Charge Breakdown</div>
      <div style="font-size:13px;color:#33463d;margin-bottom:10px;">
        ${escapeHtml(booking.parcelSummary.parcelType)} · ${escapeHtml(booking.parcelSummary.packageCount)} pkg ·
        Parcel Weight ${escapeHtml(booking.parcelSummary.actualWeightKg)} KG
        ${booking.parcelSummary.isFragile ? ' · Fragile Handling' : ''}
      </div>
      <table>
        <tr><td>Delivery Charge (${escapeHtml(booking.parcelSummary.actualWeightKg)} KG)</td><td class="amt">${escapeHtml(formatInr(booking.pricing.weightCharge || booking.pricing.totalAmount))}</td></tr>
        <tr><td>Doorstep Pickup</td><td class="amt">FREE</td></tr>
        ${booking.pricing.gstAmount > 0 ? `<tr><td>GST (${escapeHtml(booking.pricing.gstPercent)}%)</td><td class="amt">${escapeHtml(formatInr(booking.pricing.gstAmount))}</td></tr>` : ''}
        ${booking.pricing.codCharge > 0 ? `<tr><td>COD Handling Fee</td><td class="amt">${escapeHtml(formatInr(booking.pricing.codCharge))}</td></tr>` : ''}
        <tr class="total"><td>Total (${escapeHtml(booking.paymentMethod.toUpperCase())} — ${escapeHtml(booking.paymentStatus.replace('_', ' ').toUpperCase())})</td><td class="amt">${escapeHtml(formatInr(booking.pricing.totalAmount))}</td></tr>
      </table>
    </div>
    <div class="footer">
      <span>Standard Doorstep Pickup</span>
      <span>GramReach Logistics Dual-QR Receipt</span>
    </div>
  </div>
</body>
</html>`;
}

export async function downloadBookingReceipt(booking: BookingRecord): Promise<boolean> {
  const safeAwb = booking.awbNumber.replace(/[^a-zA-Z0-9_-]/g, '');
  const pngFileName = `GramReach-Receipt-${safeAwb}.png`;

  const pngDataUrl = await renderReceiptPngDataUrl(booking);

  if (pngDataUrl) {
    const base64Data = pngDataUrl.split(',')[1] || '';

    // 1. Native Android APK bridge (saves directly into Android Downloads folder)
    if (window.GramReachAndroid?.saveReceiptBase64 && base64Data) {
      try {
        const saved = window.GramReachAndroid.saveReceiptBase64(
          pngFileName,
          'image/png',
          base64Data
        );
        if (saved) return true;
      } catch {
        // Fall through to browser download
      }
    }

    // 2. Web / Mobile Browser download
    const link = document.createElement('a');
    link.href = pngDataUrl;
    link.download = pngFileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    return true;
  }

  // Fallback HTML receipt if canvas rendering is unavailable
  const html = await buildHtmlReceipt(booking);
  const htmlFileName = `GramReach-Receipt-${safeAwb}.html`;
  if (window.GramReachAndroid?.saveReceiptBase64) {
    try {
      const base64Html = btoa(unescape(encodeURIComponent(html)));
      const saved = window.GramReachAndroid.saveReceiptBase64(
        htmlFileName,
        'text/html',
        base64Html
      );
      if (saved) return true;
    } catch {
      // ignore
    }
  }

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = htmlFileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}
