# AURUM on Railway — staging runbook

Scope: **staging only.** Nothing here sets up a production launch or a public production domain. Use Railway's generated `*.up.railway.app` domain for staging.

## 1. Architecture

| Piece | Choice | Why |
|---|---|---|
| Service | **One** Node.js service, **one replica** | SQLite is a single-writer file; the in-memory rate limits are per process. |
| Database | SQLite at `/data/aurum.db` on a Railway **volume** mounted at `/data` | Persists across deploys. Sessions live in this database, so they persist too. |
| Uploaded media | **Private Cloudflare R2 bucket** (`STORAGE_DRIVER=s3`) | Survives volume loss and redeploys; the browser never sees a bucket URL. |
| Email | Resend (`RESEND_API_KEY`, `MAIL_FROM`, `BASE_URL`) | Verification links. |
| Free views | 3 lifetime views, verified email required | Decided on the server. |

How media stays private: the app only ever exposes `/media/:id`. That route applies the same rules as before (public cover photo only; other photos need a free view or Premium; room-scan files only for the seller, admins and the scan service; nothing from drafts, pending edits or suspended sellers) and **then** streams the object from the bucket using signed requests. The bucket has no public access, no `r2.dev` URL and no custom domain.

```
Browser ──HTTPS──▶ Railway proxy ──▶ Node (0.0.0.0:$PORT) ──▶ SQLite  /data/aurum.db   (volume)
                                          └──── signed S3 API ──▶ Cloudflare R2 bucket (private)
```

## 2. Before you push: reconcile the repository

The working folder used to build this has **no `.git` directory**, so it cannot be pushed to anything as it is. Do **not** push from here to a repository you haven't compared first.

1. Clone the repository Railway is connected to into a *separate* folder: `git clone <url> aurum-railway`.
2. Compare it with the working folder (`git diff --no-index aurum-railway aurum`, or a diff tool). Ignore `data/`, `.claude/` and `node_modules/`.
3. If the clone is an older or different copy, decide which is authoritative, then copy the working folder's files over the clone on a **new branch** (`git switch -c railway-prep`), commit, and open a pull request. Point Railway at that branch for staging.
4. If the clone is unrelated to this project, stop and check you've connected the right repository.
5. Never commit `.env`, `data/` or any credential (`.gitignore` covers them; `tests/railway.js` also scans the repository for credential-shaped strings).

## 3. Cloudflare R2 (media bucket)

1. Create a bucket, e.g. `aurum-staging-media`. Leave **public access off**: do not enable the `r2.dev` public URL and do not attach a custom domain.
2. Create an **R2 API token** limited to that bucket with **Object Read & Write** (not account-wide admin). Note the Access Key ID and Secret Access Key.
3. Your S3 endpoint is `https://<ACCOUNT_ID>.r2.cloudflarestorage.com`. Region is `auto`.
4. Set `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_REGION=auto` as Railway variables (never in git).
5. Verify (locally with the same variables, or from the Railway service shell): `node scripts/check-storage.js`. It writes, reads back, range-reads, proves an **unsigned** request is refused, and deletes a probe object.

Bucket backups of the media itself: R2 does not keep old versions by default. For anything beyond staging, copy the bucket to a second bucket on a schedule (for example with `rclone sync`). Deleting a media file in the app deletes its object.

## 4. Railway setup

1. Create a service from the GitHub repository (branch from section 2). `railway.json` supplies the start command, the health check (`/healthz`, 60 s), restart-on-failure and one replica; `package.json` pins Node ≥ 22.13 (`node:sqlite` needs it) and `.nvmrc` says 22. The app has **no npm dependencies**, so the build is trivial.
2. **Attach a volume** to the service with mount path **`/data`**. Railway exposes it to the app as `RAILWAY_VOLUME_MOUNT_PATH`.
3. Set variables (Variables tab):

