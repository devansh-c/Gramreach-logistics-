export interface TariffService {
  serviceCode: string;
  serviceName: string;
  tagline: string;
  description: string;
  basePrice: number;
  perKgRate: number;
  perKmRate: number;
  volumetricDivisor: number;
  minWeightKg: number;
  maxWeightKg: number;
  gstPercent: number;
  codAvailable: boolean;
  codFeeFlat: number;
  codFeePercent: number;
  freePickupAvailable: boolean;
  estimatedDaysMin: number;
  estimatedDaysMax: number;
  isActive: boolean;
  displayOrder: number;
}

export interface PinRegionInfo {
  pincode: string;
  city: string;
  state: string;
  zone: 'metro' | 'tier1' | 'tier2' | 'rural' | 'remote';
  pickupAvailable: boolean;
  freeDoorstepPickup: boolean;
  deliveryAvailable: boolean;
  codAllowed: boolean;
  maxCodAmount: number;
  branchId: string;
  branchName: string;
  lat: number;
  lng: number;
}

const envRatePerKg =
  typeof process !== 'undefined' && process?.env?.RATE_PER_KG
    ? Number(process.env.RATE_PER_KG)
    : NaN;

export const DEFAULT_RATE_PER_KG =
  Number.isFinite(envRatePerKg) && envRatePerKg > 0 ? envRatePerKg : 20;

export const DEFAULT_SHIPPING_RATES: TariffService[] = [
  {
    serviceCode: 'courier_standard',
    serviceName: 'Courier Service',
    tagline: 'Send parcels anywhere in India at ₹20/KG',
    description: 'Reliable pan-India door-to-door courier billed strictly at ₹20 per KG with zero hidden fees.',
    basePrice: 0,
    perKgRate: DEFAULT_RATE_PER_KG,
    perKmRate: 0,
    volumetricDivisor: 5000,
    minWeightKg: 0.01,
    maxWeightKg: 5000,
    gstPercent: 0,
    codAvailable: true,
    codFeeFlat: 0,
    codFeePercent: 0,
    freePickupAvailable: true,
    estimatedDaysMin: 3,
    estimatedDaysMax: 5,
    isActive: true,
    displayOrder: 1,
  },
  {
    serviceCode: 'courier_express',
    serviceName: 'Free Doorstep Pickup',
    tagline: 'Home collection where available · ₹20/KG',
    description: 'Schedule a convenient pickup slot from home with transparent ₹20 per KG delivery pricing.',
    basePrice: 0,
    perKgRate: DEFAULT_RATE_PER_KG,
    perKmRate: 0,
    volumetricDivisor: 5000,
    minWeightKg: 0.01,
    maxWeightKg: 5000,
    gstPercent: 0,
    codAvailable: true,
    codFeeFlat: 0,
    codFeePercent: 0,
    freePickupAvailable: true,
    estimatedDaysMin: 2,
    estimatedDaysMax: 4,
    isActive: true,
    displayOrder: 2,
  },
  {
    serviceCode: 'local_delivery',
    serviceName: 'Local Delivery',
    tagline: 'Same-city & nearby town delivery · ₹20/KG',
    description: 'Rapid intracity and district parcel delivery at the same flat ₹20 per KG rate.',
    basePrice: 0,
    perKgRate: DEFAULT_RATE_PER_KG,
    perKmRate: 0,
    volumetricDivisor: 5000,
    minWeightKg: 0.01,
    maxWeightKg: 5000,
    gstPercent: 0,
    codAvailable: true,
    codFeeFlat: 0,
    codFeePercent: 0,
    freePickupAvailable: true,
    estimatedDaysMin: 0,
    estimatedDaysMax: 1,
    isActive: true,
    displayOrder: 3,
  },
  {
    serviceCode: 'surface_heavy',
    serviceName: 'Heavy Parcel Cargo',
    tagline: 'Multi-box & heavy shipments · ₹20/KG',
    description: 'Simple flat ₹20 per KG pricing for heavy boxes with no distance or volumetric surcharges.',
    basePrice: 0,
    perKgRate: DEFAULT_RATE_PER_KG,
    perKmRate: 0,
    volumetricDivisor: 5000,
    minWeightKg: 0.01,
    maxWeightKg: 5000,
    gstPercent: 0,
    codAvailable: true,
    codFeeFlat: 0,
    codFeePercent: 0,
    freePickupAvailable: true,
    estimatedDaysMin: 4,
    estimatedDaysMax: 7,
    isActive: true,
    displayOrder: 4,
  },
];

