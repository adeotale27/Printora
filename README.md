# Printora

Premium e-commerce platform for a single-owner 3D-printed products brand. Customers sign in with Google to browse the catalogue and prices, then send a WhatsApp enquiry. The owner runs everything from a separate, secured admin dashboard.

> **Stack note:** the original brief asked for Next.js + Mongoose. This build uses **FastAPI (Python) + React + MongoDB** on the owner's choice. It keeps the same MongoDB data model, so you can point it at MongoDB Atlas later without changes.

## Features
- Storefront: home, shop with filters/sort/pagination, product detail with a gallery of up to 5 images and a lightbox, Sale collection, Journal, About, Contact, Privacy and Terms (both editable), Account with enquiry history.
- Optional Google sign-in and email/password accounts for customer features. Anyone can browse the public catalogue, prices, and sale without an account.
- Location-aware currency: approximate country from the visitor's IP (server-side), a manual currency switch, fixed regional prices, configurable rounding and how tax is shown.
- Discounts per product (percentage, fixed amount or direct sale price; scheduled, paused, or limited to some variants). Also sale campaigns with a preview, coupons recorded as *requested* discounts, and no double discounting.
- WhatsApp enquiries are saved with a full price snapshot. Revenue counts only sales the owner confirms.
- Admin: dashboard, products (create, edit, duplicate, publish, archive, delete, change history and restore), five-image manager, categories, enquiries (statuses, notes, CSV export), customers, campaigns, coupons, Journal, content editor, settings, activity log, system health and error centre, versions and deployments.
- Reliability: one pooled MongoDB client, bounded retries with jitter, slow-query and pool monitoring, Mongo-leased background jobs, correlation IDs, structured JSON logs.

## Tech stack
| Layer | Tech |
|---|---|
| Backend | Python 3.11, FastAPI, Motor (async MongoDB driver), Pydantic v2, argon2-cffi, Pillow, httpx |
| Frontend | React 19 (CRA + craco), Tailwind CSS, shadcn/ui (Radix), TanStack Query, React Router 7 |
| Database | MongoDB (Atlas in production) |
| Auth | Customers: Google OAuth plus MongoDB-backed email/password accounts. Admin: its own Argon2id login |
| Media | Original seed photos are in `backend/assets/seed/`; optimized image binaries can use MongoDB GridFS, local disk, or Emergent Object Storage |
| CI | GitHub Actions (`.github/workflows/ci.yml`) |

## Requirements
Python 3.11+, Node 20+, Yarn 1.x, MongoDB 6+ (local) or a MongoDB Atlas cluster.

## Local setup
```bash
git clone https://github.com/adeotale27/Printora.git && cd Printora
cp backend/.env.example backend/.env      # fill in values (see below)
cp frontend/.env.example frontend/.env
cd backend && python -m venv .venv && . .venv/bin/activate && pip install -r requirements.txt
uvicorn server:app --host 0.0.0.0 --port 8001 --reload
# new terminal
cd frontend && yarn install && yarn start   # http://localhost:3000
```
On first start the backend:
1. Creates the indexes.
2. Creates the first admin from `ADMIN_EMAIL` / `ADMIN_BOOTSTRAP_PASSWORD`, only if no admin exists yet.
3. Seeds six sample products as **drafts**, with generated studio photos.

Sign in at `/admin/login`. Remove `ADMIN_BOOTSTRAP_PASSWORD` from the env after your first login, and change the password in Settings → Security.

