import type { BookingRecord } from '../types/logistics';
import { formatInr } from './currency';

function escapeHtml(text: string | number | undefined | null): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function downloadBookingReceipt(booking: BookingRecord): void {
  const bookedDate = booking.createdAt?.toDate
    ? booking.createdAt.toDate().toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : new Date().toLocaleString('en-IN');

  const html = `<!doctype html>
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
        ${booking.pricing.baseShippingPrice > 0 ? `<tr><td>Base Shipping Charge</td><td class="amt">${escapeHtml(formatInr(booking.pricing.baseShippingPrice))}</td></tr>` : ''}
        ${booking.pricing.distanceCharge > 0 ? `<tr><td>Distance Charge (${escapeHtml(booking.pricing.distanceKm)} km)</td><td class="amt">${escapeHtml(formatInr(booking.pricing.distanceCharge))}</td></tr>` : ''}
        ${booking.pricing.fragileCharge > 0 ? `<tr><td>Fragile Handling</td><td class="amt">${escapeHtml(formatInr(booking.pricing.fragileCharge))}</td></tr>` : ''}
        <tr><td>Doorstep Pickup</td><td class="amt">${booking.pricing.freeDoorstepPickup || booking.pricing.doorstepPickupCharge === 0 ? 'FREE' : escapeHtml(formatInr(booking.pricing.doorstepPickupCharge))}</td></tr>
        ${booking.pricing.gstAmount > 0 ? `<tr><td>GST (${escapeHtml(booking.pricing.gstPercent)}%)</td><td class="amt">${escapeHtml(formatInr(booking.pricing.gstAmount))}</td></tr>` : ''}
        ${booking.pricing.codCharge > 0 ? `<tr><td>COD Handling Fee</td><td class="amt">${escapeHtml(formatInr(booking.pricing.codCharge))}</td></tr>` : ''}
        <tr class="total"><td>Total (${escapeHtml(booking.paymentMethod.toUpperCase())} — ${escapeHtml(booking.paymentStatus.replace('_', ' ').toUpperCase())})</td><td class="amt">${escapeHtml(formatInr(booking.pricing.totalAmount))}</td></tr>
      </table>
    </div>
    <div class="footer">
      <span>Pickup Schedule: ${escapeHtml(booking.pickupSchedule.scheduledDate)} (${escapeHtml(booking.pickupSchedule.timeSlot)})</span>
      <span>GramReach Logistics Customer Receipt</span>
    </div>
  </div>
</body>
</html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `GramReach-Receipt-${booking.awbNumber}.html`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
