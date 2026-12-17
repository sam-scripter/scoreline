#!/usr/bin/env bash
# migrate.sh: apply any new SQL files in db/migrations/ to the Scoreline database.
#
# Run from anywhere:  bash db/migrate.sh
# deploy.sh runs it on every deploy, BEFORE starting the new code, so new code
# always finds the tables it expects. Safe to run repeatedly: already-applied
# files are skipped.
set -euo pipefail
shopt -s nullglob    # if there are no .sql files, loop over nothing (not the literal pattern)

# Work from db/, wherever the script is called from.
cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")"
DB_CONTAINER=scoreline_db

# Run psql INSIDE the database container, as the app's database user.
# The container already knows POSTGRES_USER and POSTGRES_DB (from .env via compose),
# so no password or connection details are needed here.
#   -X                    ignore any personal psql settings file
#   -q                    quiet: no "CREATE TABLE" chatter
#   -v ON_ERROR_STOP=1    stop at the first error instead of carrying on
psql_in_db() {
  docker exec -i "$DB_CONTAINER" \
    sh -c 'psql -X -q -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" "$@"' psql "$@"
}

# Bookkeeping table: one row per migration file already applied.
psql_in_db <<'SQL'
SET client_min_messages = warning;   -- hide the 'already exists' notice on later runs
CREATE TABLE IF NOT EXISTS schema_migrations (
    version    text PRIMARY KEY,
    applied_at timestamptz NOT NULL DEFAULT now()
);
SQL

# Which files are new? (-A -t: bare values, one per line)
applied="$(psql_in_db -A -t -c 'SELECT version FROM schema_migrations')"
pending=()
for file in migrations/*.sql; do            # bash sorts these: 001_, 002_, ...
  version="$(basename "$file" .sql)"
  grep -qxF "$version" <<<"$applied" || pending+=("$file")
done

if [ ${#pending[@]} -eq 0 ]; then
  echo "Database schema is up to date."
  exit 0
fi

# Safety copy of the database before changing its structure.
mkdir -p ../backups
dump="../backups/pre-migrate-$(date -u +%Y%m%d-%H%M%S).dump"
docker exec "$DB_CONTAINER" sh -c 'pg_dump -Fc -U "$POSTGRES_USER" "$POSTGRES_DB"' > "$dump"
echo "Backup saved: backups/$(basename "$dump")"

for file in "${pending[@]}"; do
  version="$(basename "$file" .sql)"
  echo "Applying $version ..."
  # The file and its bookkeeping row go in ONE transaction: if any statement
  # fails, nothing from this file is kept and it is not marked as applied.
  { cat "$file"; printf "\nINSERT INTO schema_migrations (version) VALUES ('%s');\n" "$version"; } \
    | psql_in_db --single-transaction
done
echo "Applied ${#pending[@]} migration(s)."