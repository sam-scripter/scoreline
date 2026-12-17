#!/usr/bin/env bash
# deploy.sh: update Scoreline on the VPS to the latest commit on main.
# Run as the ubuntu user (never root: runbook §12), from anywhere:
#   ~/scoreline/deploy.sh
# GitHub Actions runs this automatically after every push to main.
set -euo pipefail

# Work from the repo folder, wherever the script is called from.
cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")"

# Only one deploy at a time: if two pushes land together, the second waits its turn
# in GitHub (concurrency group) and this lock is a second safety net.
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

# 2. Pull the latest main. --ff-only refuses anything but a clean fast-forward,
#    so the server's history can never silently diverge from GitHub's.
#    DEPLOY_PREV is set only when this script has restarted itself (below),
#    so the log and rollback still refer to the commit that was live before.
PREV="${DEPLOY_PREV:-$(git rev-parse --short HEAD)}"
git fetch --quiet origin main
git merge --ff-only --quiet origin/main
NEW="$(git rev-parse --short HEAD)"

# If this pull changed deploy.sh itself, restart with the NEW version.
# Bash keeps running the copy it started with, so without this, a new deploy
# step would only take effect on the following deploy.
# DEPLOY_REEXEC guards against restarting more than once.
if [ -z "${DEPLOY_REEXEC:-}" ] && ! git diff --quiet "$PREV" "$NEW" -- deploy.sh; then
  log "deploy.sh changed in $NEW; restarting with the new version"
  DEPLOY_REEXEC=1 DEPLOY_PREV="$PREV" exec bash "$(readlink -f "${BASH_SOURCE[0]}")"
fi
log "Deploying $PREV -> $NEW"

# 3. Keep the currently running image as 'previous', for rollback.
#    (On the very first deploy there is none yet, hence the check.)
if docker image inspect scoreline-web:latest >/dev/null 2>&1; then
  docker image tag scoreline-web:latest scoreline-web:previous
fi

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

# 5. Wait up to 90 s for Docker's healthcheck to report the web container healthy.
wait_healthy() {
  local status=""
  for _ in $(seq 1 30); do
    status="$(docker inspect -f '{{.State.Health.Status}}' scoreline_web 2>/dev/null || echo missing)"
    [ "$status" = "healthy" ] && return 0
    sleep 3
  done
  return 1
}

if wait_healthy; then
  log "OK: $NEW is live"
  # Remove untagged leftover images from old builds. Never touches volumes (runbook §12).
  docker image prune -f >/dev/null
  exit 0
fi

# 6. Unhealthy: put the previous image back so the site keeps working.
log "FAILED: $NEW did not become healthy. Rolling back to $PREV."
docker logs --tail 40 scoreline_web || true
if docker image inspect scoreline-web:previous >/dev/null 2>&1; then
  docker image tag scoreline-web:previous scoreline-web:latest
  APP_VERSION="$PREV" docker compose up -d --no-build web
  log "Rolled back to $PREV"
fi
exit 1