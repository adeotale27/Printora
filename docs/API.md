# API reference
Base path `/api`. Errors return `{detail, request_id}`; validation errors also return `errors[]`. Interactive docs at `/api/docs` (disabled when `APP_ENV=production`).

## Public (no auth)
| Method | Path | Notes |
|---|---|---|
| GET | /health/live, /health/ready | Liveness, and readiness (DB ping) |
| GET | /public/site | Public settings, content, resolved currency + options |
| POST | /public/currency `{currency}` | Sets the HTTP-only `printora_currency` cookie |
| GET | /public/home | Categories, featured, new arrivals, bestsellers (only with real sales), active campaign. **No prices** |
| GET | /public/articles, /public/articles/{slug} | Journal |
| POST | /public/contact | Rate-limited to 5/h per IP |
| GET | /media/{id}/{large\|thumb} | Image bytes (WEBP), immutable cache |
| GET | /auth/config | `{provider}` |
| GET | /auth/google/start, /auth/google/callback | Only when `CUSTOMER_AUTH_PROVIDER=google` |

## Customer (Clerk Bearer token, or Google-mode cookie)
| Method | Path | Notes |
|---|---|---|
| GET | /auth/me, /account/me | Profile |
| GET | /catalog/facets | Categories, materials, colours, whether bestselling sort is available |
| GET | /catalog/products | `q, category, material, colour, availability, sale_only, featured, new_arrival, min_price, max_price (display currency), sort, page, page_size` |
| GET | /catalog/products/{slug} | Detail + related |
| GET | /catalog/sale | Discounted products + active campaigns |
| POST | /coupons/validate | Preview the requested coupon discount |
| POST | /enquiries | Header `Idempotency-Key`. Returns the enquiry + `whatsapp_url` |
| GET | /account/enquiries | Own history |
| PUT | /account/preferences | Preferred currency |

## Admin (cookie `printora_admin` + `X-CSRF-Token` on writes)
Auth: `POST /admin/auth/login`, `GET /admin/auth/me`, `POST /admin/auth/logout`, `POST /admin/auth/logout-all`, `POST /admin/auth/password`.
Products: `GET/POST /admin/products`, `GET/PUT/DELETE /admin/products/{id}`, `POST /admin/products/{id}/status`, `POST /admin/products/{id}/duplicate`, `POST /admin/products/{id}/images` (multipart, max 5), `PUT /admin/products/{id}/images` (order/alt/remove), `POST /admin/products/{id}/images/{media_id}/replace`, `GET /admin/products/{id}/history`, `POST /admin/products/{id}/history/{v}/restore`, `POST /admin/pricing/preview`.
Media: `POST /admin/media` (purpose: content|category|campaign|article|brand).
Categories: `GET/POST /admin/categories`, `PUT/DELETE /admin/categories/{id}`, `POST /admin/categories/reorder`.
Campaigns: `GET/POST /admin/campaigns`, `POST /admin/campaigns/preview`, `PUT/DELETE /admin/campaigns/{id}`.
Coupons: `GET/POST /admin/coupons`, `PUT/DELETE /admin/coupons/{id}` (delete archives the coupon).
Enquiries: `GET /admin/enquiries`, `GET /admin/enquiries/export.csv`, `PATCH /admin/enquiries/{id}` `{status, note, confirmed_amount_minor, confirmed_currency}`, `GET /admin/contact-messages`.
Customers: `GET /admin/customers`, `GET/PATCH /admin/customers/{id}`.
Journal: `GET/POST /admin/articles`, `PUT/DELETE /admin/articles/{id}`.
Site: `GET/PUT /admin/content`, `GET/PUT /admin/settings`, `POST /admin/fx/refresh`.
Ops: `GET /admin/dashboard`, `GET /admin/audit`, `POST /admin/audit/{id}/restore`, `GET /admin/system/health`, `GET /admin/system/errors`, `GET /admin/releases`, `POST /admin/deployments/rollback-request`.
Deploy hook: `POST /admin/deployments/record` with `Authorization: Bearer $DEPLOY_WEBHOOK_TOKEN`.
