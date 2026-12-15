#!/usr/bin/env bash
# Run from the repo root after building asterism:local and setting up Playwright.
set -euo pipefail

size=$(docker image inspect --format '{{.Size}}' asterism:local)
printf 'Image size: %s bytes\n' "$size"

container=$(docker run --rm --init --detach --publish 127.0.0.1::8080 asterism:local)
trap 'docker stop "$container" >/dev/null' EXIT
address=$(docker port "$container" 8080/tcp)

status=$(curl --silent --show-error --max-time 10 --retry 5 --retry-connrefused \
  --output /dev/null --write-out '%{http_code}' "http://$address/healthz")
printf '/healthz HTTP status: %s\n' "$status"
test "$status" = 200

server_pid=$(docker exec "$container" pgrep -x -P 1 httpd)
server_uid=$(docker exec "$container" awk '/^Uid:/ { print $3 }' "/proc/$server_pid/status")
if ! [[ "$server_uid" =~ ^[1-9][0-9]*$ ]]; then
  printf 'Expected a non-root server UID, got %s\n' "$server_uid" >&2
  exit 1
fi
printf 'Server effective UID: %s\n' "$server_uid"

BASE_URL="http://$address" npm run test:e2e -- --project=desktop e2e/step1.spec.ts
