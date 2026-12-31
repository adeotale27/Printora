# Deployment: Oracle Cloud Infrastructure (OCI)

> **Nothing has been deployed to OCI.** Follow this plan only after you have inspected the VM and the owner has approved it. Never touch StrikLenz or any other existing service.

## 1. Inspect first (read-only)
```bash
uname -a; lsb_release -a; nproc; free -h; df -h
sudo ss -ltnp                       # ports already in use
systemctl list-units --type=service --state=running
ls /etc/nginx/sites-enabled/; sudo nginx -T | grep server_name
sudo firewall-cmd --list-all 2>/dev/null || sudo iptables -S
```
Write down a free internal port (for example `8101`, after checking it isn't listed) and confirm there is at least 1 GB RAM and 2 GB disk free.

## 2. Isolated layout
```
/opt/printora/releases/<git-sha>/   # one checkout per release
/opt/printora/current -> releases/<sha>
/opt/printora/shared/backend.env    # chmod 600, owner printora
/opt/printora/shared/venv/
```
```bash
sudo useradd --system --home /opt/printora --shell /usr/sbin/nologin printora
sudo mkdir -p /opt/printora/{releases,shared} && sudo chown -R printora: /opt/printora
```

## 3. Environment (`/opt/printora/shared/backend.env`)
Copy `backend/.env.example` and set:
- `APP_ENV=production`, `COOKIE_SECURE=true`.
- `MONGO_URL` (Atlas), `DB_NAME=printora`.
- `FRONTEND_URL` and `CORS_ORIGINS` set to the frontend origin. Email/password sign-in requires no additional auth configuration. To enable Google, set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_REDIRECT_URI` to the callback URL served through the frontend's same-origin `/api` proxy.
- Object storage key (or move to OCI Object Storage; see the storage note below).
- `ADMIN_EMAIL` and `ADMIN_BOOTSTRAP_PASSWORD` (first run only).
- `DEPLOY_WEBHOOK_TOKEN` and `CORS_ORIGINS=https://YOUR_DOMAIN`.
- **Never** set `CUSTOMER_TEST_TOKEN`: the server refuses to start if it is present in production.

## 4. systemd: `scripts/deploy/printora.service`
Copy it to `/etc/systemd/system/printora.service` and set the port, then:
```bash
sudo systemctl daemon-reload && sudo systemctl enable --now printora
```

## 5. Nginx: `scripts/deploy/nginx-printora.conf`
A separate `server` block for the Printora domain only. It serves `/opt/printora/current/frontend/build`, proxies `/api/` to `127.0.0.1:<port>`, and sets CSP, HSTS and security headers. Get a certificate with `sudo certbot --nginx -d YOUR_DOMAIN`. Test with `sudo nginx -t` **before** reloading. A reload doesn't interrupt other sites.

## 6. Firewall
Open only 80 and 443, if they aren't already open. The app port stays bound to 127.0.0.1. In the OCI console, the Security List or NSG also needs ingress for 80 and 443.

## 7. Deploy and roll back
- `scripts/deploy/deploy.sh <git-sha>`:
  1. Fetches the tag or commit, creates a venv, installs requirements, builds the frontend and runs the tests.
  2. Switches `current`, restarts `printora` and checks `/api/health/ready`.
  3. Records the real result through `/api/admin/deployments/record`.
  4. **If the health check fails, it automatically switches back to the previous release.**
- `scripts/deploy/rollback.sh <git-sha>` points `current` at an earlier validated release, restarts, health-checks and records `rolled_back`.
- The Versions & deployments page reads release details from `VERSION`, Git metadata, or the per-release `backend/.release` file. Vercel production deployments are recorded once when the page is first opened (the timestamp is first-seen, not the exact deploy time); older deployments are not backfilled.
- Releases: `git tag -a v0.1.0 -m "..." && git push --tags`, and update CHANGELOG.md and VERSION.

## Storage note
Media goes through `backend/storage.py` (`put_object`/`get_object`). To use OCI Object Storage instead, re-implement those two functions with the OCI SDK or an S3-compatible endpoint. Nothing else changes.

## Emergent hosting
The app can also be published directly on Emergent with the **Deploy** button. No Clerk keys are needed. Configure Google OAuth backend variables to enable Google sign-in; email/password sign-in works with MongoDB alone.
