# Changelog
All notable changes follow [Keep a Changelog](https://keepachangelog.com) and semantic versioning. Each release is tagged `vX.Y.Z` in Git.

## [0.3.0] - 2026-12-31
### Added
- Custom 3D-print requests with project details, reference images, dimensions, and colour preferences. **Why:** Help customers explain made-to-order ideas clearly.
- Customer-facing custom-print status timelines with submitted, reviewing, quoted, approved, printing and shipped stages, plus private reference-and-email lookup. **Why:** Keep customers informed after the studio receives a 3D-print brief.
- Unified customer account with custom-print requests, enquiries, saved products, addresses and confirmed order history. **Why:** Give signed-in customers one place to manage their activity and delivery details.
- Admin bulk request updates, priorities, assignments and quote-builder fields. **Why:** Help the studio process custom-print requests faster and consistently.
- Verified product reviews, material and delivery guidance, sitemap/robots endpoints and product structured metadata. **Why:** Build customer trust and improve search discovery.
- Privacy-safe analytics for searches, product views, request submissions and abandoned briefs, shown on the admin dashboard. **Why:** Surface the main conversion and usability signals without adding third-party tracking.
- Admin daily work queue with urgent, overdue and unassigned custom-print counts plus conversion and abandonment rates. **Why:** Give admins a clear operational priority order.
- Server and frontend error tracing, persistent error events, webhook delivery, and request-correlation IDs in the System health screen. **Why:** Detect and investigate production failures quickly without exposing secrets or payload data.
- Keyboard skip navigation and accessible work-queue controls across admin pages. **Why:** Improve keyboard and screen-reader use.
- Store timezone selection now uses a complete IANA timezone dropdown. **Why:** Prevent typos and make campaign, schedule and date configuration reliable.
- First-party email/password accounts alongside optional Google sign-in. **Why:** Let customers use the store without a third-party identity service.
- Concise, dated release notes in the admin area. **Why:** Make changes and their purpose easy to scan.
- Frontend and backend coverage gates of at least 80%. **Why:** Catch regressions and keep new work testable.

### Changed
- Mobile navigation and shopping controls for smaller screens. **Why:** Make browsing and key actions easier on phones.
- Vercel release metadata now uses the backend project root and deployment-provided commit details. **Why:** Keep release information accurate in split frontend/backend deployments.

### Fixed
- Deployment history recording now handles Vercel production releases idempotently and exposes recording failures. **Why:** Avoid silently losing release history while clearly identifying first-seen timestamps.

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
