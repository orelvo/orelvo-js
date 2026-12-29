#!/usr/bin/env bash
# Local E2E for @orelvo/mongo-query: ensure a MongoDB container is running, then run the suite.
#
#   pnpm -F @orelvo/mongo-query test:e2e          # start (if needed) + run
#   pnpm -F @orelvo/mongo-query test:e2e:down     # remove the container
set -euo pipefail

NAME=mongo-query-e2e-mongo8
PORT=57018

if [[ "${1:-}" == "--down" ]]; then
  docker rm -f "$NAME" >/dev/null 2>&1 || true
  echo "e2e container removed"
  exit 0
fi

docker start "$NAME" >/dev/null 2>&1 ||
  docker run -d --name "$NAME" -p "127.0.0.1:$PORT:27017" mongo:8 >/dev/null

# The driver waits for the server by itself (30 s server selection timeout).
export MONGO_E2E_URLS="mongodb://127.0.0.1:$PORT"
pnpm run vitest:e2e:run "$@"