| Variable | Value | Notes |
|---|---|---|
| `AURUM_ENV` | `production` | Never `development` on Railway. |
| `TRUST_PROXY` | `1` | **Required.** Secure cookies, HSTS, and the real visitor address for rate limits. |
| `DATA_DIR` | `/data` | Must be inside the volume or the app refuses to start. |
| `BASE_URL` | `https://<your-service>.up.railway.app` | Emailed links and Stripe return URLs. Staging domain only. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | your choice | **First boot only** — then delete `ADMIN_PASSWORD`. |
| `RESEND_API_KEY`, `MAIL_FROM` | from Resend | The sending domain must be verified in Resend. |
| `STORAGE_DRIVER` | `s3` | With the five `S3_*` variables from section 3. |
| `MAX_UPLOAD_MB` | `100` | Uploads are held in memory; size this to the container's RAM. |
| `BACKUP_INTERVAL_HOURS` | `24` | Scheduled snapshots; `BACKUP_KEEP=7`. |
| `FREE_VIEWS` | `3` | Default allowance (Admin → Settings can override). |
| `RAILWAY_DEPLOYMENT_DRAINING_SECONDS` | `30` | Time the app gets after SIGTERM; it uses up to `SHUTDOWN_TIMEOUT_MS` (25 s). |

   Do **not** set `PORT` (Railway injects it; the app binds `0.0.0.0:$PORT`). Optional: `STRIPE_*`, `GOOGLE_CLIENT_ID`, `SCAN_*` (see `.env.example`).
4. Networking: generate the Railway domain for **staging only**. Do not add a custom production domain.
5. Leave replicas at 1. With a volume, a redeploy has a short gap (the old instance stops before the new one mounts the volume); that is expected.

Safety nets built into the app: on Railway it refuses to start if no volume is attached or `DATA_DIR` is outside it; it warns if `TRUST_PROXY`, `BASE_URL`, the bucket or backups are not configured; it refuses a database newer than its code.

## 5. First deploy — what to check

1. Deployment log shows `AURUM server listening on http://0.0.0.0:<port>`, `storage: s3 bucket …`, `schema=v7`, and no `[config]` warnings.
2. `https://<domain>/healthz` → `{"status":"ok",…}`.
3. Sign in at `/#/auth/admin/signin`, then **remove `ADMIN_PASSWORD`** from the variables.
4. Browser dev tools: the session cookie has `HttpOnly; Secure; SameSite=Lax`, and responses carry `Strict-Transport-Security` and the CSP.
5. Register a buyer with a real inbox → verification email arrives (Resend) → three free views appear → the 4th property shows the paywall.
6. As a seller, upload a photo and a video; open them as a verified buyer; confirm in R2 that the object exists and that **no** URL on any page points at R2.
7. Redeploy once and confirm users, listings, free-view counters and media are all still there.
8. Take and test a backup (section 7).

## 6. Moving existing data into staging (optional)

You need: the existing `aurum.db` and `uploads/` folder, on a machine with this repository and Node 22.13+.

1. **Media:** with `DATA_DIR` pointing at the folder that holds `uploads/` and the `S3_*` variables set locally:
   `node scripts/migrate-uploads.js --dry-run`, then `node scripts/migrate-uploads.js`. It **copies only** (verifies every size, never deletes anything, safe to re-run). The app also falls back to files on the volume, so there is no cut-over moment.
2. **Database:** locally run `node scripts/backup.js` (with the `S3_*` variables, so it also uploads to `backups/` in the bucket). In the Railway service shell run
   `node scripts/restore.js s3:backups/<that-file> --yes`, then restart the service. Migrations run on start-up and write their own pre-migration backup.

## 7. Backups and recovery

**What is backed up.** Scheduled snapshots (`aurum-<UTC time>.db`) are made with `VACUUM INTO` while the service runs, verified with `PRAGMA integrity_check`, kept on the volume (newest `BACKUP_KEEP`) **and copied to the bucket under `backups/`** (never pruned automatically — set a lifecycle rule in R2 if you want expiry). Pre-migration snapshots (`pre-migration-v<N>-…`) are taken before any schema change. Media is not in the snapshot: it already lives in the bucket.

