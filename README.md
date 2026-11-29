# GramReach Logistics — Connecting Roots to Reach

**GramReach Logistics** is a complete 4-application courier and parcel delivery platform built on **React 19, TypeScript, Tailwind CSS, Express, Firebase Auth + Cloud Firestore, Google Maps Platform, and Razorpay**.

All four applications share a single real-time Firestore database, hardened security rules (`firestore.rules`), and unified Express API (`server.ts`).

---

## Included Applications (All 4 Apps)

| Application | Route | Source Directory | Key Capabilities |
| :--- | :--- | :--- | :--- |
| **1. Customer App** | `/` | `src/components/*` | Animated splash & onboarding, Phone OTP & Google sign-in, Home Dashboard, **₹20/KG Delivery Charge Calculator**, 7-step Parcel Booking (GPS pin + PIN serviceability + Razorpay/COD + AWB/QR receipt), Live 9-Stage Google Maps Tracking, Booking History, Support Hub |
| **2. Delivery Boy App** | `/delivery` | `src/apps/DeliveryBoyApp.tsx` | Assigned pickup & delivery task queue, 9-stage milestone updates, COD collection confirmation, genuine device GPS broadcasting to Firestore (`delivery_assignments` + `shipment_tracking`) |
| **3. Merchant App** | `/merchant` | `src/apps/MerchantApp.tsx` | B2B seller dashboard, Quick Dispatch at flat ₹20/KG (`sourceApp: 'merchant_app'`), instant AWB + QR code label generation, downloadable Dispatch Manifest, COD & freight settlement ledger |
| **4. Admin Panel** | `/admin` | `src/apps/AdminPanelApp.tsx` | Role-restricted operations console, real-time All Bookings dispatch & executive assignment, 9-stage status control, live **₹/KG Shipping Rate & Public Config editor** (`app_config/public`), Fleet Executives & Regional Hubs management, Support Ticket resolution |

---

## Shared Database Schema (Firestore)

Defined in `firebase-blueprint.json` and protected by `firestore.rules`:

- `customers`, `addresses`, `parcels`, `bookings`, `shipment_tracking`, `pickup_requests`, `delivery_assignments`, `payments`, `notifications`, `support_tickets`, `shipping_rates`, `service_areas`, `branches`, `employees`, `admins`, `app_config`

---

## Local Development & GitHub Deployment

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env` and populate:
- `VITE_GOOGLE_MAPS_API_KEY` — Google Maps JavaScript API & Geocoding API key
- `RAZORPAY_KEY_ID` & `RAZORPAY_KEY_SECRET` — Required for live online UPI/Card/Net Banking checkout (Cash on Delivery works out of the box)
- `RATE_PER_KG` — Optional fallback rate (defaults to `20`; live overrides managed via Admin Panel in Firestore `app_config/public`)

### 3. Run Locally
```bash
npm run dev
```
The Express + Vite server listens on `http://localhost:3000`.

### 4. Production Build & Start
```bash
npm run build
npm start
```

### 5. Lint TypeScript & Firestore Security Rules
```bash
npm run lint
npx eslint firestore.rules
```

---

## Android APK Build (Capacitor + GitHub Actions)

This repository is pre-configured with **Capacitor (`@capacitor/android`)** and an automated **GitHub Actions** workflow (`.github/workflows/android-build.yml`) that builds a ready-to-install Android APK (`GramReach-Logistics.apk`) on every push to `main` or manual run.

### Download Ready APK from GitHub Actions
1. Push your code to GitHub (`main` or `master` branch).
2. Open your repository on GitHub → click the **Actions** tab.
3. Open the latest **Build GramReach Android APK** workflow run (or click **Run workflow**).
4. Scroll to the **Artifacts** section and download **GramReach-Logistics-Android-APK**.
5. Unzip and install `GramReach-Logistics.apk` on your Android device.

### Optional GitHub Repository Secrets (for Maps & Hosted Backend)
In GitHub → **Settings → Secrets and variables → Actions**, you can optionally add:
- `VITE_GOOGLE_MAPS_API_KEY` — Enables Google Maps inside the Android APK.
- `VITE_API_BASE_URL` — Points the Android APK to your deployed GramReach Express backend (for live Razorpay online payments; Cash on Delivery & ₹20/KG pricing work standalone out of the box).

