#!/usr/bin/env bash
# Local E2E for @orelvo/es-client: the adapters with the real clients against Elasticsearch 8 / 9 and
# OpenSearch 2 / 3. Each server needs about 1 GB of memory. The containers have the names and ports
# of the @orelvo/es-query E2E, so both suites share them.
#
#   pnpm -F @orelvo/es-client test:e2e          # start (if needed) + run
#   pnpm -F @orelvo/es-client test:e2e:down     # stop the containers
set -euo pipefail
cd "$(dirname "$0")/.."

NAMES=(es-query-e2e-es8 es-query-e2e-es9 es-query-e2e-os2 es-query-e2e-os3)
IMAGES=(
  docker.elastic.co/elasticsearch/elasticsearch:8.19.5
  docker.elastic.co/elasticsearch/elasticsearch:9.1.5
  opensearchproject/opensearch:2.19.3
  opensearchproject/opensearch:3.3.0
)
PORTS=(59208 59209 59202 59203)

if [[ "${1:-}" == "--down" ]]; then
  docker stop "${NAMES[@]}"
  exit 0
fi

# Not devDependencies: the 9.x client needs Node.js 22, and engine-strict would ask that of every contributor.
export ES_E2E_CLIENTS="$PWD/node_modules/.cache/es-client-e2e"
mkdir -p "$ES_E2E_CLIENTS"
[[ -f "$ES_E2E_CLIENTS/package.json" ]] || echo '{ "private": true }' >"$ES_E2E_CLIENTS/package.json"
npm install --prefix "$ES_E2E_CLIENTS" --ignore-scripts --no-audit --no-fund --loglevel=error \
  es8@npm:@elastic/elasticsearch@8.19.2 es9@npm:@elastic/elasticsearch@9.6.1 \
  os2@npm:@opensearch-project/opensearch@2.14.0 os3@npm:@opensearch-project/opensearch@3.10.0

for i in "${!NAMES[@]}"; do
  # Each product refuses to start on a setting of the other one.
  if [[ "${NAMES[$i]}" == *-os* ]]; then
    env=(-e DISABLE_SECURITY_PLUGIN=true -e "OPENSEARCH_JAVA_OPTS=-Xms512m -Xmx512m")
  else
    env=(-e xpack.security.enabled=false -e "ES_JAVA_OPTS=-Xms512m -Xmx512m")
  fi
  docker start "${NAMES[$i]}" >/dev/null 2>&1 ||
    docker run -d --name "${NAMES[$i]}" -p "127.0.0.1:${PORTS[$i]}:9200" \
      -e discovery.type=single-node -e cluster.routing.allocation.disk.threshold_enabled=false \
      "${env[@]}" "${IMAGES[$i]}" >/dev/null
done

for i in "${!NAMES[@]}"; do
  ready=0
  for _ in $(seq 1 120); do
    if curl -fs "http://127.0.0.1:${PORTS[$i]}/_cluster/health" >/dev/null 2>&1; then
      ready=1
      break
    fi
    sleep 1
  done
  if [[ $ready -ne 1 ]]; then
    echo "${NAMES[$i]} not ready after 120s" >&2
    exit 1
  fi
done

# client@server. Elasticsearch 8 refuses the requests of the 9.x client (media_type_header_exception).
export ES_E2E_TARGETS="es8@http://127.0.0.1:59208,es8@http://127.0.0.1:59209,es9@http://127.0.0.1:59209,os2@http://127.0.0.1:59202,os3@http://127.0.0.1:59202,os2@http://127.0.0.1:59203,os3@http://127.0.0.1:59203"
pnpm run vitest:e2e:run "$@"
