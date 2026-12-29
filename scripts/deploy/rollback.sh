#!/usr/bin/env bash
# Usage: rollback.sh <sha>. Points `current` at a previously built and validated release.
set -euo pipefail
SHA="${1:?sha required}"; APP=/opt/printora; PORT="${PRINTORA_PORT:?set PRINTORA_PORT}"
set -a; . $APP/shared/backend.env; set +a
[ -d "$APP/releases/$SHA" ] || { echo "release $SHA not found in $APP/releases"; exit 1; }
ln -sfn "$APP/releases/$SHA" $APP/current && sudo systemctl restart printora
for i in $(seq 1 30); do
  if curl -sf "http://127.0.0.1:$PORT/api/health/ready" >/dev/null; then
    curl -s -X POST "http://127.0.0.1:$PORT/api/admin/deployments/record" -H "Authorization: Bearer $DEPLOY_WEBHOOK_TOKEN" -H 'Content-Type: application/json' \
      -d "{\"version\":\"$(cat $APP/current/VERSION)\",\"commit_sha\":\"$SHA\",\"status\":\"rolled_back\",\"notes\":\"manual rollback\"}"; echo; exit 0
  fi; sleep 2
done
echo "rollback target failed health check"; exit 1
