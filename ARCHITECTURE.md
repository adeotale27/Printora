# Printora architecture

```mermaid
flowchart LR
  B[Browser - React SPA] -->|/api/* HTTPS| N[Ingress / Nginx]
  N --> F[FastAPI app]
  F -->|Motor pooled client| M[(MongoDB Atlas)]
  F -->|X-Storage-Key| S[(Object storage)]
  F -->|OAuth code + token verification| C[Google OAuth]
  J[Background job loop] --> M
  J -->|hourly| X[open.er-api.com]
  F -->|IP lookup, cached| G[ipapi.co]
```

## Backend layout (`/backend`)
| Path | Why it exists |
|---|---|
| `server.py` | App factory: lifespan (indexes → admin bootstrap → seed → jobs), middleware, error handlers, routers |
| `core/db.py` | **Single** Motor client (pool limits, timeouts, retryable reads/writes), `with_retry` (bounded exponential backoff + jitter), command/pool listeners for latency, slow queries, failed writes and pool usage, index registry |
| `core/observability.py` | JSON logging, correlation IDs (`X-Request-ID`), request metrics (p50/p95/p99), request-size limit, security headers, error centre persistence |
| `core/security.py` | Sliding-window rate limiter, client IP |
| `core/util.py` | Serialisation (`clean`), slugs, regex escaping, operator-injection guard, plain-text sanitiser |
| `services/pricing.py` | **Pure** pricing engine. No I/O, fully unit-tested |
| `services/fx.py`, `services/geo.py` | Exchange rates (stored + cached) and IP → country |
| `services/catalog.py` | Loads a `PriceContext` once per request (settings, rates, active campaigns) and serialises products |
| `services/admin_auth.py` | Argon2id, sessions, CSRF, lockout |
| `services/customer_auth.py` | Google OAuth and MongoDB-backed email/password customer sessions |
| `services/media.py`, `storage.py` | Image validation and optimisation, object storage, LRU read cache |
| `services/audit.py` | Activity log and product version snapshots |
| `services/settings.py` | Settings and CMS content, with defaults and a 30 s cache invalidated on write |
| `routers/*` | HTTP layer only: validation (Pydantic) → service → response |
| `jobs.py` | Background scheduler |
| `seed.py` | Idempotent first-run seed |

## Frontend layout (`/frontend/src`)
- `lib/api.js`: axios clients. Customer and admin sessions use cookies; admin writes also send `X-CSRF-Token`.
- `lib/customerAuth.jsx`: `useCustomer()` loads the Mongo-backed session and Google availability.
- `lib/adminAuth.jsx`: `AdminGate`, a server-validated admin session guard.
- `context/SiteContext.jsx`: public settings, content and the current currency.
- `components/store/*` and `pages/store/*`: storefront. `components/admin/*` and `pages/admin/*`: dashboard.
- Business logic (pricing, discounts, validation) runs only on the server. The UI renders the values it receives.

## Authentication flows
**Customer (email/password):** Registration validates password strength and stores only an Argon2id hash in `users`. Login uses rate-limited credentials, a timing-equalized dummy hash and an opaque token stored as SHA-256 in `customer_sessions`, then sets an HTTP-only `printora_session` cookie.
**Customer (Google):** `/api/auth/google/start` sets a state cookie and redirects to Google. `/callback` checks the state, exchanges the code server-side and verifies the `id_token` signature, audience, issuer and `email_verified`. It then creates `customer_sessions` (hashed token, TTL) and sets the same HTTP-only cookie. Verified Google login reuses a matching existing customer record without changing its customer ID.
**Admin:** `POST /api/admin/auth/login` → Argon2id verify (a dummy hash keeps timing equal) → `admin_sessions` (SHA-256-hashed token, absolute + idle expiry). The cookie `printora_admin` is HttpOnly, Secure, SameSite=Strict and scoped to Path=/api. A synchroniser CSRF token returned by `/me` is required on every non-GET request. Customer tokens are never accepted on `/api/admin/*`.

