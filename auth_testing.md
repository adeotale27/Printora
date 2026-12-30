# Auth testing notes
- Customer email/password authentication is covered by `backend/tests/test_customer_email_auth.py`.
- Google OAuth requires real Google credentials and a configured callback URL; automated local tests should mock the provider rather than use a real account.
- Customer API tests may use `X-Test-Customer: <CUSTOMER_TEST_TOKEN>` and optional `X-Test-Customer-Id: <name>` only in development/test. Never print or configure the test token in production.
- Admin uses its separate `/admin/login` flow and `printora_admin` HTTP-only cookie. Non-GET admin requests also require `X-CSRF-Token`.
