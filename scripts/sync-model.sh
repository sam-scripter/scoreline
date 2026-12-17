#!/usr/bin/env bash
# sync-model.sh: copy ONLY the football_predictor folder from the model owner's
# repository into model/, and record which of his commits it came from.
#
# Run from anywhere:   bash scripts/sync-model.sh
# Then review and commit the result like any other change.

# Stop at the first error (-e), on undefined variables (-u),
# and if any command in a pipe fails (-o pipefail).
set -euo pipefail

UPSTREAM_URL="https://github.com/collochumba/machine_learning_manafrica.git"
UPSTREAM_BRANCH="master"
SUBDIR="football_predictor"

# Work out the repo root from this script's own location,
# so the script works no matter which folder you run it from.
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DEST="$ROOT/model"

# A temporary folder for the download, deleted automatically when the script
# exits (success or failure), thanks to the trap.
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

# Download as little as possible:
#   --depth 1           only the latest commit, no history
#   --filter=blob:none  file contents are fetched only when actually needed
#   --sparse            start with only the top-level files checked out
git clone --quiet --depth 1 --filter=blob:none --sparse \
  --branch "$UPSTREAM_BRANCH" "$UPSTREAM_URL" "$TMP/upstream"

# Now check out just the one folder we want (Git downloads only its files).
git -C "$TMP/upstream" sparse-checkout set "$SUBDIR"

# The exact commit we are copying, e.g. 5a7c6627cd...
COMMIT="$(git -C "$TMP/upstream" rev-parse HEAD)"

# Replace model/ with a fresh copy, so files he deleted disappear here too.
rm -rf "$DEST"
cp -R "$TMP/upstream/$SUBDIR" "$DEST"

# Remove what must never land in our PUBLIC repo, or that the worker rebuilds itself:
#   .env                    his secrets
#   cache/, data/           downloaded data and his local SQLite history
#   backup_before_fix/, training_backups/   old copies of the model files
rm -rf "$DEST/.env" "$DEST/cache" "$DEST/data" \
       "$DEST/backup_before_fix" "$DEST/training_backups"
# Compiled Python files, lock files and logs from his machine.
find "$DEST" -type d -name "__pycache__" -prune -exec rm -rf {} +
find "$DEST" -type f \( -name "*.lock" -o -name "*.log" \) -delete

# Record the source commit. The worker will read this file and tag
# every prediction with it as the model version.
echo "$COMMIT" > "$DEST/UPSTREAM_COMMIT"

echo "Synced $SUBDIR at commit ${COMMIT:0:7} into model/"