// Postal prefix directory for accurate Indian PIN code resolution
interface PrefixEntry {
  city: string;
  state: string;
  zone: 'metro' | 'tier1' | 'tier2' | 'rural' | 'remote';
  lat: number;
  lng: number;
  branchId: string;
  branchName: string;
}

const PIN_PREFIX_MAP: Record<string, PrefixEntry> = {
  '11': { city: 'New Delhi', state: 'Delhi', zone: 'metro', lat: 28.6139, lng: 77.209, branchId: 'BR-DEL-01', branchName: 'Delhi Central Hub' },
  '12': { city: 'Gurugram', state: 'Haryana', zone: 'metro', lat: 28.4595, lng: 77.0266, branchId: 'BR-GGN-01', branchName: 'Gurugram Logistics Hub' },
  '13': { city: 'Karnal', state: 'Haryana', zone: 'tier2', lat: 29.6857, lng: 76.9905, branchId: 'BR-HRY-02', branchName: 'Karnal Regional Hub' },
  '14': { city: 'Ludhiana', state: 'Punjab', zone: 'tier1', lat: 30.901, lng: 75.8573, branchId: 'BR-PB-01', branchName: 'Ludhiana Gateway Hub' },
  '15': { city: 'Bathinda', state: 'Punjab', zone: 'tier2', lat: 30.211, lng: 74.9455, branchId: 'BR-PB-02', branchName: 'Bathinda Dispatch Center' },
  '16': { city: 'Chandigarh', state: 'Chandigarh', zone: 'tier1', lat: 30.7333, lng: 76.7794, branchId: 'BR-CHD-01', branchName: 'Chandigarh Tri-City Hub' },
  '17': { city: 'Shimla', state: 'Himachal Pradesh', zone: 'remote', lat: 31.1048, lng: 77.1734, branchId: 'BR-HP-01', branchName: 'Shimla Hill Branch' },
  '18': { city: 'Jammu', state: 'Jammu & Kashmir', zone: 'tier2', lat: 32.7266, lng: 74.857, branchId: 'BR-JK-01', branchName: 'Jammu Regional Hub' },
  '19': { city: 'Srinagar', state: 'Jammu & Kashmir', zone: 'remote', lat: 34.0837, lng: 74.7973, branchId: 'BR-JK-02', branchName: 'Srinagar Valley Hub' },
  '20': { city: 'Noida', state: 'Uttar Pradesh', zone: 'metro', lat: 28.5355, lng: 77.391, branchId: 'BR-NOI-01', branchName: 'Noida NCR Hub' },
  '21': { city: 'Prayagraj', state: 'Uttar Pradesh', zone: 'tier2', lat: 25.4358, lng: 81.8463, branchId: 'BR-UP-03', branchName: 'Prayagraj Sorting Hub' },
  '22': { city: 'Lucknow', state: 'Uttar Pradesh', zone: 'tier1', lat: 26.8467, lng: 80.9462, branchId: 'BR-LKO-01', branchName: 'Lucknow Central Hub' },
  '23': { city: 'Varanasi', state: 'Uttar Pradesh', zone: 'tier2', lat: 25.3176, lng: 82.9739, branchId: 'BR-UP-04', branchName: 'Varanasi East Hub' },
  '24': { city: 'Bareilly', state: 'Uttar Pradesh', zone: 'tier2', lat: 28.367, lng: 79.4304, branchId: 'BR-UP-05', branchName: 'Bareilly Hub' },
  '25': { city: 'Meerut', state: 'Uttar Pradesh', zone: 'tier2', lat: 28.9845, lng: 77.7064, branchId: 'BR-UP-06', branchName: 'Meerut Branch' },
  '26': { city: 'Dehradun', state: 'Uttarakhand', zone: 'tier1', lat: 30.3165, lng: 78.0322, branchId: 'BR-UK-01', branchName: 'Dehradun Hub' },
  '27': { city: 'Gorakhpur', state: 'Uttar Pradesh', zone: 'rural', lat: 26.7606, lng: 83.3732, branchId: 'BR-UP-07', branchName: 'Gorakhpur GramReach Center' },
  '28': { city: 'Agra', state: 'Uttar Pradesh', zone: 'tier1', lat: 27.1767, lng: 78.0081, branchId: 'BR-AGR-01', branchName: 'Agra Express Hub' },
  '30': { city: 'Jaipur', state: 'Rajasthan', zone: 'tier1', lat: 26.9124, lng: 75.7873, branchId: 'BR-JAI-01', branchName: 'Jaipur Gateway Hub' },
  '31': { city: 'Udaipur', state: 'Rajasthan', zone: 'tier2', lat: 24.5854, lng: 73.7125, branchId: 'BR-RJ-02', branchName: 'Udaipur Hub' },
  '32': { city: 'Kota', state: 'Rajasthan', zone: 'tier2', lat: 25.2138, lng: 75.8648, branchId: 'BR-RJ-03', branchName: 'Kota Sorting Center' },
  '33': { city: 'Bikaner', state: 'Rajasthan', zone: 'rural', lat: 28.0229, lng: 73.3119, branchId: 'BR-RJ-04', branchName: 'Bikaner GramReach Hub' },
  '34': { city: 'Jodhpur', state: 'Rajasthan', zone: 'tier2', lat: 26.2389, lng: 73.0243, branchId: 'BR-RJ-05', branchName: 'Jodhpur West Hub' },
  '36': { city: 'Rajkot', state: 'Gujarat', zone: 'tier2', lat: 22.3039, lng: 70.8022, branchId: 'BR-GJ-02', branchName: 'Rajkot Hub' },
  '37': { city: 'Bhuj', state: 'Gujarat', zone: 'rural', lat: 23.242, lng: 69.6669, branchId: 'BR-GJ-03', branchName: 'Kutch Dispatch Center' },
  '38': { city: 'Ahmedabad', state: 'Gujarat', zone: 'metro', lat: 23.0225, lng: 72.5714, branchId: 'BR-AMD-01', branchName: 'Ahmedabad Mega Hub' },
  '39': { city: 'Surat', state: 'Gujarat', zone: 'tier1', lat: 21.1702, lng: 72.8311, branchId: 'BR-SRT-01', branchName: 'Surat Textile Corridor Hub' },
  '40': { city: 'Mumbai', state: 'Maharashtra', zone: 'metro', lat: 19.076, lng: 72.8777, branchId: 'BR-BOM-01', branchName: 'Mumbai Western Hub' },
  '41': { city: 'Pune', state: 'Maharashtra', zone: 'metro', lat: 18.5204, lng: 73.8567, branchId: 'BR-PNQ-01', branchName: 'Pune Logistics Hub' },
  '42': { city: 'Nashik', state: 'Maharashtra', zone: 'tier2', lat: 19.9975, lng: 73.7898, branchId: 'BR-MH-03', branchName: 'Nashik Regional Hub' },
  '43': { city: 'Chhatrapati Sambhajinagar', state: 'Maharashtra', zone: 'tier2', lat: 19.8762, lng: 75.3433, branchId: 'BR-MH-04', branchName: 'Marathwada Hub' },
  '44': { city: 'Nagpur', state: 'Maharashtra', zone: 'tier1', lat: 21.1458, lng: 79.0882, branchId: 'BR-NAG-01', branchName: 'Nagpur Zero-Mile Hub' },
  '45': { city: 'Indore', state: 'Madhya Pradesh', zone: 'tier1', lat: 22.7196, lng: 75.8577, branchId: 'BR-IND-01', branchName: 'Indore Central Hub' },
  '46': { city: 'Bhopal', state: 'Madhya Pradesh', zone: 'tier1', lat: 23.2599, lng: 77.4126, branchId: 'BR-BHO-01', branchName: 'Bhopal Hub' },
  '47': { city: 'Gwalior', state: 'Madhya Pradesh', zone: 'tier2', lat: 26.2183, lng: 78.1828, branchId: 'BR-MP-03', branchName: 'Gwalior Dispatch Hub' },
  '48': { city: 'Jabalpur', state: 'Madhya Pradesh', zone: 'tier2', lat: 23.1815, lng: 79.9864, branchId: 'BR-MP-04', branchName: 'Jabalpur Hub' },
  '49': { city: 'Raipur', state: 'Chhattisgarh', zone: 'tier1', lat: 21.2514, lng: 81.6296, branchId: 'BR-CG-01', branchName: 'Raipur Gateway Hub' },
  '50': { city: 'Hyderabad', state: 'Telangana', zone: 'metro', lat: 17.385, lng: 78.4867, branchId: 'BR-HYD-01', branchName: 'Hyderabad South Hub' },
  '51': { city: 'Tirupati', state: 'Andhra Pradesh', zone: 'tier2', lat: 13.6288, lng: 79.4192, branchId: 'BR-AP-02', branchName: 'Tirupati Hub' },
  '52': { city: 'Vijayawada', state: 'Andhra Pradesh', zone: 'tier1', lat: 16.5062, lng: 80.648, branchId: 'BR-AP-01', branchName: 'Vijayawada Express Hub' },
  '53': { city: 'Visakhapatnam', state: 'Andhra Pradesh', zone: 'tier1', lat: 17.6868, lng: 83.2185, branchId: 'BR-VTZ-01', branchName: 'Vizag Coastal Hub' },
  '56': { city: 'Bengaluru', state: 'Karnataka', zone: 'metro', lat: 12.9716, lng: 77.5946, branchId: 'BR-BLR-01', branchName: 'Bengaluru Tech Hub' },
  '57': { city: 'Mysuru', state: 'Karnataka', zone: 'tier2', lat: 12.2958, lng: 76.6394, branchId: 'BR-KA-02', branchName: 'Mysuru Regional Hub' },
  '58': { city: 'Hubballi', state: 'Karnataka', zone: 'tier2', lat: 15.3647, lng: 75.124, branchId: 'BR-KA-03', branchName: 'Hubballi North Karnataka Hub' },
  '59': { city: 'Belagavi', state: 'Karnataka', zone: 'rural', lat: 15.8497, lng: 74.4977, branchId: 'BR-KA-04', branchName: 'Belagavi GramReach Hub' },
  '60': { city: 'Chennai', state: 'Tamil Nadu', zone: 'metro', lat: 13.0827, lng: 80.2707, branchId: 'BR-MAA-01', branchName: 'Chennai Southern Hub' },
  '62': { city: 'Madurai', state: 'Tamil Nadu', zone: 'tier2', lat: 9.9252, lng: 78.1198, branchId: 'BR-TN-02', branchName: 'Madurai Hub' },
  '63': { city: 'Salem', state: 'Tamil Nadu', zone: 'tier2', lat: 11.6643, lng: 78.146, branchId: 'BR-TN-03', branchName: 'Salem Sorting Center' },
  '64': { city: 'Coimbatore', state: 'Tamil Nadu', zone: 'tier1', lat: 11.0168, lng: 76.9558, branchId: 'BR-CJB-01', branchName: 'Coimbatore Hub' },
  '67': { city: 'Kozhikode', state: 'Kerala', zone: 'tier2', lat: 11.2588, lng: 75.7804, branchId: 'BR-KL-02', branchName: 'Kozhikode Malabar Hub' },
  '68': { city: 'Kochi', state: 'Kerala', zone: 'tier1', lat: 9.9312, lng: 76.2673, branchId: 'BR-COK-01', branchName: 'Kochi Gateway Hub' },
  '69': { city: 'Thiruvananthapuram', state: 'Kerala', zone: 'tier1', lat: 8.5241, lng: 76.9366, branchId: 'BR-TRV-01', branchName: 'Trivandrum Hub' },
  '70': { city: 'Kolkata', state: 'West Bengal', zone: 'metro', lat: 22.5726, lng: 88.3639, branchId: 'BR-CCU-01', branchName: 'Kolkata Eastern Hub' },
  '71': { city: 'Howrah', state: 'West Bengal', zone: 'tier1', lat: 22.5958, lng: 88.2636, branchId: 'BR-WB-02', branchName: 'Howrah Freight Hub' },
  '72': { city: 'Kharagpur', state: 'West Bengal', zone: 'rural', lat: 22.346, lng: 87.232, branchId: 'BR-WB-03', branchName: 'Medinipur GramReach Center' },
  '73': { city: 'Siliguri', state: 'West Bengal', zone: 'tier2', lat: 26.7271, lng: 88.3953, branchId: 'BR-WB-04', branchName: 'Siliguri North-East Gateway' },
  '74': { city: 'Krishnanagar', state: 'West Bengal', zone: 'rural', lat: 23.4013, lng: 88.5016, branchId: 'BR-WB-05', branchName: 'Nadia GramReach Hub' },
  '75': { city: 'Bhubaneswar', state: 'Odisha', zone: 'tier1', lat: 20.2961, lng: 85.8245, branchId: 'BR-BBI-01', branchName: 'Bhubaneswar Hub' },
  '76': { city: 'Rourkela', state: 'Odisha', zone: 'tier2', lat: 22.2604, lng: 84.8536, branchId: 'BR-OD-02', branchName: 'Rourkela Branch' },
  '78': { city: 'Guwahati', state: 'Assam', zone: 'tier1', lat: 26.1445, lng: 91.7362, branchId: 'BR-GAU-01', branchName: 'Guwahati North-East Hub' },
  '79': { city: 'Shillong', state: 'Meghalaya', zone: 'remote', lat: 25.5788, lng: 91.8933, branchId: 'BR-NE-02', branchName: 'Shillong Regional Branch' },
  '80': { city: 'Patna', state: 'Bihar', zone: 'tier1', lat: 25.5941, lng: 85.1376, branchId: 'BR-PAT-01', branchName: 'Patna Central Hub' },
  '81': { city: 'Bhagalpur', state: 'Bihar', zone: 'rural', lat: 25.2425, lng: 86.9842, branchId: 'BR-BR-02', branchName: 'Bhagalpur GramReach Center' },
  '82': { city: 'Gaya', state: 'Bihar', zone: 'tier2', lat: 24.7914, lng: 85.0002, branchId: 'BR-BR-03', branchName: 'Gaya Hub' },
  '83': { city: 'Ranchi', state: 'Jharkhand', zone: 'tier1', lat: 23.3441, lng: 85.3096, branchId: 'BR-IXR-01', branchName: 'Ranchi Hub' },
  '84': { city: 'Muzaffarpur', state: 'Bihar', zone: 'rural', lat: 26.1209, lng: 85.3647, branchId: 'BR-BR-04', branchName: 'Muzaffarpur GramReach Hub' },
  '85': { city: 'Purnia', state: 'Bihar', zone: 'rural', lat: 25.7771, lng: 87.4753, branchId: 'BR-BR-05', branchName: 'Purnia Branch' },
};

