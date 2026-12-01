#!/usr/bin/env bash
# Restore a backup tarball into the data volume.
# Stop the app first:  docker compose stop app
set -euo pipefail

ARCHIVE="${1:?usage: restore.sh /var/backups/utilisight/data-YYYY-MM-DD-HHMMSS.tar.gz}"
VOLUME="${VOLUME:-utilisight_data}"

[ -f "$ARCHIVE" ] || { echo "no such file: $ARCHIVE" >&2; exit 1; }
ARCHIVE="$(cd "$(dirname "$ARCHIVE")" && pwd)/$(basename "$ARCHIVE")"

docker run --rm \
  -v "$VOLUME":/data \
  -v "$(dirname "$ARCHIVE")":/backup:ro \
  alpine:3 sh -c "rm -rf /data/* && tar xzf /backup/$(basename "$ARCHIVE") -C /data"

echo "restored $(basename "$ARCHIVE") into volume $VOLUME; start the app again: docker compose start app"
