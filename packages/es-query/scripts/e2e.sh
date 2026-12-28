#!/usr/bin/env bash
# Local E2E for @orelvo/es-query: ensure the Elasticsearch 8 / 9 and OpenSearch 2 / 3 containers
# are running, then run the suite. Each needs about 1 GB of memory.
#
#   pnpm -F @orelvo/es-query test:e2e          # start (if needed) + run
#   pnpm -F @orelvo/es-query test:e2e:down     # remove the containers
set -euo pipefail

NAMES=(es-query-e2e-es8 es-query-e2e-es9 es-query-e2e-os2 es-query-e2e-os3)
IMAGES=(
  docker.elastic.co/elasticsearch/elasticsearch:8.19.5
  docker.elastic.co/elasticsearch/elasticsearch:9.1.5
  opensearchproject/opensearch:2.19.3
  opensearchproject/opensearch:3.3.0
)
PORTS=(59208 59209 59202 59203)

if [[ "${1:-}" == "--down" ]]; then
  docker rm -f "${NAMES[@]}" >/dev/null 2>&1 || true
  echo "e2e containers removed"
  exit 0
fi

urls=()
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
  urls+=("http://127.0.0.1:${PORTS[$i]}")
done

for i in "${!urls[@]}"; do
  ready=0
  for _ in $(seq 1 120); do
    if curl -fs "${urls[$i]}/_cluster/health" >/dev/null 2>&1; then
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

ES_E2E_URLS="$(IFS=,; echo "${urls[*]}")"
export ES_E2E_URLS
pnpm run vitest:e2e:run "$@"
