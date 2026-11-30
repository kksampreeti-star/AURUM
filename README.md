# AURUM

Black-and-gold home discovery site with 3D walkthroughs, and a **two-sided marketplace**: sellers publish properties (with floor plans and generated 3D interior designs), buyers discover them, and everything runs through **one central database**.

## Run

    node server.js          # Node 22.13+ (built-in node:sqlite, no flag). No npm install. Starts in PRODUCTION mode. (`npm start` does the same.)
    AURUM_ENV=development node server.js   # local development only (sandbox payments, reset links, dev tools)

Open http://localhost:5174 . Data (SQLite + uploads) lives in `./data` (override with `DATA_DIR`). Health check: `GET /healthz`. **Deploying to Railway (staging): see [docs/RAILWAY.md](docs/RAILWAY.md).**
Create the first administrator by starting once with `ADMIN_EMAIL=you@example.com ADMIN_PASSWORD=...`; sign in at `/#/auth/admin/signin`.

## How the marketplace works

1. **Seller** registers → adds a property → uploads photos, floor plans, videos → Room Studio (3D from measurements, three design variations) → **Publish Property**.
2. The property gets a unique ID (`P-00001`) linked to the seller ID (`S-00002`). **Listings need administrator approval by default** (Admin → Settings → Listing approval; `auto` is an admin-only policy).
   - The live version is an immutable approved snapshot (details, images/plans/videos, 3D designs). Everything a seller edits is a working copy; **any change to a published listing creates one pending revision** while buyers keep seeing the approved version, its photos and its price.
   - Admins review a side-by-side diff and approve/reject a *specific* revision (hash-checked, so edits made after they opened it can't be approved unseen). A rejected change leaves the approved version live and requires an explicit resubmit.
   - Every version is kept (`property_revisions`: pending / approved / rejected / withdrawn / superseded, reviewer and note). Unpublish → edit → republish, and republishing after an admin take-down, also go through review. Sellers cannot set any approval field through the API. Drafts, pending, rejected listings and suspended sellers' listings are never visible to buyers (API *and* media files).
3. **Buyer** registers and must **verify their email** (Resend, one-time 24 h link, only a hash is stored) → browses preview cards (name, place, size, cover photo). Opening a property in full uses the **one free view**, which exists only as a backend entitlement (iew_credits: one per account **and** one per mailbox — aliases, dots and +tags collapse to the same mailbox) granted when the email is verified. Disposable domains are refused; many sign-ups from one network never block anyone, but extra credits are *held* and released automatically after 24 h or by an admin (Admin → Registrations). Views are stored per buyer/property in `property_views`: revisits, refreshes and re-logins never consume another; the 2nd property returns HTTP 402 and the UI shows the paywall.
4. **Premium** (monthly/annual, prices set by the admin — none are built in): unlimited views, photos and floor plans, 3D previews, save/shortlist, demo-call booking, viewing history. Enforced server-side (`/api/market/*`, `/media/*`). Expiry or a failed payment restricts access again; saved homes and history are kept.
5. **Demo calls**: availability is per seller (`availability_slots`). A buyer's request is stored with buyer, seller and property IDs and a unique-index slot lock; the seller sees it under **Demo Call Bookings** (list + calendar) and can accept / reject with a reason / reschedule / complete. Buyer and seller reschedules and cancellations sync to both dashboards, with in-app notifications.
6. **Seller analytics**: listing views, unique buyers, saves, demo calls, upcoming appointments, publication status.

## What is real, and what is not

| Area | Status |
|---|---|
| Accounts, roles, sessions, rate limits, suspension | Real (scrypt, HttpOnly cookie, role checks on every route) |
| Central database, foreign keys, constraints | Real SQLite schema: users, properties, property_media, room_models, design_variations, property_views, subscription_plans, subscriptions, payments, availability_slots, bookings, saved_properties, enquiries, notifications, settings |
| Subscription & access control | Real, server-side |
| **Payments** | **Stripe Checkout + webhook handler are implemented but untested here** (needs `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `BASE_URL`; use `sk_test_…` for Stripe test mode). When Stripe is not configured and the server runs with AURUM_ENV=development, a clearly-labelled **sandbox gateway** accepts only Stripe-style test cards (4242…/declines) — it is a server-side stand-in, **not** a real payment processor and moves no money. In production it does not exist (subscriptions cannot be bought until Stripe is configured). |
| Pricing | None invented. Plans ship unpriced and cannot be bought until an admin sets a price + currency. |
| Email | **Resend** is integrated for verification emails (needs `RESEND_API_KEY`, `MAIL_FROM`, `BASE_URL`; without them nothing is sent and unverified buyers get no free view). Password-reset and notification emails still do not use it. |
| Phone numbers | **Optional contact data only.** Buyers can register, verify their email and use their free views without ever entering a phone number. No SMS provider is used and no phone verification exists (an earlier mandatory SMS-code step was removed; existing phone numbers and old verification history are kept in the database, unused). |
| Free property views | **3 lifetime views per buyer with a verified email** (configurable: `FREE_VIEWS` env var as the default, Admin → Settings overrides it at run time). Unverified accounts get none. Tracked per credit in `free_view_credits` (one row per credit, one credit per distinct property, never deleted); every decision is made on the server. One allowance per mailbox (aliases collapse: `+tag`, Gmail dots); disposable domains are refused; suspicious sign-ups are listed in Admin → Registrations and extra credits from one network are held, not refused. Existing buyers keep their history and receive only their remaining credits; Premium is unaffected and an expired subscription never restores used credits. Limitation: one person can still use several *different real* mailboxes. |
| Forgot password | Real single-use tokens, but **no mail transport is connected**: in production nothing is delivered and nothing sensitive is logged; in development the link is returned/logged. Wire an email sender into /api/auth/forgot before going live. |
| Google sign-in | Real ID-token verification when `GOOGLE_CLIENT_ID` is set; otherwise disabled. |
| Photo/video → 3D | Not built in. Needs an external service (`SCAN_API_URL`); otherwise the studio says so and uses owner-entered measurements. |
| Showcase homes (the six built-in demo homes) | Static front-end content, outside the marketplace and its paywall. |

## Environment

    AURUM_ENV=production (default) | development   # development features exist ONLY when set to 'development'
    TRUST_PROXY=1       # behind a TLS-terminating proxy: enables HSTS + Secure cookies from X-Forwarded-Proto
    PORT=5174  HOST=0.0.0.0  DATA_DIR=./data   # Railway injects PORT; DATA_DIR must be on the attached volume there
    ADMIN_EMAIL=… ADMIN_PASSWORD=…
    STRIPE_SECRET_KEY=… STRIPE_WEBHOOK_SECRET=… BASE_URL=https://your.site
    RESEND_API_KEY=…  MAIL_FROM='AURUM <no-reply@your-domain>'  BASE_URL=https://your.site   # transactional email (verification links)
    STORAGE_DRIVER=local|s3   S3_ENDPOINT S3_BUCKET S3_ACCESS_KEY_ID S3_SECRET_ACCESS_KEY S3_REGION=auto   # uploaded media: volume, or a PRIVATE S3-compatible bucket (Cloudflare R2)
    MAX_UPLOAD_MB=100   BACKUP_INTERVAL_HOURS=24  BACKUP_KEEP=7  SHUTDOWN_TIMEOUT_MS=25000  ADMIN_RESET=1   # see .env.example for every variable with notes
    FREE_VIEWS=3        # default free full property views per eligible buyer (0–50); Admin → Settings can change it later
    GOOGLE_CLIENT_ID=…   SCAN_API_URL=… SCAN_API_KEY=… SCAN_CALLBACK_SECRET=…

## Tests

`node tests/railway.js` — packaging files, `/healthz`, 0.0.0.0 bind, graceful shutdown (an in-flight upload completes), Railway volume guard, safe admin bootstrap, proxy-aware rate limits, migration v7 on a v6 database (all data preserved, pre-migration backup, a forced failure rolls back), scheduled/manual backups and the restore drill.

`node tests/storage.js` — private S3-compatible storage against a signature-verifying stand-in for Cloudflare R2: AWS Signature V4 test vector, uploads, deletes, the full media authorisation matrix, byte ranges, nothing public, outage handling, migrating existing local files without deleting them, backups to and restore from the bucket.

`node tests/freeviews.js` — three lifetime free views: configurable allowance, email-only eligibility (registration and views without a phone), optional phone ignored, per-credit tracking, one credit per distinct property, reopening free, fourth-view paywall, concurrency (parallel requests, simultaneous verifications, two aliases racing), duplicate mailboxes, administrator allowance changes, Premium and expired subscriptions, and existing users: schema v5 buyers with 0 / 1 / 2 / 3 consumed views, and schema v6 buyers who carry phone numbers and old one-time-code history.

`node tests/verification.js` — unverified registration, verification, expired / reused / invalid / concurrent tokens, resend limits, hash-only storage, disposable domains, alias duplicates, same-network sign-ups, concurrent free-view attempts, DB constraints, provider failure, existing users (v4→v6 upgrade), paying subscribers.

`node tests/approval.js` — initial submission, approval, edits to description / price / images / 3D designs, public visibility during re-review, rejection, version history, unauthorised approval attempts.

`node tests/security.js` — traversal (plain / encoded / double-encoded / absolute / symlink), forbidden files, development endpoints absent in production, unauthorised media access, security headers (starts its own throw-away servers).

`tests/e2e.js` runs the full 17-step scenario (seller → publish → buyer → free view → paywall → payment → booking → accept) plus access-control, expiry, admin and suspension checks against a throwaway server. See the header of the file.

## Hosting

One Node.js service plus a persistent disk and HTTPS (set `TRUST_PROXY=1` behind a proxy). Static hosts (GitHub Pages, Vercel) cannot run the portals. The supported target is **Railway** (one service, one replica, a volume at `/data` for SQLite, a private Cloudflare R2 bucket for uploaded media, Resend for email) — full runbook, variables, backup and restore procedure in **[docs/RAILWAY.md](docs/RAILWAY.md)**.

Scripts: `npm run backup` · `npm run restore -- <snapshot> --yes` · `npm run migrate-uploads` · `npm run check-storage`.

## Security notes

- Static files come from an explicit allow-list plus `assets/` images, all resolved through `lib/safe-path.js` (single decode, no `..`/backslash/drive/NUL/dot-files, realpath must stay inside the base, so symlinks cannot escape). Server code, `data/`, `tests/` and `docs/` are unreachable.
- Headers: CSP (scripts `'self'` only), `X-Frame-Options` / `frame-ancestors`, `nosniff`, Referrer-Policy, Permissions-Policy, COOP/CORP, HSTS over HTTPS. CSP keeps `'unsafe-inline'` for **styles only** (the UI sets inline style attributes).
- Seller room-scan media (`scanphoto`/`scanvideo`/`scan360`) is readable only by the seller, admins and the configured reconstruction service.
## Free-view migration notes (schema v6)

`PRAGMA user_version` goes 5 → 6 automatically on start-up. The migration only **adds** (tables `free_view_credits`, `phone_verifications`; columns `users.phone_e164`, `users.phone_verified_at`, `view_credits.phone_e164`; unique indexes). It never deletes or rewrites `property_views`, `view_credits`, subscriptions or payments. Every free view an existing buyer already consumed becomes a recorded credit (`source='legacy'`, same property, same time). A stored allowance of exactly `1` (the old default) is moved to the new default; any other administrator-chosen value is kept. A buyer with a verified email receives only `allowance − already-consumed` further credits (topped up the first time they are checked; no phone needed). The phone columns, the `phone_verifications` table and the `view_credits.phone_e164` index are **kept but unused** since phone verification was removed — existing phone numbers and one-time-code history stay in the database, and no migration step removes them. `free_view_credits.source` could not be widened in place (SQLite cannot relax a CHECK), so for a while new credits were stored with the old token `email_phone_verified` — **fixed by migration v7** below.

## Migration v7 — free_view_credits source constraint

The table is rebuilt in ONE transaction: every row is copied with its id, the copy is verified (row count + checksum over every column) against the original, the tables are swapped, the unique one-credit-per-property index is recreated and foreign keys are checked. Any error or mismatch rolls everything back, leaves the old table untouched and refuses to start (a clear `[db] migration FAILED and was rolled back` line). Existing rows keep their original source token (history is not rewritten); new credits use `email_verified`. Every start that has pending migrations first writes a verified `pre-migration-v<N>-<time>.db` snapshot to `DATA_DIR/backups/` (and refuses to migrate if that fails). A database newer than the code is refused. Migrations now decide from the version the database had when the process started, so they can no longer skip each other.
