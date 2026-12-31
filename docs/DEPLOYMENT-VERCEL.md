# Deploying the FastAPI backend to Vercel

The backend is a FastAPI ASGI app. Vercel recognizes `backend/server.py` as an app entrypoint and installs `backend/requirements.txt`; no `vercel.json` or extra API wrapper is needed when the Vercel project's Root Directory is `backend`.

## 1. Create the backend Vercel project

1. In Vercel, import the Printora GitHub repository as a **new project** (or select the existing backend project).
2. Set **Root Directory** to `backend`.
3. Leave the Python/FastAPI framework detection and build/install commands on their defaults. The backend project root should show `server.py` and `requirements.txt`.
4. Add the environment variables from [`backend/.env.vercel.example`](../backend/.env.vercel.example) in **Settings → Environment Variables**. Add secrets only to the backend project, select **Production** (and Preview if you intend to test preview deployments), and redeploy after saving.
5. In **Settings → Environment Variables**, enable access to Vercel system environment variables. The API uses the deployment ID and Git commit details for release information and idempotent production deployment history.

`backend/VERSION` and `backend/CHANGELOG.md` are bundled with the FastAPI function by `backend/vercel.json`. Keep them in sync with the repository-root `VERSION` and `CHANGELOG.md`; a backend test checks both copies.

Do not upload or commit a real `.env` file. The example file contains placeholders only.

## 2. Configure MongoDB Atlas

1. Use the same Atlas cluster and `DB_NAME=printora` that contain the current Printora data and GridFS images.
2. Create a dedicated database user with `readWrite` access to the `printora` database. URL-encode special characters in its password in `MONGO_URL`.
3. Add Vercel's outbound IP to Atlas Network Access. If your Vercel plan supports static outbound IPs, configure them and allowlist those addresses. Avoid `0.0.0.0/0` unless you knowingly accept the exposure; if the plan has no fixed egress and Atlas cannot be safely reached, use a backend host with stable egress.
4. Set `MEDIA_STORAGE_BACKEND=gridfs`. Do not use local disk for production media; serverless filesystem data is not durable.

The `MONGO_MAX_POOL_SIZE=10` example limits each function instance's connection pool. Scale it only after considering how many function instances can run concurrently.

Vercel cold starts intentionally do not create indexes, bootstrap an admin, or seed products/media. This avoids making every serverless instance wait on writes and image uploads. Deploy against the already initialized `printora` database. For a brand-new database, initialize it once from a trusted persistent/local backend environment before switching traffic to Vercel.

## 3. Set auth, cookies, and origins

- Set `FRONTEND_URL` and `CORS_ORIGINS` to the frontend's exact HTTPS origin, without a trailing slash. This setup uses `https://printora-zrtd.vercel.app`.
- Set `COOKIE_SECURE=true`.
- Customer email/password accounts are first-party and need no third-party auth keys. Password hashes and sessions are stored in MongoDB.
- To enable Google sign-in, create a **Web application OAuth client** in Google Cloud Console. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in the backend environment. Set `GOOGLE_REDIRECT_URI` to `https://printora-zrtd.vercel.app/api/auth/google/callback` and add that exact URI to the OAuth client's authorised redirect URIs. The frontend's same-origin `/api/*` rewrite forwards the callback to the backend and keeps the session cookie on the frontend origin. The sign-in page shows Google only after all three values are configured.
- Email/password customer accounts work without Google credentials. Passwords are stored only as Argon2id hashes in MongoDB; registration and login need no extra environment variable. Email verification and email-based password recovery are not configured because this project has no transactional email provider yet.
- Admin sign-in at `/admin/login` uses the separate Printora admin account and session. The login endpoint limits requests by IP, and repeated failed credentials trigger the configured email/IP lockout.
- Only set `ADMIN_EMAIL` and `ADMIN_BOOTSTRAP_PASSWORD` if the database has no admin record. Bootstrap does not change an existing admin account. Remove the bootstrap password from Vercel after the first admin is created.
- For a one-time admin password recovery, temporarily set a random `ADMIN_RECOVERY_CODE` of at least 32 characters in the backend project's Production environment and redeploy. Find the admin ID in MongoDB Atlas under the `printora.admins` collection. At `/admin/login`, choose **Use one-time password reset** and provide the matching admin ID, email, recovery code, and a new password (12+ characters with uppercase, lowercase, and a digit). The reset revokes existing admin sessions and signs the admin in. Recovery is then disabled for that admin; remove `ADMIN_RECOVERY_CODE` from Vercel after use. The recovery code is a secret: keep it in the backend environment only.
- Never set `CUSTOMER_TEST_TOKEN` in production.

### Cookie routing

The browser uses the frontend's same-origin `/api/*` rewrite, so admin and customer session cookies are set on the frontend origin. Keep OAuth's `GOOGLE_REDIRECT_URI` on that same frontend origin (`/api/auth/google/callback`) so the Google callback also passes through the rewrite. Do not send the browser directly to the backend Vercel domain for authenticated requests.

## 4. Deploy and verify

Deploy from the Vercel dashboard, then check:

```text
https://printora-neon.vercel.app/api/health/live
https://printora-neon.vercel.app/api/health/ready
```

`/health/live` should return `{"status":"ok"}`. `/health/ready` pings MongoDB and should return `{"status":"ready"}`; a 503 means the app is running but cannot reach its database. If either URL hangs or returns a Vercel error, open the backend deployment's **Functions/Runtime Logs** and find the startup or request error.

Vercel runs this app as serverless Functions, not as a persistent worker. When Vercel sets `VERCEL=1`, startup skips database bootstrap/seeding and the forever-running scheduler. The periodic exchange-rate refresh and campaign-status jobs therefore won't run there; use a scheduled worker/cron integration or host the backend on a persistent service if those jobs must run automatically.

## Deploy the frontend to Vercel

The frontend is a static Create React App app in `frontend/`. Create a separate Vercel project from the same GitHub repository and configure:

1. **Root Directory:** `frontend`
2. **Framework Preset:** Create React App (or let Vercel detect it)
3. **Build Command:** `yarn build`
4. **Output Directory:** `build`

The project has `frontend/vercel.json`, which proxies `/api/*` to `https://printora-neon.vercel.app/api/*`. The frontend already makes relative `/api` requests, so this rewrite connects it to the backend without putting a backend URL or secret in browser variables. It also keeps browser requests same-origin, which is important for cookie-based admin authentication. Deploy or redeploy the frontend after adding the config.

The backend and frontend are separate Vercel projects and must both deploy the same Git commit. The first admin visit to Versions & deployments records the live production deployment once; its timestamp is when it was first observed, not Vercel's exact deployment time. Older deployments are not backfilled.

Vercel treats this frontend as a static deployment, so it has no persistent frontend runtime logs. For a failed deployment, open that deployment in Vercel and inspect **Build Logs**. If the deployment succeeds but the page/API behavior is broken, inspect the browser's **Developer Tools → Console and Network** tabs. API requests should go to the frontend's `/api/...` URL and return responses; corresponding requests should then appear in the backend's runtime logs. If they return 404, verify the frontend project Root Directory is `frontend` and that the deployment includes `frontend/vercel.json`.

Never put MongoDB or OAuth secrets in frontend variables. Redeploy after changing frontend code, Vercel configuration, or build variables.

Vercel's current FastAPI deployment guide: <https://vercel.com/docs/frameworks/backend/fastapi>.