const ZONE_FIRST_DIGIT_FALLBACK: Record<string, PrefixEntry> = {
  '1': { city: 'North India Region', state: 'Delhi / Punjab / Haryana', zone: 'tier2', lat: 29.0, lng: 76.8, branchId: 'BR-DEL-01', branchName: 'North Regional Hub' },
  '2': { city: 'Central-North Region', state: 'Uttar Pradesh / Uttarakhand', zone: 'tier2', lat: 27.2, lng: 80.5, branchId: 'BR-LKO-01', branchName: 'Lucknow Regional Hub' },
  '3': { city: 'West-North Region', state: 'Rajasthan / Gujarat', zone: 'tier2', lat: 24.5, lng: 73.5, branchId: 'BR-AMD-01', branchName: 'West Regional Hub' },
  '4': { city: 'West-Central Region', state: 'Maharashtra / Madhya Pradesh', zone: 'tier2', lat: 20.5, lng: 76.0, branchId: 'BR-BOM-01', branchName: 'West-Central Hub' },
  '5': { city: 'South-Central Region', state: 'Telangana / Andhra / Karnataka', zone: 'tier2', lat: 15.8, lng: 78.0, branchId: 'BR-HYD-01', branchName: 'South-Central Hub' },
  '6': { city: 'Deep South Region', state: 'Tamil Nadu / Kerala', zone: 'tier2', lat: 11.1, lng: 77.6, branchId: 'BR-MAA-01', branchName: 'South Regional Hub' },
  '7': { city: 'East & North-East Region', state: 'West Bengal / Odisha / Assam', zone: 'rural', lat: 22.8, lng: 87.8, branchId: 'BR-CCU-01', branchName: 'Eastern Regional Hub' },
  '8': { city: 'Bihar & Jharkhand Region', state: 'Bihar / Jharkhand', zone: 'rural', lat: 25.0, lng: 85.4, branchId: 'BR-PAT-01', branchName: 'Patna Regional Hub' },
};

