# Auth testing notes
- Owner asked NOT to test Google/Clerk sign-in. Do not attempt Clerk UI sign-in.
- Customer API tests: send header `X-Test-Customer: <CUSTOMER_TEST_TOKEN from /app/backend/.env>` and optional `X-Test-Customer-Id: <name>` (dev-only bypass; never print the token).
- Admin: separate login at /admin/login (see /app/memory/test_credentials.md). Cookie printora_admin (HttpOnly, Secure, Path=/api) + X-CSRF-Token header (csrf_token from login or GET /api/admin/auth/me) on every non-GET.
