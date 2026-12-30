# Database (MongoDB)

**Money strategy:** every amount is an **integer in minor units** of its currency (paise for INR, cents for USD, yen for JPY with 0 decimals). Field names end in `_minor`. Percentages are plain numbers. Nothing is stored as a float amount.
**IDs:** every document has a string UUID `id`. Mongo's `_id` is never returned by the API. Dates are BSON dates in UTC (`tz_aware` client).

| Collection | Purpose | Key fields | Indexes (purpose) |
|---|---|---|---|
| users | Customers (Google or email identity) | id, provider, provider_user_id, email, optional email_key/password_hash, name, status, preferred_currency | id unique; (provider, provider_user_id) unique for upsert; email_key unique partial for password accounts; email for search; created_at desc for listing |
| admins | Administrators | id, email, password_hash (argon2id), role, active | id unique; email unique |
| admin_sessions | Admin sessions | token_hash, csrf, admin_id, expires_at, last_seen, revoked | token_hash unique (lookup); admin_id (log out all); expires_at TTL (auto-purge) |
| customer_sessions | Own-Google and Printora email sessions | token_hash, user_id, expires_at | token_hash unique; TTL |
| login_attempts | Lockout counters | key, count, locked_until, expires_at | key unique; TTL |
| products | Catalogue, with embedded variants, regional_prices, discount and images[≤5] | id, slug, sku, status, category_id, base_price_minor, base_currency, compare_at_minor, sales_count | id, slug, sku unique; (status, category_id), (status, created_at), (status, featured) for storefront queries; tags |
| categories | Categories | id, slug, sort_order, active, image_media_id | id, slug unique; sort_order |
| sale_campaigns | Campaigns | starts_at, ends_at, scope, product_ids, category_ids, excluded_product_ids, discount_type, discount_value, paused, status | id unique; (starts_at, ends_at) window lookup |
| coupons | Coupons | code, type, value, usage_limit, used_count, per_customer_limit | id unique; code unique |
| enquiries | WhatsApp enquiries, with a price snapshot | reference, customer_id, product_id, quantity, canonical_price, displayed_price, applied_discount, campaign, coupon, status, notes[], confirmed_sale, idempotency_key | id unique; (customer_id, created_at) account history; (status, created_at) admin filter; (customer_id, idempotency_key) unique partial for retries |
| site_settings | `settings`, `content`, `seed_v1` documents | key, value | key unique |
| exchange_rates | Latest provider rates per base currency | base, rates, fetched_at | base unique |
| admin_activity_logs | Audit trail | admin_email, action, entity_type, entity_id, before, after, request_id, restorable | created_at desc; (entity_type, entity_id) |
| product_change_history | Product version snapshots | product_id, version, snapshot | (product_id, version) unique |
| deployments | Real deployment records from the deploy script | version, commit_sha, status | created_at desc |
| media_assets | Image metadata and storage paths (binaries live in object storage) | id, paths.large/thumb, width, height, alt, is_deleted | id unique |
| background_jobs | Job leases and status | name, lease_until, next_run_at, last_status, failures | name unique |
| error_events | Persisted 5xx errors | request_id, path, status | created_at TTL 30 days |
| articles | Journal | slug, published, published_at | id, slug unique; (published, published_at) |
| contact_messages | Contact form | created_at | created_at desc |

**Relationships:** `products.category_id → categories.id`, `products.images[].media_id → media_assets.id`, `enquiries.customer_id → users.id`, `enquiries.product_id → products.id`, `admin_sessions.admin_id → admins.id`, `sale_campaigns.product_ids/category_ids → products/categories`. A category can't be deleted while it has products, and a product with enquiries must be archived rather than deleted.

**Resilience:**
- Pool size: `MONGO_MAX_POOL_SIZE` (50 by default).
- Timeouts: server selection 5 s, connect 5 s, socket 15 s.
- Retryable reads and writes are on.
- `with_retry` gives bounded retries for idempotent operations.
- `max_time_ms` caps catalogue queries.
- Indexes are created at startup (`core/db.py: INDEXES`).
