#!/usr/bin/env bash
# Updates the running site to the latest code (or to a given commit/tag) and waits until it is healthy.
# Used by the GitHub "Deploy" workflow; can also be run by hand on the server:
#   bash deploy/update.sh            # latest code of main (DEPLOY_BRANCH to use another branch)
#   bash deploy/update.sh v1.2.0     # a specific tag or commit (also how you roll back)
# Content (database, uploads) is not touched; a database backup is taken first.
set -euo pipefail
cd "$(dirname "$0")/.."

if docker compose ps --status running --services 2>/dev/null | grep -qx app; then
  echo "Backing up the database..."
  docker compose exec -T app npm run backup || echo "Backup failed; continuing (check data/backups)."
fi

git fetch --prune --tags origin
if [ -n "${1:-}" ]; then
  git checkout --detach "$1"
else
  git checkout -q "${DEPLOY_BRANCH:-main}"   # also leaves a rolled-back (detached) state
  git pull --ff-only
fi
echo "Now at $(git log -1 --format='%h %s')"

docker compose up -d --build --remove-orphans

echo "Waiting for the site to report healthy..."
for _ in $(seq 1 40); do
  state="$(docker inspect -f '{{.State.Health.Status}}' "$(docker compose ps -q app)" 2>/dev/null || true)"
  if [ "$state" = "healthy" ]; then
    docker image prune -f >/dev/null
    echo "Site is up."
    exit 0
  fi
  sleep 3
done
echo "The site did not become healthy. Recent log:"
docker compose logs --tail 50 app
exit 1
