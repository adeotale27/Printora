# Change checklist

Use this for every feature, fix, refactor, dependency update, or data/model change. Do not mark an item complete until it has been checked.

## Before changing code

- [ ] Read [README.md](../README.md) and [ARCHITECTURE.md](../ARCHITECTURE.md); inspect the relevant implementation, callers, and tests.
- [ ] Trace the end-to-end path affected: React route/component → `/api` request → FastAPI router → service/storage/database, including auth boundaries.
- [ ] Record the intended behavior, affected layers, compatibility constraints, and any migration or rollback requirement.
- [ ] For customer status or workflow changes, verify every public stage, terminal state, privacy check, admin status update and legacy-status alias.
- [ ] For account features, verify customer ownership, empty states, address defaults, saved-product removal and cross-account data isolation.
- [ ] For bulk/admin workflow changes, verify selection limits, no-op updates, status-history updates and assignee/quote validation.
- [ ] For accessibility changes, test keyboard focus, skip links, accessible names, labels, contrast and reduced-motion behavior.
- [ ] For monitoring changes, verify correlation IDs, no sensitive request bodies in traces, webhook failure handling and error-centre persistence.
- [ ] For SEO, reviews or analytics, verify public privacy, published-only content, structured metadata and no personal data in event properties.
- [ ] Check existing patterns and avoid introducing a second implementation of an existing helper.

## While implementing

- [ ] Add or update focused regression tests for each new behavior and its important invalid, empty, failure, and permission-denied cases.
- [ ] Keep public browsing, customer-only actions, and admin-only operations on their intended access boundaries.
- [ ] For UI changes, cover loading/error/empty/success states, keyboard use, responsive layouts, and accessible names.
- [ ] For API/data changes, validate input, preserve API response contracts, update indexes/migrations/seeds as needed, and avoid logging secrets or personal data.
- [ ] Update directly related documentation and examples; do not silently change unrelated behavior.

## Version history

- [ ] Keep the implementation in Git: use a descriptive branch and reviewable commit/PR; never treat the in-app summary as a substitute for source control.
- [ ] Keep [CHANGELOG.md](../CHANGELOG.md) and [backend/CHANGELOG.md](../backend/CHANGELOG.md) synchronized; Vercel packages the backend copy.
- [ ] Keep [VERSION](../VERSION) and [backend/VERSION](../backend/VERSION) synchronized; the backend release test checks both copies.
- [ ] Group release notes under standard `Added`, `Changed`, `Fixed`, `Security`, `Deprecated`, or `Removed` headings. Include a short `**Why:**` for admin-facing summaries.
- [ ] Keep pending work under one `Unreleased` section. When preparing a real release, move those notes under a dated semantic version and update both version files.

```md
## [Unreleased]
### Added
- One concise change. **Why:** The user benefit or problem solved.
```

## Before merging or deploying

- [ ] Run focused tests, then the relevant full regression suite; add tests rather than weakening a failing assertion.
- [ ] Confirm **at least 80% line coverage separately for frontend and backend**. CI must fail below either threshold; do not exclude application code to inflate a score.
- [ ] Run the frontend production build, backend lint/type or syntax checks, and `git diff --check`.
- [ ] Review the final diff for secrets, unrelated edits, migrations, dependency/license changes, feature flags, observability, and deployment configuration.
- [ ] Confirm the changelog note is visible only in the authenticated admin release view, and that rollback/recovery instructions are clear for risky changes.
- [ ] Report test results and any remaining uncovered code or skipped tests honestly.

## Architecture map

- **Frontend:** React SPA under `frontend/src`; route composition is in `App.js`. Store and admin layouts are separate.
- **API boundary:** browser calls use same-origin `/api`; deployment config proxies requests to FastAPI.
- **Backend:** FastAPI routes under `backend/routers` delegate shared business logic to `backend/services`.
- **Persistence/media:** MongoDB access is centralized in `backend/core/db.py`; media bytes use `backend/storage.py` and configured storage backends.
- **Access control:** customer and administrator sessions are separate. Public catalogue reads are anonymous; private customer actions and admin routes must retain their respective guards in both UI and API.
- **Background work:** `backend/jobs.py` owns scheduled work; seed functions in `backend/seed.py` are idempotent.
- **Verification:** backend tests live in `backend/tests`; frontend Jest tests live beside source; GitHub Actions runs build, regression, and coverage checks.
