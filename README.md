# VINOTH BOOKS — Premium 3D Digital Ebook Storefront & Publishing Control Centre

**VINOTH BOOKS** is a full-stack editorial ebook bookstore built with React, TypeScript, Tailwind CSS, Express, Firebase Auth/Firestore, and Razorpay INR payments.

## Core Capabilities

- **Interactive 3D Bookshelf & Animated Reading Atmosphere**: Smooth horizontal 3D clothbound book spines with active spotlight lighting, layered theme gradients, drifting mouse-reactive ambient illumination, subtle publication marks, and deliberate VINOTH BOOKS default clothbound cover/spine artwork when custom artwork is omitted.
- **Circular View-Transition Light & Dark Themes**: Instant, flicker-free Ivory Light and Obsidian Dark themes expanding smoothly from the theme toggle across public pages, authentication, checkout, account, and admin screens.
- **Indian Rupee (INR ₹) Pricing & Razorpay Integration**:
  - All storefront, checkout, receipt, and analytics prices display in INR (`₹149`, `₹1,299`).
  - Backend calculates authoritative prices in integer paise (`amountPaise = Math.round(total * 100)`).
  - Supports real Razorpay Checkout (`checkout.razorpay.com/v1/checkout.js`) with server-side HMAC-SHA256 verification and webhook reconciliation (`/api/webhooks/razorpay`), plus a transparent Razorpay Test Mode Sandbox when live keys are not yet configured.
- **Admin-Controlled Membership & Secure Invitations**:
  - Self-registrations default to `pending` until an administrator approves them (configurable in **Membership & Site Settings**).
  - Unapproved members cannot checkout, verify payments, or download paid ebooks.
  - Approving a member never auto-grants paid books; complimentary ebook grants are a separate audited action.
  - **Add New Member** never collects a plaintext customer password—it issues a single-use 72-hour `/invite?token=...` link so the reader sets their own password.
- **Protected PDF/EPUB Storage & Website Design Studio**:
  - Separated public (`uploads/public/*`) vs protected (`uploads/protected/ebooks`) directories with magic-byte verification, SHA-256 checksums, quota monitoring, and single-use signed download tokens.
  - Website Design Studio with Draft / Publish Live / Version Restore and instant cross-device SSE synchronization (`/api/public/events`).

## Quick Start

1. **Install dependencies**:
   ```bash
   npm install
   ```
2. **Configure environment variables**: Copy `.env.example` to `.env` (or configure secrets in your hosting platform):
   - `OWNER_EMAIL` — Owner account email allowed to claim first-run studio ownership.
   - `ADMIN_SETUP_SECRET` — Optional extra secret required during first-run owner claim.
   - `RAZORPAY_KEY_ID` — Razorpay Key ID (`rzp_test_...` for Test Mode or `rzp_live_...` for Live Mode).
   - `RAZORPAY_KEY_SECRET` — Server-only Razorpay Key Secret (never exposed to browser or Firestore).
   - `RAZORPAY_WEBHOOK_SECRET` — Server-only Razorpay Webhook Secret for `/api/webhooks/razorpay`.
3. **Run development server (port 3000)**:
   ```bash
   npm run dev
   ```
4. **Build for production**:
   ```bash
   npm run build
   npm start
   ```

## First-Run Owner Setup

1. Open **Administrator Portal** from the footer or Sign In page.
2. Click **Claim Owner Studio Credentials** and initialize your Owner password using the configured owner email (and `ADMIN_SETUP_SECRET` if set).
3. From the Admin Studio, manage books, approve membership requests, configure Razorpay Test/Live mode, and publish Website Design Studio updates live.

## Razorpay Webhook Setup

Register `https://<your-domain>/api/webhooks/razorpay` in the Razorpay Dashboard and enable:
- `payment.captured`
- `payment.failed`
- `order.paid`
- `refund.processed`

Set the matching webhook secret in `RAZORPAY_WEBHOOK_SECRET`. Raw-body HMAC-SHA256 signature verification and event ID idempotency are enforced automatically.