**Why the bucket copy matters.** A snapshot on the same volume does not survive losing the volume.

**Take a backup now:** in the Railway service shell (`railway ssh`, or the dashboard's shell) run `node scripts/backup.js`.

**Restore drill (practise it once on staging):**
1. Stop traffic: scale the service to 0 / remove the active deployment (a running server keeps the old file open).
2. In a shell attached to the volume run `node scripts/restore.js <file under /data/backups | s3:backups/<name>> --yes`. It verifies the snapshot (integrity, has a users table), moves the current database to `/data/replaced/<time>/` (**kept, not deleted**), copies the snapshot in and re-verifies it. A corrupt, truncated, non-database or missing snapshot is refused and nothing changes.
3. Start the service; check `/healthz` and sign in. An older snapshot is migrated forward automatically; one *newer* than the code is refused.
4. When you are certain, delete the folder under `/data/replaced/`.

Railway also offers volume backups in its dashboard; treat them as an extra layer, not a replacement for the verified snapshots above.

**If the volume is lost entirely:** create a new volume at `/data`, then `node scripts/restore.js s3:backups/<newest> --yes` and start. Media is untouched in R2. You lose changes made since that snapshot (at most `BACKUP_INTERVAL_HOURS`).

## 7a. Migration v7 (free-view source constraint) on staging

Nothing to do: on the first start with the new code the app takes `pre-migration-v6-….db`, rebuilds `free_view_credits` inside one transaction, verifies row count and a checksum of every column, and only then commits. If anything differs it rolls back, **refuses to start** and logs `[db] migration FAILED and was rolled back`. To go back: restore the `pre-migration` snapshot (section 7) and deploy the previous version. Existing credit rows are preserved exactly (including their original source tokens); new credits use `email_verified`.

## 8. Deploys and shutdown

On SIGTERM the app stops accepting connections, reports `503` on `/healthz`, lets in-flight requests (including uploads) finish for up to `SHUTDOWN_TIMEOUT_MS`, checkpoints the SQLite WAL and closes the database cleanly (`[shutdown] database closed cleanly`). A crash (uncaught exception) also shuts down through the same path and exits non-zero so Railway restarts it.

## 9. Operating notes and limits

- **Single instance.** Do not raise replicas: SQLite is single-writer and rate limits are in memory. Scaling out needs a different database.
- **Memory.** Uploads are buffered; a 250 MB video needs more RAM than a small container has. Set `MAX_UPLOAD_MB` (oversize uploads get a clean `413`).
- **Client address.** With `TRUST_PROXY=1` the app uses the last `X-Forwarded-For` hop (the one Railway's proxy adds). After the first deploy, register twice from different networks and check the *Network* column in Admin → Registrations differs; if not, tell us before relying on the per-network free-view hold.
- **Not verified here:** the real Cloudflare R2 and Resend services (tested against signature-checking stand-ins and the published AWS test vector), Railway itself, and Node 22 (tests ran on Node 26). Staging is where those get confirmed.
- **Logs** never contain passwords, tokens, API keys or email addresses of buyers.

## 10. Troubleshooting

| Symptom | Likely cause |
|---|---|
| Deploy fails the health check | Look for `[fatal]` in the log: no volume, `DATA_DIR` outside the volume, missing `S3_*`, or a database newer than the code. |
| Everyone gets "Too many requests" | `TRUST_PROXY` is not `1`; all visitors look like one address. |
| Cookies not `Secure`, no HSTS | Same cause. |
| Verification emails never arrive | `BASE_URL`, `RESEND_API_KEY`, `MAIL_FROM` or the Resend domain verification. |
| Photos broken after switching to `s3` | Run `node scripts/migrate-uploads.js`; check `node scripts/check-storage.js`. |
| `502 Media is temporarily unavailable` | The bucket was unreachable; check R2 status and the token's permissions. |
| `[fatal] could not take the pre-migration backup` | The volume is full or read-only; free space, then redeploy. |
