#!/usr/bin/env bash
# deploy.sh: update Scoreline on the VPS to the latest commit on main.
# Run as the ubuntu user (never root: runbook §12), from anywhere:
#   ~/scoreline/deploy.sh
# GitHub Actions runs this automatically after every push to main.
set -euo pipefail

# Work from the repo folder, wherever the script is called from.
cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")"

# The containers deploy.sh builds, health-checks and can roll back.
# Each one needs a healthcheck in docker-compose.yml and an image: name.
SERVICES=(web worker)

# Only one deploy at a time.
exec 9>/tmp/scoreline-deploy.lock
flock -n 9 || { echo "Another deploy is already running."; exit 1; }

# Print a timestamped line and append it to deploy.log (ignored by Git: *.log).
log() { echo "[$(date -u '+%Y-%m-%d %H:%M:%S UTC')] $*" | tee -a deploy.log; }

# 1. Refuse if tracked files were edited on the server (runbook §2: server-only
#    settings belong in .env and docker-compose.override.yml, never tracked files).
if ! git diff --quiet || ! git diff --cached --quiet; then
  log "ABORT: tracked files were changed on the server. See: git status"
  exit 1
fi

# 2. Pull the latest main. --ff-only refuses anything but a clean fast-forward.
#    DEPLOY_PREV is set only when this script has restarted itself (below),
#    so the log and rollback still refer to the commit that was live before.
PREV="${DEPLOY_PREV:-$(git rev-parse --short HEAD)}"
git fetch --quiet origin main
git merge --ff-only --quiet origin/main
NEW="$(git rev-parse --short HEAD)"

# If this pull changed deploy.sh itself, restart with the NEW version: bash keeps
# running the copy it started with, so a new step would otherwise only take
# effect on the following deploy. DEPLOY_REEXEC stops it restarting twice.
if [ -z "${DEPLOY_REEXEC:-}" ] && ! git diff --quiet "$PREV" "$NEW" -- deploy.sh; then
  log "deploy.sh changed in $NEW; restarting with the new version"
  DEPLOY_REEXEC=1 DEPLOY_PREV="$PREV" exec bash "$(readlink -f "${BASH_SOURCE[0]}")"
fi
log "Deploying $PREV -> $NEW"

# 3. Keep the currently running images as 'previous', for rollback.
#    (The first time a service is deployed there is none yet, hence the check.)
for s in "${SERVICES[@]}"; do
  if docker image inspect "scoreline-$s:latest" >/dev/null 2>&1; then
    docker image tag "scoreline-$s:latest" "scoreline-$s:previous"
  fi
done

# 4. Build the new images first: a failed build changes nothing.
export APP_VERSION="$NEW"
docker compose build

# 5. Database: make sure it's running and healthy (--wait), then apply any new
#    migrations BEFORE the new code starts, so it finds the tables it expects.
#    If a migration fails, set -e stops the deploy here and the old code keeps running.
docker compose up -d --wait db
bash db/migrate.sh

# 6. Start everything on the new images.
docker compose up -d

# 7. Wait up to 3 minutes for every service's Docker healthcheck to say "healthy".
wait_healthy() {
  local container="scoreline_$1" status=""
  for _ in $(seq 1 60); do
    status="$(docker inspect -f '{{.State.Health.Status}}' "$container" 2>/dev/null || echo missing)"
    [ "$status" = "healthy" ] && return 0
    sleep 3
  done
  log "$container is $status"
  return 1
}

failed=0
for s in "${SERVICES[@]}"; do
  wait_healthy "$s" || failed=1
done

if [ "$failed" -eq 0 ]; then
  log "OK: $NEW is live"
  # Remove untagged leftover images from old builds. Never touches volumes (runbook §12).
  docker image prune -f >/dev/null
  exit 0
fi

# 8. Something is unhealthy: put the previous images back so the site keeps working.
#    (Database migrations are NOT undone; that's why migrations only ever add.)
log "FAILED: $NEW did not become healthy. Rolling back to $PREV."
for s in "${SERVICES[@]}"; do
  docker logs --tail 30 "scoreline_$s" || true
  if docker image inspect "scoreline-$s:previous" >/dev/null 2>&1; then
    docker image tag "scoreline-$s:previous" "scoreline-$s:latest"
  fi
done
APP_VERSION="$PREV" docker compose up -d --no-build "${SERVICES[@]}"
log "Rolled back to $PREV"
exit 1