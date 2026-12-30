# Printora — PRD

## Problem
A premium store for 3D-printed products. Prices and the catalogue are only visible to signed-in customers (Google OAuth or MongoDB-backed email/password). There is a separate secure admin login (owner: ppahune@printora.com). Orders are taken as WhatsApp enquiries, not online checkout. Products have a strict maximum of 5 images each, stored in Emergent object storage. Stack: React + FastAPI + MongoDB.

## Implemented
- v0.1.0: storefront, admin (products, categories, people, promotions, site content, ops), regional pricing and FX, campaigns, coupons, enquiries, contact form, audit log with restore, health checks, documentation, CI, deploy scripts.
- v0.2.0 (2026-12-29):
  - 8 published demo objects, each with 2–3 photos and colour options.
  - An active Winter Studio Sale (20% off Planters and Home Decor), product discounts, coupon WELCOME10 and a Journal article.
  - Email and password sign-in added next to Google.
  - Admin colour picker, quick price and stock editing, delete always allowed, contact message status, and WhatsApp Reply to the customer's own number.
  - Fixes: shared images on duplicate and delete, X-Forwarded-For spoofing, whole-rupee rounding, idempotent enquiry links.
  - 74 backend tests pass; frontend flows pass in iteration_2.

## Backlog
- P1: hex input for custom colours; admin delete for contact messages and enquiries; stock per colour.
- P2: self-hosted Google OAuth keys; OCI deployment (only after approval); production MongoDB Atlas.