export function isValidIndianPincode(pincode: string): boolean {
  return /^[1-9][0-9]{5}$/.test(pincode.trim());
}

export function resolvePincodeServiceability(pincode: string): PinRegionInfo | null {
  const clean = pincode.trim();
  if (!isValidIndianPincode(clean)) return null;

  const prefix2 = clean.slice(0, 2);
  const firstDigit = clean.slice(0, 1);
  const base = PIN_PREFIX_MAP[prefix2] || ZONE_FIRST_DIGIT_FALLBACK[firstDigit];
  if (!base) return null;

  // Deterministic micro-offset inside the postal zone for map display accuracy
  const subCode = parseInt(clean.slice(2, 6), 10);
  const latOffset = ((subCode % 100) - 50) * 0.0018;
  const lngOffset = (((Math.floor(subCode / 100)) % 100) - 50) * 0.0018;

  const isRemote = base.zone === 'remote';
  const freeDoorstepPickup = base.zone === 'metro' || base.zone === 'tier1' || base.zone === 'tier2';

  return {
    pincode: clean,
    city: base.city,
    state: base.state,
    zone: base.zone,
    pickupAvailable: true,
    freeDoorstepPickup,
    deliveryAvailable: true,
    codAllowed: !isRemote,
    maxCodAmount: isRemote ? 0 : base.zone === 'rural' ? 10000 : 25000,
    branchId: base.branchId,
    branchName: base.branchName,
    lat: Number((base.lat + latOffset).toFixed(5)),
    lng: Number((base.lng + lngOffset).toFixed(5)),
  };
}

