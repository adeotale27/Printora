# Changelog
All notable changes follow [Keep a Changelog](https://keepachangelog.com) and semantic versioning. Each release is tagged `vX.Y.Z` in Git.

## [Unreleased] - 2026-12-31
- **Changed:** Added short dated change notes to the admin release screen. **Why:** Admins can see what changed and why without scanning full commit history.
- **Changed:** Added mobile storefront navigation and compact shopping controls. **Why:** Make browsing and key actions easier on phone screens.
- **Changed:** Added frontend and backend coverage reporting with focused release-history regression tests. **Why:** Catch regressions and expose uncovered code instead of relying on builds alone.

## [0.2.0] - 2026-12-29
### Added
- Demo catalogue: 8 published sample objects, each with 2–3 photos and colour options; product discounts, an active "Winter Studio Sale" campaign (20% on Planters and Home Decor), coupon WELCOME10 and a Journal article.
- Email + password sign-in alongside Google (to allow a demo customer account).
- Colour picker with swatches in the product editor; colour swatches on product cards and product pages; hover shows the second photo.
- Quick price/stock editing in the product list; product delete is allowed even with enquiries (enquiries keep their snapshot).
- Optional customer WhatsApp number on enquiries; admin Reply opens a chat with that number. Contact messages can be marked replied or closed.
- Prices round to whole units by default (Settings → Rounding).
### Fixed
- Deleting a duplicated product no longer deletes images shared with the original.
- Rate limiting and lockout use the trusted proxy's client IP (the forwarded-for header can no longer be spoofed to get around them).
- Idempotent enquiry replays return the WhatsApp link; deleted images are dropped from the cache; restoring from the activity log refreshes admin forms.

## [0.1.0] - 2026-12-29
### Added
- Storefront: home, shop (search, filters, sort, pagination), product detail (5-image gallery, lightbox, variants, colours), Sale collection with a countdown shown only when the sale has a real end date, Journal, About, Contact, editable Privacy and Terms pages, account with enquiry history.
- Customer Google sign-in (Emergent-managed Clerk), with a switchable own-Google-OAuth provider.
- Separate admin authentication: Argon2id, hashed sessions, CSRF, lockout, log out of all devices.
- Pricing engine: integer minor units, conversion, regional fixed prices, rounding modes, tax display, rate-outage fallback.
- Product discounts, sale campaigns with a preview and overlap warning, coupons as requested discounts.
- WhatsApp enquiry workflow with idempotency. Statuses, notes, CSV export. Revenue only from confirmed sales.
- Admin: dashboard, products and history restore, image manager, categories, customers, content editor, settings, activity log with restore, system health, error centre, releases.
- Background jobs (campaign status, exchange rates), structured logging, metrics, health endpoints.
- Tests (pytest unit and integration), GitHub Actions CI, and documentation.
