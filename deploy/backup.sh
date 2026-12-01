#!/usr/bin/env bash
# Nightly backup of the Utilisight data volume (accounts, sessions, saved companies).
# Safe to run while the app is up: it reads the volume read-only.
set -euo pipefail

VOLUME="${VOLUME:-utilisight_data}"
DEST="${DEST:-/var/backups/utilisight}"
KEEP_DAYS="${KEEP_DAYS:-14}"
STAMP="$(date +%Y-%m-%d-%H%M%S)"

command -v docker >/dev/null || { echo "docker not found" >&2; exit 1; }
docker volume inspect "$VOLUME" >/dev/null 2>&1 || { echo "volume $VOLUME not found" >&2; exit 1; }

mkdir -p "$DEST"
docker run --rm \
  -v "$VOLUME":/data:ro \
  -v "$DEST":/backup \
  alpine:3 sh -c "tar czf /backup/data-$STAMP.tar.gz -C /data ."

# Keep the last $KEEP_DAYS days.
find "$DEST" -name 'data-*.tar.gz' -mtime +"$KEEP_DAYS" -delete

echo "$(date -Is) backup written: $DEST/data-$STAMP.tar.gz ($(du -h "$DEST/data-$STAMP.tar.gz" | cut -f1))"
