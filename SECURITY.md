# Security

## Threat assumptions
- Internet-facing storefront. A single owner and administrator. No payments are processed (Phase 1).
- Attackers may: brute-force the admin login, replay or steal sessions, attempt CSRF, inject NoSQL operators or HTML, upload malicious files, abuse the enquiry and contact forms, or scrape prices without signing in.

## Controls
| Area | Control | Where |
|---|---|---|
| Admin auth | Argon2id (t=3, m=64 MiB, p=2), auto-rehash, dummy-hash timing equalisation | `services/admin_auth.py` |
| Admin sessions | 256-bit random token, only its SHA-256 stored. Absolute (12 h) and idle (120 min) expiry. TTL index. Revocation, log out everywhere, all other sessions revoked on password change | same |
| Cookies | `HttpOnly; Secure; SameSite=Strict; Path=/api` (admin). Customer email/Google cookie `SameSite=Lax`. No tokens in localStorage | |
| CSRF | Per-session synchroniser token required in `X-CSRF-Token` on every admin write | `require_admin` |
| Brute force | 10 logins per 15 min per IP (rate limit) + lockout after 5 failures per email and per IP for 15 min, stored in Mongo | |
| Customer auth | Argon2id password hashes, dummy-hash login timing, unique email key, and per-IP rate limits. Customer sessions store only SHA-256 token hashes | `services/customer_auth.py` |
| Separation | Customer cookie sessions are never accepted by `/api/admin/*`. Admin is a different collection and session store | |
| Bootstrap | The first admin is created from env only when no admin exists. No credentials in code. Remove `ADMIN_BOOTSTRAP_PASSWORD` after first login | |
| Test bypass | `CUSTOMER_TEST_TOKEN` works only when `APP_ENV` is `development`/`test`. The server **refuses to start** if it is set in production | `server.py` |
| Input | Pydantic schemas with length and range limits on every endpoint. Regex search input is escaped. Free-form dicts reject `$`/`.` keys. Text is stored as plain text (tags stripped) and rendered by React (auto-escaped). CSV export guards against formula injection | |
| Uploads | 8 MB cap. The real image is verified with Pillow. JPEG/PNG/WEBP only. Re-encoded to WEBP (strips metadata and payloads). Server-generated paths | `services/media.py` |
| Requests | 10 MB body cap, rate limits on contact (5/h per IP) and enquiries (20/h per customer), idempotency keys | |
| Errors | Generic 500 with a `request_id`. Stack traces only in server logs | |
| Headers | `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, API CSP, HSTS when `APP_ENV=production`. The SPA's CSP is set at Nginx (docs/DEPLOYMENT.md) | |
| CORS | Explicit `CORS_ORIGINS` list in production (same-origin deployment needs none) | |
| Secrets | Env vars only. `.gitignore` blocks `.env`. CI runs gitleaks. Separate values per environment | |
| Dependencies | CI runs `pip-audit` and `yarn audit`. Lockfile (`yarn.lock`) committed | |

## Credential rotation
- **Admin password:** Settings → Security. All other sessions are revoked.
- **Mongo user:** create a new Atlas user, update `MONGO_URL`, restart, delete the old user.
- **Google OAuth secret:** add a new secret in Google Cloud, update `GOOGLE_CLIENT_SECRET`, restart, delete the old one.
- **`DEPLOY_WEBHOOK_TOKEN`:** generate one with `openssl rand -hex 32`, update both the server env and the deploy-script env.

## Known limitations
- The rate limiter is in-process. With more than one app instance behind a load balancer, move it to a shared store (Redis) or rate-limit at Nginx.
- Email verification and email-based password recovery require a transactional email provider, which is not configured yet.

Report vulnerabilities privately to the store owner's email.