export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  // Road distance factor ~1.22x straight-line distance
  return Math.max(8, Math.round(R * c * 1.22));
}

export interface RateCalculationInput {
  pickupPincode: string;
  deliveryPincode: string;
  actualWeightKg: number;
  lengthCm: number;
  widthCm: number;
  heightCm: number;
  packageCount: number;
  isFragile: boolean;
  declaredValue?: number;
  paymentMethod?: 'online' | 'cod';
  serviceCode?: string;
}

export interface CalculatedServiceQuote {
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
  pickupRegion: PinRegionInfo;
  deliveryRegion: PinRegionInfo;
}

function addDaysFormatted(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + Math.max(1, days));
  return d.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function calculateShippingQuotes(
  input: RateCalculationInput,
  customRates?: TariffService[]
): { quotes: CalculatedServiceQuote[]; pickupRegion: PinRegionInfo; deliveryRegion: PinRegionInfo; distanceKm: number } {
  const pickupRegion = resolvePincodeServiceability(input.pickupPincode);
  const deliveryRegion = resolvePincodeServiceability(input.deliveryPincode);

  if (!pickupRegion) {
    throw new Error('Invalid or unserviceable pickup PIN code. Please enter a valid 6-digit Indian PIN code.');
  }
  if (!deliveryRegion) {
    throw new Error('Invalid or unserviceable delivery PIN code. Please enter a valid 6-digit Indian PIN code.');
  }

  const sameCityOrPrefix = input.pickupPincode.slice(0, 3) === input.deliveryPincode.slice(0, 3);
  const distanceKm = sameCityOrPrefix
    ? Math.max(8, Math.min(45, haversineDistanceKm(pickupRegion.lat, pickupRegion.lng, deliveryRegion.lat, deliveryRegion.lng)))
    : haversineDistanceKm(pickupRegion.lat, pickupRegion.lng, deliveryRegion.lat, deliveryRegion.lng);

  const rates = (customRates && customRates.length > 0 ? customRates : DEFAULT_SHIPPING_RATES)
    .filter((r) => r.isActive)
    .sort((a, b) => a.displayOrder - b.displayOrder);

  const packageCount = Math.max(1, Math.min(50, Math.floor(input.packageCount || 1)));
  const actualWeightKg = Math.round(Math.max(0.01, input.actualWeightKg) * 100) / 100;
  const lengthCm = Math.max(1, input.lengthCm);
  const widthCm = Math.max(1, input.widthCm);
  const heightCm = Math.max(1, input.heightCm);

  const quotes: CalculatedServiceQuote[] = rates.map((rate) => {
    const singleBoxVolumetric = (lengthCm * widthCm * heightCm) / rate.volumetricDivisor;
    const volumetricWeightKg = Number((singleBoxVolumetric * packageCount).toFixed(2));

    // Strict flat ₹20/KG billing: use actual parcel weight only (no volumetric or distance charges)
    const chargeableWeightKg = actualWeightKg;
    const ratePerKg = rate.perKgRate > 0 ? rate.perKgRate : DEFAULT_RATE_PER_KG;

    let available = true;
    let unavailableReason: string | undefined;

    if (rate.serviceCode === 'local_delivery' && distanceKm > 65) {
      available = false;
      unavailableReason = `Local Delivery is available up to 65 km (route is ~${distanceKm} km).`;
    } else if (chargeableWeightKg > rate.maxWeightKg) {
      available = false;
      unavailableReason = `Maximum parcel weight for ${rate.serviceName} is ${rate.maxWeightKg} kg.`;
    }

    const weightCharge = Math.round(chargeableWeightKg * ratePerKg * 100) / 100;
    const baseShippingPrice = 0;
    const distanceCharge = 0;
    const fragileCharge = 0;
    const freeDoorstepPickup = pickupRegion.freeDoorstepPickup && rate.freePickupAvailable;
    const doorstepPickupCharge = 0;

    const subtotal = weightCharge;
    const gstAmount = 0;
    const totalOnline = weightCharge;

    const maxCodAmount = Math.min(pickupRegion.maxCodAmount, deliveryRegion.maxCodAmount);
    const codAllowed =
      available &&
      rate.codAvailable &&
      pickupRegion.codAllowed &&
      deliveryRegion.codAllowed &&
      totalOnline <= maxCodAmount;

    const codCharge = 0;
    const totalCod = weightCharge;

    const distanceDaysBump = distanceKm > 1200 ? 2 : distanceKm > 500 ? 1 : 0;
    const remoteBump = pickupRegion.zone === 'remote' || deliveryRegion.zone === 'remote' ? 2 : 0;
    const estimatedDaysMin = rate.serviceCode === 'local_delivery' ? 0 : rate.estimatedDaysMin + Math.floor(distanceDaysBump / 2) + remoteBump;
    const estimatedDaysMax = rate.serviceCode === 'local_delivery' ? 1 : rate.estimatedDaysMax + distanceDaysBump + remoteBump;

    const totalPayable = weightCharge;

    return {
      serviceCode: rate.serviceCode,
      serviceName: rate.serviceName,
      tagline: rate.tagline,
      description: rate.description,
      available,
      unavailableReason,
      ratePerKg,
      distanceKm,
      actualWeightKg,
      volumetricWeightKg,
      chargeableWeightKg,
      baseShippingPrice,
      weightCharge,
      distanceCharge,
      fragileCharge,
      doorstepPickupCharge,
      freeDoorstepPickup,
      subtotal,
      gstPercent: 0,
      gstAmount,
      codAllowed,
      codCharge,
      maxCodAmount,
      totalOnline,
      totalCod,
      totalPayable,
      estimatedDaysMin,
      estimatedDaysMax,
      estimatedDeliveryDate: addDaysFormatted(estimatedDaysMax),
      pickupRegion,
      deliveryRegion,
    };
  });

  return { quotes, pickupRegion, deliveryRegion, distanceKm };
}

