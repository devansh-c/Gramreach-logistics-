import type { BookingRecord } from '../types/logistics';
import { formatInr, formatWeightKg } from './currency';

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

async function captureQrImage(awbNumber: string): Promise<HTMLImageElement | null> {
  try {
    const svgEl = document.querySelector<SVGSVGElement>(
      `svg[data-awb-qr="${CSS.escape(awbNumber)}"]`
    );
    if (!svgEl) return null;
    const serialized = new XMLSerializer().serializeToString(svgEl);
    const dataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(serialized)}`;
    return await loadImage(dataUrl);
  } catch {
    return null;
  }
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
    const height = 1480;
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

    // Outer Canvas Background
    ctx.fillStyle = '#F7F9F8';
    ctx.fillRect(0, 0, width, height);

    // Main Receipt Card
    const cardX = 48;
    const cardY = 48;
    const cardW = width - 96;
    const cardH = height - 96;
    ctx.fillStyle = '#FFFFFF';
    roundRectPath(ctx, cardX, cardY, cardW, cardH, 32);
    ctx.fill();
    ctx.strokeStyle = '#D9E5DE';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Header Banner
    ctx.save();
    roundRectPath(ctx, cardX, cardY, cardW, 210, 32);
    ctx.clip();
    ctx.fillStyle = '#064E3B';
    ctx.fillRect(cardX, cardY, cardW, 210);
    ctx.restore();
    // Square bottom corners of header
    ctx.fillStyle = '#064E3B';
    ctx.fillRect(cardX, cardY + 170, cardW, 40);

    // Load Official Logo & QR Code
    const [logoImg, qrImg] = await Promise.all([
      loadImage(`${window.location.origin}/assets/aistudio/WA_1795885522008_61f55a18.jpeg`),
      captureQrImage(booking.awbNumber),
    ]);

    // Logo Box
    ctx.fillStyle = '#FFFFFF';
    roundRectPath(ctx, cardX + 40, cardY + 46, 118, 118, 20);
    ctx.fill();
    if (logoImg) {
      ctx.drawImage(logoImg, cardX + 48, cardY + 54, 102, 102);
    }

    // Brand Title
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 36px system-ui, -apple-system, sans-serif';
    ctx.fillText('GRAMREACH LOGISTICS', cardX + 182, cardY + 98);
    ctx.fillStyle = '#A7F3D0';
    ctx.font = '600 20px system-ui, -apple-system, sans-serif';
    ctx.fillText('Connecting Roots to Reach · Customer Receipt', cardX + 182, cardY + 134);

    // Payment Status Badge inside Header
    const paidLabel =
      booking.paymentMethod === 'online' || booking.paymentStatus === 'paid'
        ? 'PAID ONLINE'
        : 'CASH ON DELIVERY';
    ctx.fillStyle = '#16A34A';
    roundRectPath(ctx, cardX + 182, cardY + 150, 224, 38, 10);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 18px system-ui, -apple-system, sans-serif';
    ctx.fillText(paidLabel, cardX + 198, cardY + 176);

    // AWB & QR Highlight Strip
    let y = cardY + 244;
    ctx.fillStyle = '#ECFDF5';
    roundRectPath(ctx, cardX + 40, y, cardW - 80, 172, 22);
    ctx.fill();
    ctx.strokeStyle = '#B7E4C7';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#2E5442';
    ctx.font = '700 18px system-ui, -apple-system, sans-serif';
    ctx.fillText('AWB / TRACKING NUMBER', cardX + 70, y + 48);

    ctx.fillStyle = '#064E3B';
    ctx.font = '800 40px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(booking.awbNumber, cardX + 70, y + 98);

    ctx.fillStyle = '#4A6156';
    ctx.font = '600 20px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(`Booking ID: ${booking.bookingId}`, cardX + 70, y + 138);

    if (qrImg) {
      ctx.fillStyle = '#FFFFFF';
      roundRectPath(ctx, cardX + cardW - 216, y + 18, 136, 136, 16);
      ctx.fill();
      ctx.drawImage(qrImg, cardX + cardW - 204, y + 30, 112, 112);
    }

    // Metadata Row (Date, Service, Est. Delivery)
    y += 206;
    const drawMetaCell = (label: string, val: string, x: number, rowY: number) => {
      ctx.fillStyle = '#6C8277';
      ctx.font = '700 16px system-ui, -apple-system, sans-serif';
      ctx.fillText(label.toUpperCase(), x, rowY);
      ctx.fillStyle = '#0F1F18';
      ctx.font = '700 22px system-ui, -apple-system, sans-serif';
      ctx.fillText(val, x, rowY + 32);
    };

    drawMetaCell('Booked On', bookedDate, cardX + 44, y);
    drawMetaCell('Service', booking.serviceName, cardX + 380, y);
    drawMetaCell('Est. Delivery', booking.estimatedDeliveryDate, cardX + 700, y);

    // Divider
    y += 64;
    ctx.strokeStyle = '#E2EAE5';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cardX + 40, y);
    ctx.lineTo(cardX + cardW - 40, y);
    ctx.stroke();

    // Sender & Receiver Columns
    y += 42;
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
      ctx.font = '700 17px system-ui, -apple-system, sans-serif';
      ctx.fillText(title.toUpperCase(), x, startY);

      ctx.fillStyle = '#0F1F18';
      ctx.font = '800 24px system-ui, -apple-system, sans-serif';
      ctx.fillText(addr.contactName, x, startY + 36);

      ctx.fillStyle = '#33463D';
      ctx.font = '500 20px system-ui, -apple-system, sans-serif';
      const fullAddr = `${addr.houseFlat}, ${addr.streetArea}, ${addr.city}, ${addr.state} - ${addr.pincode}`;
      const lines = wrapText(ctx, fullAddr, colW).slice(0, 4);
      let lineY = startY + 72;
      for (const line of lines) {
        ctx.fillText(line, x, lineY);
        lineY += 30;
      }

      ctx.fillStyle = '#064E3B';
      ctx.font = '600 20px ui-monospace, SFMono-Regular, monospace';
      ctx.fillText(`Phone: ${addr.mobile}`, x, lineY + 8);
    };

    drawAddressBlock('Sender / Pickup Address', booking.pickupAddress, leftX, y);
    drawAddressBlock('Receiver / Delivery Address', booking.deliveryAddress, rightX, y);

    // Divider
    y += 245;
    ctx.strokeStyle = '#E2EAE5';
    ctx.beginPath();
    ctx.moveTo(cardX + 40, y);
    ctx.lineTo(cardX + cardW - 40, y);
    ctx.stroke();

    // Parcel & Charge Breakdown
    y += 46;
    ctx.fillStyle = '#0F1F18';
    ctx.font = '800 24px system-ui, -apple-system, sans-serif';
    ctx.fillText('Parcel & Payment Breakdown', cardX + 44, y);

    y += 34;
    ctx.fillStyle = '#4A6156';
    ctx.font = '500 20px system-ui, -apple-system, sans-serif';
    const parcelMeta = `${booking.parcelSummary.parcelType} · ${booking.parcelSummary.packageCount} Package(s) · Weight: ${formatWeightKg(booking.parcelSummary.actualWeightKg)} KG${booking.parcelSummary.isFragile ? ' · Fragile' : ''}`;
    ctx.fillText(parcelMeta, cardX + 44, y);

    y += 48;
    const drawLineItem = (label: string, value: string, highlight = false) => {
      ctx.fillStyle = highlight ? '#15803D' : '#33463D';
      ctx.font = '500 22px system-ui, -apple-system, sans-serif';
      ctx.fillText(label, cardX + 44, y);
      ctx.textAlign = 'right';
      ctx.font = '700 22px ui-monospace, SFMono-Regular, monospace';
      ctx.fillText(value, cardX + cardW - 44, y);
      ctx.textAlign = 'left';

      y += 20;
      ctx.strokeStyle = '#F1F5F3';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(cardX + 44, y);
      ctx.lineTo(cardX + cardW - 44, y);
      ctx.stroke();
      y += 38;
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
    roundRectPath(ctx, cardX + 40, y + 6, cardW - 80, 88, 20);
    ctx.fill();

    ctx.fillStyle = '#D1FAE5';
    ctx.font = '700 20px system-ui, -apple-system, sans-serif';
    ctx.fillText(
      `TOTAL AMOUNT (${booking.paymentMethod.toUpperCase()} · ${booking.paymentStatus.replace('_', ' ').toUpperCase()})`,
      cardX + 68,
      y + 58
    );
    ctx.textAlign = 'right';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 34px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(formatInr(booking.pricing.totalAmount), cardX + cardW - 68, y + 60);
    ctx.textAlign = 'left';

    // Footer
    const footerY = cardY + cardH - 36;
    ctx.fillStyle = '#6C8277';
    ctx.font = '600 18px system-ui, -apple-system, sans-serif';
    ctx.fillText('Thank you for shipping with GramReach Logistics.', cardX + 44, footerY);
    ctx.textAlign = 'right';
    ctx.fillText('Your Parcel, Our Responsibility.', cardX + cardW - 44, footerY);
    ctx.textAlign = 'left';

    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

function buildHtmlReceipt(booking: BookingRecord): string {
  const bookedDate = booking.createdAt?.toDate
    ? booking.createdAt.toDate().toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : new Date().toLocaleString('en-IN');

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
          <div class="tag">Connecting Roots to Reach · Your Parcel, Our Responsibility.</div>
        </div>
      </div>
      <div class="awb">
        <div style="font-size:11px;opacity:0.8">AWB / TRACKING NO.</div>
        <div class="awb-val">${escapeHtml(booking.awbNumber)}</div>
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
      <span>GramReach Logistics Customer Receipt</span>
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
  const html = buildHtmlReceipt(booking);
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