## Environment variables
See `backend/.env.example` and `frontend/.env.example`. Every variable has a description there. The key ones:
- `MONGO_URL`, `DB_NAME`: database connection.
- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`: needed to enable Google sign-in. Email/password sign-in works without Google credentials.
- `FRONTEND_URL`: post-Google-login redirect destination.
- `EMERGENT_STORAGE_KEY`: media storage (injected on Emergent).
- `MEDIA_STORAGE_BACKEND=gridfs`: stores optimized image binaries in the `media.files` / `media.chunks` GridFS collections in the configured `MONGO_URL` and `DB_NAME`. MongoDB also keeps image metadata in `media_assets`.
- `MEDIA_STORAGE_BACKEND=local`: keeps optimized media in `backend/.local-media/`; `MEDIA_STORAGE_BACKEND=emergent` uses Emergent Object Storage and requires `EMERGENT_STORAGE_KEY`.
- The original seed photos are included in `backend/assets/seed/`.
- `ADMIN_EMAIL`, `ADMIN_BOOTSTRAP_PASSWORD`: one-time admin bootstrap.
- `COOKIE_SECURE`, `APP_ENV`, `CORS_ORIGINS`, `DEPLOY_WEBHOOK_TOKEN`.

## MongoDB Atlas setup
1. Create a cluster (M10+ recommended for backups) and a database user with `readWrite` on the Printora database only.
2. Add the server's egress IP to the Network Access list.
3. Set `MONGO_URL=mongodb+srv://USER:PASS@cluster.xxxxx.mongodb.net/?retryWrites=true&w=majority` and `DB_NAME=printora`.
4. Optional tuning: `MONGO_MAX_POOL_SIZE`, `MONGO_SERVER_SELECTION_TIMEOUT_MS`, `MONGO_SOCKET_TIMEOUT_MS`, `MONGO_SLOW_QUERY_MS`.

## Customer sign-in
- Email/password registration and sign-in are first-party. Passwords are stored in MongoDB only as Argon2id hashes and sessions use HTTP-only cookies.
- To enable Google, create a **Web application OAuth client** in Google Cloud Console → APIs & Services → Credentials. Add `https://YOUR_FRONTEND_DOMAIN/api/auth/google/callback` as an authorised redirect URI, then set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_REDIRECT_URI` to that exact URI. The callback must pass through the frontend's same-origin `/api` proxy so its session cookie is set on the storefront origin. Set `FRONTEND_URL` to the storefront origin. The sign-in page only shows Google when those backend values are present.
- No Clerk account or keys are required.

## Exchange rates and geolocation
- Rates come from `open.er-api.com` (no key needed). A background job refreshes them every `fx_refresh_hours` (Admin → Settings) and stores them in `exchange_rates`. You can also enter rates by hand in Settings. If no rate is available for a currency, prices fall back to the base currency.
- The country is read from CDN headers (`cf-ipcountry`) when present. Otherwise the server looks it up on `ipapi.co` and caches the result for 24 h. No GPS is used.

## Commands
| Task | Command |
|---|---|
| Backend tests (unit + integration against a running API) | `cd backend && python -m pytest` |
| Backend lint | `cd backend && ruff check .` |
| Frontend production build | `cd frontend && yarn build` |
| Production backend | `uvicorn server:app --host 127.0.0.1 --port $PORT --workers 2` (see docs/DEPLOYMENT.md) |

## Documentation
[ARCHITECTURE.md](ARCHITECTURE.md) · [Change checklist](docs/CHANGE-CHECKLIST.md) · [SECURITY.md](SECURITY.md) · [CHANGELOG.md](CHANGELOG.md) · [docs/DATABASE.md](docs/DATABASE.md) · [docs/API.md](docs/API.md) · [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) · [docs/DEPLOYMENT-VERCEL.md](docs/DEPLOYMENT-VERCEL.md) · [docs/BACKUP-RECOVERY.md](docs/BACKUP-RECOVERY.md) · [docs/ADMIN-GUIDE.md](docs/ADMIN-GUIDE.md) · [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md)

## Troubleshooting
- **Admin login says "Too many failed attempts":** the account is locked for 15 minutes after 5 failures.
- **Images don't upload ("Media storage is not configured"):** configure `MONGO_URL` and `DB_NAME` for `gridfs`, set `MEDIA_STORAGE_BACKEND=local`, or configure `EMERGENT_STORAGE_KEY` for `emergent`.
- **Prices show in INR when another currency was picked:** no exchange rate exists for that currency yet. Refresh the rates in Settings or enter a manual rate.
- **Public catalogue or prices fail to load:** check that the backend is healthy and MongoDB is reachable. Browsing the shop, sale, and published product details does not require sign-in.
