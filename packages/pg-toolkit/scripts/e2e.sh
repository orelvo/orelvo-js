#!/usr/bin/env bash
# Local E2E for @orelvo/pg-toolkit: PostgreSQL 11.16, 16 and 18.7 without TLS, and one 18.7
# that accepts TLS only, then the vitest e2e suite. Needs docker and openssl.
#
# Usage:
#   pnpm -F @orelvo/pg-toolkit test:e2e          # start (if needed) + run
#   pnpm -F @orelvo/pg-toolkit test:e2e:stop     # stop the containers, keep them
set -euo pipefail

cd "$(dirname "$0")/.."
NAMES=(pg-toolkit-e2e-pg11 pg-toolkit-e2e-pg16 pg-toolkit-e2e-pg18 pg-toolkit-e2e-tls)

if [[ "${1:-}" == "--stop" ]]; then
  docker stop "${NAMES[@]}"
  exit 0
fi

CERTS="$PWD/.test/e2e-certs"
if [[ ! -f "$CERTS/pg_hba.conf" ]]; then
  mkdir -p "$CERTS"
  (
    cd "$CERTS"
    for ca in ca other-ca; do
      openssl req -x509 -newkey rsa:2048 -nodes -days 3650 -subj "/CN=pg-toolkit $ca" -keyout "$ca.key" -out "$ca.crt"
    done
    printf 'subjectAltName=DNS:localhost\n' >server.ext
    printf 'extendedKeyUsage=clientAuth\n' >client.ext
    for pair in server:localhost client:cert_user; do
      name="${pair%%:*}"
      openssl req -newkey rsa:2048 -nodes -subj "/CN=${pair##*:}" -keyout "$name.key" -out "$name.csr"
      openssl x509 -req -in "$name.csr" -CA ca.crt -CAkey ca.key -CAcreateserial -days 3650 -extfile "$name.ext" -out "$name.crt"
    done
    printf '%s\n' 'local all all trust' 'hostssl all cert_user all cert' 'hostssl all all all scram-sha-256' >pg_hba.conf
  ) 2>/dev/null
fi

ensure() { # name image port [docker run options...] [-- command...]
  local name=$1 image=$2 port=$3
  shift 3
  local options=()
  while [[ $# -gt 0 && "$1" != "--" ]]; do
    options+=("$1")
    shift
  done
  [[ $# -gt 0 ]] && shift
  if [[ -z "$(docker ps -aq --filter "name=^$name$")" ]]; then
    docker run -d --name "$name" -e POSTGRES_PASSWORD=e2e -p "127.0.0.1:$port:5432" ${options[@]+"${options[@]}"} "$image" "$@" >/dev/null
  else
    docker start "$name" >/dev/null
  fi
}

ensure "${NAMES[0]}" postgres:11.16 54511
ensure "${NAMES[1]}" postgres:16-alpine 54516
ensure "${NAMES[2]}" postgres:18.7-alpine 54518
# PostgreSQL wants to own its key, so it gets a copy of the mounted files.
ensure "${NAMES[3]}" postgres:18.7-alpine 54519 -v "$CERTS:/certs:ro" -- sh -c '
  mkdir -p /tls && cp /certs/ca.crt /certs/server.crt /certs/server.key /certs/pg_hba.conf /tls/
  chown -R postgres /tls && chmod 600 /tls/server.key
  exec docker-entrypoint.sh postgres -c ssl=on -c ssl_ca_file=/tls/ca.crt \
    -c ssl_cert_file=/tls/server.crt -c ssl_key_file=/tls/server.key -c hba_file=/tls/pg_hba.conf'

for name in "${NAMES[@]}"; do
  ready=0
  for _ in $(seq 1 60); do
    # Over TCP: the temporary server of the first start listens on the socket only.
    if docker exec "$name" pg_isready -h 127.0.0.1 -U postgres >/dev/null 2>&1; then
      ready=1
      break
    fi
    sleep 1
  done
  if [[ $ready -ne 1 ]]; then
    echo "$name not ready after 60s" >&2
    exit 1
  fi
done

docker exec "${NAMES[3]}" psql -U postgres -qc "DO \$\$ BEGIN CREATE ROLE cert_user LOGIN CREATEDB; EXCEPTION WHEN duplicate_object THEN NULL; END \$\$"

export PG_E2E_CERTS="$CERTS"
export PG_E2E_TLS_URL="postgres://postgres:e2e@localhost:54519/postgres"
PG_E2E_URLS="$(printf 'postgres://postgres:e2e@localhost:%s/postgres,' 54511 54516 54518)"
export PG_E2E_URLS
pnpm run vitest:e2e:run "$@"
