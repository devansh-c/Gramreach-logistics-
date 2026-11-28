# GramReach Logistics — Security Specification (Phase 0 TDD)

## 1. Data Invariants

1. **Customer Profile Isolation**: A document in `/customers/{customerId}` can only be read, created, or updated when `customerId == request.auth.uid` (or by a verified Admin). Customers cannot escalate their `role` field beyond `'customer'`.
2. **Ownership Binding**: Every customer-owned record in `/addresses`, `/parcels`, `/bookings`, `/shipment_tracking`, `/pickup_requests`, `/payments`, `/notifications`, and `/support_tickets` MUST carry `customerId == request.auth.uid` on creation, and `customerId` is immutable on update.
3. **No Unauthorized Shipment Status Manipulation**: Customers can ONLY create bookings with initial status `'booking_confirmed'` and can ONLY transition their own booking to `'cancelled'` while it is still `'booking_confirmed'` or `'pickup_assigned'`. Customers can NEVER set `'parcel_picked_up'`, `'in_transit'`, `'out_for_delivery'`, or `'delivered'`.
4. **Terminal State Locking**: Once a booking reaches `'delivered'` or `'cancelled'`, or a support ticket reaches `'closed'`, non-admin updates are permanently rejected.
5. **No Fake Payment Status**: On creation, if `paymentMethod == 'cod'`, `paymentStatus` MUST be `'cod_pending'`. Customers cannot mutate `paymentStatus` or `verifiedServerSide` on `/payments` after creation.
6. **Employee & Live GPS Integrity**: Only verified Admins or the assigned Delivery Employee (`/employees/{uid}`) can write `/delivery_assignments` or push live GPS coordinates into `/shipment_tracking`.
7. **Admin-Only Configuration**: `/shipping_rates`, `/service_areas`, `/branches`, `/employees`, `/admins`, and `/app_config` are strictly read-only (or admin-only for `/employees` and `/admins`) for customers.
8. **Temporal & Volumetric Integrity**: Every `createdAt` and `updatedAt` timestamp must equal `request.time`, every document ID must match `^[a-zA-Z0-9_\-]+$` (`<= 128` chars), and every string field is strictly length-bounded.

## 2. The "Dirty Dozen" Attack Payloads

1. **Identity Spoofing on Booking Create**: User A attempts to create `/bookings/b1` with `customerId: "user_B"`. -> **DENIED**.
2. **Role Self-Escalation on Customer Register**: User A creates `/customers/{uidA}` with `role: "admin"`. -> **DENIED**.
3. **Shadow Field Injection on Address**: User A creates `/addresses/a1` with extra ghost field `isVerifiedByAdmin: true`. -> **DENIED**.
4. **Unauthorized Status Shortcutting**: Customer updates their own `/bookings/b1` from `booking_confirmed` directly to `delivered`. -> **DENIED**.
5. **Terminal State Mutation**: Customer tries to reopen a `delivered` or `cancelled` booking back to `booking_confirmed`. -> **DENIED**.
6. **Cross-Customer PII Read**: User A attempts `get` on `/customers/{uidB}` or `/addresses/{addrOfB}`. -> **DENIED**.
7. **Blanket Query Scraping**: User A runs unscoped `list` on `/bookings` without `where('customerId', '==', uidA)`. -> **DENIED**.
8. **Email Spoofing Admin Bypass**: Attacker with `email: "shopykarttt@gmail.com"` and `email_verified: false` tries to write `/shipping_rates/express`. -> **DENIED**.
9. **Resource Poisoning via Oversized ID**: User A attempts to create `/addresses/<300-char-id>` or `/addresses/bad..id`. -> **DENIED**.
10. **Value Poisoning on Whitelisted Update Field**: Customer updates `fullName` on `/customers/{uidA}` with a 500-char string or boolean `true`. -> **DENIED**.
11. **Timestamp Forgery**: User A creates `/support_tickets/t1` with backdated client `createdAt` instead of `request.time`. -> **DENIED**.
12. **Fake Live GPS Injection by Customer**: Customer attempts to create or update `/delivery_assignments/da1` with forged `currentLat`/`currentLng`. -> **DENIED**.