export const PUBLIC_SUPPORT_CONFIG = {
  supportPhone: '+91 1800-202-4726',
  supportPhoneRaw: '+9118002024726',
  whatsappNumber: '919876543210',
  supportEmail: 'care@gramreachlogistics.in',
  workingHours: 'Mon – Sun, 7:00 AM to 10:00 PM IST',
  pickupTimeSlots: [
    { id: 'slot_morning', label: '09:00 AM – 12:00 PM', tag: 'Morning' },
    { id: 'slot_midday', label: '12:00 PM – 03:00 PM', tag: 'Afternoon' },
    { id: 'slot_evening', label: '03:00 PM – 06:00 PM', tag: 'Evening' },
    { id: 'slot_late', label: '06:00 PM – 08:30 PM', tag: 'Late Evening' },
  ],
  faqs: [
    {
      q: 'How is the shipping charge calculated?',
      a: `GramReach Logistics charges a simple flat rate of ₹${DEFAULT_RATE_PER_KG} per KG (Total Delivery Charge = Parcel Weight in KG × ₹${DEFAULT_RATE_PER_KG}). There are no distance-based surcharges, volumetric weight charges, or hidden fees.`,
    },
    {
      q: 'Where is Free Doorstep Pickup available?',
      a: 'Free doorstep pickup is available across all Metro, Tier-1, and Tier-2 PIN codes served by GramReach Logistics branches. Enter your 6-digit pickup PIN in Step 1 to verify instantly.',
    },
    {
      q: 'When is Cash on Delivery (COD) enabled?',
      a: 'COD is available for Courier Service, Express Air, and Local Delivery when both pickup and delivery PIN codes support COD and the total order falls within the regional COD limit.',
    },
    {
      q: 'When will live GPS tracking appear for my parcel?',
      a: 'Live GPS tracking activates automatically once a GramReach delivery executive is assigned and begins your pickup or final-mile delivery trip. We never display simulated locations.',
    },
    {
      q: 'Can I cancel a booking after confirming?',
      a: 'Yes, you can cancel directly from My Bookings at any time before the parcel is picked up by our executive.',
    },
  ],
};
