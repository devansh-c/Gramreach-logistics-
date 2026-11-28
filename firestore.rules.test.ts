/**
 * Phase 0 Payload-First Security TDD Spec for GramReach Logistics Firestore Rules.
 * Verifies all "Dirty Dozen" attack payloads expect PERMISSION_DENIED.
 */

export interface SecurityAttackCase {
  id: string;
  name: string;
  actor: {
    uid: string | null;
    email?: string;
    emailVerified?: boolean;
    phoneNumber?: string;
  };
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  payload?: Record<string, unknown>;
  expectedOutcome: 'PERMISSION_DENIED';
  enforcingRule: string;
}

export const DIRTY_DOZEN_SECURITY_TESTS: SecurityAttackCase[] = [
  {
    id: 'DD-01',
    name: 'Identity Spoofing on Booking Create',
    actor: { uid: 'cust_alice', email: 'alice@example.com', emailVerified: true },
    operation: 'create',
    path: '/bookings/GRL-20261128-SPOOF1',
    payload: {
      bookingId: 'GRL-20261128-SPOOF1',
      awbNumber: 'GRL9999999991',
      idempotencyKey: 'idem_01',
      customerId: 'cust_bob',
      status: 'booking_confirmed',
    },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingRule: 'isValidBooking(incoming()) enforces incoming().customerId == request.auth.uid',
  },
  {
    id: 'DD-02',
    name: 'Role Self-Escalation on Customer Register',
    actor: { uid: 'cust_alice', email: 'alice@example.com', emailVerified: true },
    operation: 'create',
    path: '/customers/cust_alice',
    payload: {
      uid: 'cust_alice',
      fullName: 'Alice Sharma',
      mobile: '+919876543210',
      role: 'admin',
    },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingRule: "isValidCustomer(incoming()) restricts role == 'customer'",
  },
  {
    id: 'DD-03',
    name: 'Shadow Field Injection on Address',
    actor: { uid: 'cust_alice', email: 'alice@example.com', emailVerified: true },
    operation: 'create',
    path: '/addresses/addr_shadow_1',
    payload: {
      customerId: 'cust_alice',
      addressType: 'pickup',
      label: 'Home',
      isVerifiedByAdmin: true,
    },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingRule: 'isValidAddress(incoming()) enforces data.keys().hasOnly(...)',
  },
  {
    id: 'DD-04',
    name: 'Unauthorized Status Shortcutting by Customer',
    actor: { uid: 'cust_alice', email: 'alice@example.com', emailVerified: true },
    operation: 'update',
    path: '/bookings/GRL-20261128-000001',
    payload: { status: 'delivered' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingRule: "Customer update branch only permits transition to 'cancelled' before pickup",
  },
  {
    id: 'DD-05',
    name: 'Terminal State Mutation',
    actor: { uid: 'cust_alice', email: 'alice@example.com', emailVerified: true },
    operation: 'update',
    path: '/bookings/GRL-20261128-DELIVERED',
    payload: { status: 'cancelled' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingRule: "existing().status in ['booking_confirmed', 'pickup_assigned'] blocks terminal updates",
  },
  {
    id: 'DD-06',
    name: 'Cross-Customer PII Read',
    actor: { uid: 'cust_alice', email: 'alice@example.com', emailVerified: true },
    operation: 'get',
    path: '/customers/cust_bob',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingRule: 'customers/{customerId} get requires isOwner(customerId) || isAdmin()',
  },
  {
    id: 'DD-07',
    name: 'Blanket Query Scraping on Bookings',
    actor: { uid: 'cust_alice', email: 'alice@example.com', emailVerified: true },
    operation: 'list',
    path: '/bookings',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingRule: 'allow list requires resource.data.customerId == request.auth.uid',
  },
  {
    id: 'DD-08',
    name: 'Email Spoofing Admin Bypass',
    actor: { uid: 'attacker_1', email: 'shopykarttt@gmail.com', emailVerified: false },
    operation: 'create',
    path: '/shipping_rates/free_shipping',
    payload: { serviceCode: 'free', basePrice: 0 },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingRule: 'isAdmin() mandates request.auth.token.email_verified == true',
  },
  {
    id: 'DD-09',
    name: 'Resource Poisoning via Oversized Document ID',
    actor: { uid: 'cust_alice', email: 'alice@example.com', emailVerified: true },
    operation: 'create',
    path: `/addresses/${'a'.repeat(200)}`,
    payload: { customerId: 'cust_alice' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingRule: 'isValidId(addressId) enforces id.size() <= 128 and regex',
  },
  {
    id: 'DD-10',
    name: 'Value Poisoning on Whitelisted Customer Field',
    actor: { uid: 'cust_alice', email: 'alice@example.com', emailVerified: true },
    operation: 'update',
    path: '/customers/cust_alice',
    payload: { fullName: 'X'.repeat(500) },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingRule: 'isValidCustomer(incoming()) enforces fullName.size() <= 100 on update',
  },
  {
    id: 'DD-11',
    name: 'Timestamp Forgery on Support Ticket',
    actor: { uid: 'cust_alice', email: 'alice@example.com', emailVerified: true },
    operation: 'create',
    path: '/support_tickets/ticket_1',
    payload: {
      customerId: 'cust_alice',
      createdAt: '2020-01-01T00:00:00Z',
    },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingRule: 'incoming().createdAt == request.time enforces server timestamp',
  },
  {
    id: 'DD-12',
    name: 'Fake Live GPS Injection by Customer',
    actor: { uid: 'cust_alice', email: 'alice@example.com', emailVerified: true },
    operation: 'create',
    path: '/delivery_assignments/assign_fake',
    payload: {
      bookingId: 'GRL-20261128-000001',
      customerId: 'cust_alice',
      currentLat: 28.6139,
      currentLng: 77.209,
    },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingRule: 'delivery_assignments write restricted strictly to isAdmin() or assigned active employee',
  },
];
