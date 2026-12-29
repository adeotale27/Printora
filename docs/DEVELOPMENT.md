# Development

- **Branching:** `main` is the default branch. Work on `feature/*` branches and merge through a PR once CI is green. Releases are tags `vX.Y.Z`.
- **Commits:** use Conventional Commits (`feat:`, `fix:`, `docs:`, `chore:`).
- **Backend:** keep business logic in `services/` (pure where you can, as `pricing.py` is). Routers only validate and orchestrate. Add any new query's index to `core/db.py: INDEXES` in the same change.
- **Frontend:** UI only. Never compute prices or discounts in the browser; render what the API returns. Every interactive element gets a `data-testid`.
- **Tests:** `cd backend && python -m pytest`. Unit tests (`test_pricing.py`, `test_units.py`) need nothing. `test_api.py` needs a running API, `ADMIN_EMAIL`/`ADMIN_BOOTSTRAP_PASSWORD` and `CUSTOMER_TEST_TOKEN` (dev only) for the test customer header.
- **Lint:** `ruff check backend`.
- **Money:** always integer minor units. The admin UI converts from major units with `toMinor()`.
