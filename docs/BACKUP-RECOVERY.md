# Backup & recovery

| Asset | Strategy | RPO | RTO |
|---|---|---|---|
| MongoDB (Atlas) | Atlas Cloud Backup (M10+): continuous point-in-time restore (PITR) with a 7-day window, plus daily snapshots kept 30 days and weekly snapshots kept 12 weeks | ≤ 1 h (PITR: minutes) | ≤ 2 h |
| Media (object storage) | Objects are immutable (UUID paths, soft delete). Mirror weekly to a second bucket (for example OCI Object Storage) with `scripts`, or rely on the provider's durability | ≤ 7 days for the mirror | ≤ 4 h |
| Source code | GitHub `adeotale27/Printora`. Every release tagged | 0 | minutes |
| Configuration | `/opt/printora/shared/backend.env` stored encrypted in a password manager or OCI Vault. Never in Git | change-based | 30 min |

## Procedures
- **Database restore:** Atlas → Cluster → Backup → Restore to a *new* cluster (or a point in time) → check counts of products, enquiries and admins → switch `MONGO_URL` → restart → check `/api/health/ready` and the admin dashboard.
- **Logical export (extra copy):** `mongodump --uri "$MONGO_URL" --db printora --gzip --archive=printora-$(date +%F).gz`. Restore with `mongorestore --gzip --archive=... --nsInclude 'printora.*'`.
- **App rollback:** `scripts/deploy/rollback.sh <previous-sha>` (see DEPLOYMENT.md).
- **Config recovery:** restore `backend.env` from the vault, `chmod 600`, restart.

## Restoration testing
Restore into a staging cluster once a quarter and record the date and result here.
**No restore has been tested yet, so no backup is "verified".**

| Date | Backup | Restored to | Result | By |
|---|---|---|---|---|
| — | — | — | not yet tested | — |
