#!/usr/bin/env bash
# Usage: deploy.sh <git-tag-or-sha>. Builds a release, health-checks it, records the REAL outcome, auto-rolls back on failure.
set -euo pipefail
REF="${1:?git ref required}"
APP=/opt/printora; REPO=https://github.com/adeotale27/Printora.git
PORT="${PRINTORA_PORT:?set PRINTORA_PORT}"; ENVF=$APP/shared/backend.env
set -a; . "$ENVF"; set +a
PREV=$(readlink -f $APP/current || true)
TMP=$(mktemp -d); git clone --quiet "$REPO" "$TMP" && git -C "$TMP" checkout --quiet "$REF"
SHA=$(git -C "$TMP" rev-parse HEAD); VERSION=$(cat "$TMP/VERSION"); DEST=$APP/releases/$SHA
COMMIT_DATE=$(git -C "$TMP" log -1 --format=%cI)
COMMIT_MESSAGE=$(git -C "$TMP" log -1 --format=%s)
rm -rf "$DEST"; mv "$TMP" "$DEST"
record() {
  local payload
  payload=$("$APP/shared/venv/bin/python" -c 'import json,sys; v,s,status,notes,build=sys.argv[1:]; print(json.dumps({"version":v,"commit_sha":s,"status":status,"notes":notes,"build_result":build}))' \
    "$VERSION" "$SHA" "$1" "$2" "$3")
  curl --fail --silent --show-error --output /dev/null \
    -X POST "http://127.0.0.1:$PORT/api/admin/deployments/record" \
    -H "Authorization: Bearer ${DEPLOY_WEBHOOK_TOKEN:-}" \
    -H 'Content-Type: application/json' --data "$payload"
}
python3 -m venv $APP/shared/venv && $APP/shared/venv/bin/pip install -q -r "$DEST/backend/requirements.txt"
( cd "$DEST/backend" && $APP/shared/venv/bin/python -m pytest tests/test_pricing.py tests/test_units.py -q -n 0 ) && BUILD="unit tests passed" || { echo "tests failed"; exit 1; }
( cd "$DEST/frontend" && yarn install --frozen-lockfile --silent && REACT_APP_BACKEND_URL="$FRONTEND_URL" yarn build )
printf 'RELEASE_VERSION=%s\nGIT_COMMIT_SHA=%s\nRELEASE_DATE=%s\nRELEASE_COMMIT_MESSAGE=%s\n' \
  "$VERSION" "$SHA" "$COMMIT_DATE" "$COMMIT_MESSAGE" > "$DEST/backend/.release"
ln -sfn "$DEST" $APP/current
sudo systemctl restart printora
for i in $(seq 1 30); do
  if curl -sf "http://127.0.0.1:$PORT/api/health/ready" >/dev/null; then
    if ! record succeeded "deployed $REF" "$BUILD"; then
      echo "WARNING: release is live, but deployment history could not be recorded." >&2
    fi
    echo "OK $SHA"; exit 0
  fi
  sleep 2
done
echo "health check failed; rolling back"
[ -n "$PREV" ] && ln -sfn "$PREV" $APP/current && sudo systemctl restart printora
sleep 5
if ! record failed "health check failed for $REF; rolled back to $(basename "${PREV:-none}")" "$BUILD"; then
  echo "WARNING: failed deployment outcome could not be recorded." >&2
fi
exit 1