```mermaid
sequenceDiagram
  participant A as Admin browser
  participant API
  participant DB
  A->>API: POST /admin/auth/login
  API->>DB: lockout check, admins.find
  API->>DB: admin_sessions.insert (token_hash, csrf, expires)
  API-->>A: Set-Cookie printora_admin (HttpOnly), csrf_token
  A->>API: PUT /admin/products/x + X-CSRF-Token
  API->>DB: session lookup + idle/absolute expiry
  API->>DB: update, history snapshot, audit log
```

## Pricing pipeline
1. Base price: the variant price if set, otherwise the product's `base_price_minor` (integer minor units in the product's `base_currency`).
2. Discount candidates, all in the base currency: the active product discount (window, not paused, variant scope) and the active campaigns that apply (scope, exclusions, eligibility). **No stacking** unless `allow_discount_stacking` is on; the largest saving wins.
3. Currency:
   - If the product has a *regional price* for the requested currency, use it. A regional sale price wins; otherwise the same discount ratio is applied. This is labelled `pricing_kind=regional`.
   - Otherwise the final and original base amounts are converted **once** with `rate(to)/rate(from)` and then rounded by the rounding rule (`converted`).
   - If a rate is missing, the price falls back to the base currency (`fallback=true`).
4. `original`, `savings` and `%` are computed after rounding, so the numbers shown are always consistent. Values are never negative and never NaN.

Scheduled discounts and campaigns are evaluated **at request time**, so they start and stop exactly on time even if the job loop is down. The job only refreshes the stored `status` field and the rates.

## Image upload flow
Admin selects files → the client checks type and size → `POST /admin/products/{id}/images` (multipart). The server reads at most 8 MB, then Pillow `verify()` checks it is really an image (JPEG/PNG/WEBP only, decompression-bomb guard). The image is re-encoded to WEBP at 1600 px and 600 px, both are PUT to object storage, and a `media_assets` doc is written. A conditional `$push` (`images.4` must not exist) enforces **max 5** atomically. Images are served at `/api/media/{id}/{large|thumb}` with immutable caching.

## WhatsApp enquiry flow
Product page → dialog → `POST /api/enquiries` (with an Idempotency-Key). The server re-prices the product, validates the variant, colour and stock, evaluates the coupon (recorded as `requested_pending_owner_confirmation`) and stores the full snapshot. It returns `wa.me/<number>?text=<urlencoded>`. Status starts at `new`. Revenue exists only when the admin sets `confirmed` **and** enters a confirmed amount.

## Background jobs
`jobs.run_forever` ticks every 60 s. Each job is leased in `background_jobs` with `find_one_and_update` (lease 120 s, owner = host:pid), so only one instance runs it. Each job gets 3 attempts with exponential backoff; failures are recorded with a failure counter and a `next_run_at` backoff. It stops cleanly on shutdown through an `asyncio.Event`. Jobs: `campaign_status_sync` (60 s) and `fx_refresh` (checked every 15 min, refetched per `fx_refresh_hours`).

## Monitoring
- `/api/health/live` (process) and `/api/health/ready` (DB ping) expose no data.
- Admin → System health shows DB connectivity, ping, query p50/p95/p99, pool use, failed writes and slow queries; HTTP counts, latency and status classes; auth, FX, geo, storage and job failure counters; process memory and CPU; job status.
- The Error centre lists 5xx errors with their request IDs (kept in memory plus `error_events`, TTL 30 days).

## Key decisions and alternatives
| Decision | Alternative considered | Why |
|---|---|---|
| Money as integer minor units | Decimal128 | Simple, exact, JSON-safe, and the same everywhere |
| Variants embedded in the product | `product_variants` collection | A single read for pricing and detail. Variants are few per product |
| In-request discount evaluation | Cron flips prices | Correct even if jobs are delayed. Never double-applies |
| Catalogue filtering in memory after an indexed query (cap 1000) | Precomputed price fields per currency | A single-owner catalogue is small. Prices depend on the currency and time |
| First-party customer sessions | Hosted identity-provider sessions | Email credentials stay in MongoDB; Google OAuth is configured directly with Google |
| In-process rate limiter | Redis | One instance today. See SECURITY.md for scaling |
