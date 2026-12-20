#!/usr/bin/env bash
# Baterías de contrato contra el stack de Docker (001/research.md D-14; T029, T077, T101).
# Levanta PostgreSQL, PostgREST y el almacén de fotos (SeaweedFS) con credenciales de un solo
# uso, corre packages/adapters-local/src/docker.test.ts y al terminar borra los contenedores y
# sus datos, que son solo de esta prueba (proyecto de Compose "obravecina-pruebas-docker").
set -euo pipefail

raiz="$(cd "$(dirname "$0")/../.." && pwd)"
compose=(docker compose -f "$raiz/platform/docker/compose.yaml" -p obravecina-pruebas-docker)

OBRAVECINA_PG_PORT="${OBRAVECINA_PG_PORT:-54349}"
OBRAVECINA_POSTGREST_PORT="${OBRAVECINA_POSTGREST_PORT:-3019}"
OBRAVECINA_S3_PORT="${OBRAVECINA_S3_PORT:-18343}"
OBRAVECINA_S3_ACCESS_KEY="prueba-$(openssl rand -hex 8)"
OBRAVECINA_S3_SECRET_KEY="$(openssl rand -hex 24)"
PGRST_JWT_SECRET="$(openssl rand -hex 32)"
export OBRAVECINA_PG_PORT OBRAVECINA_POSTGREST_PORT
export OBRAVECINA_S3_PORT OBRAVECINA_S3_ACCESS_KEY OBRAVECINA_S3_SECRET_KEY PGRST_JWT_SECRET
export OBRAVECINA_S3_ENDPOINT="http://127.0.0.1:${OBRAVECINA_S3_PORT}"
export OBRAVECINA_S3_BUCKET="obravecina-fotos-prueba"
export OBRAVECINA_POSTGREST_URL="http://127.0.0.1:${OBRAVECINA_POSTGREST_PORT}"
export OBRAVECINA_CONTRATO_PUNTO="K7MPQ2RX"

limpiar() { "${compose[@]}" --profile completo down -v --remove-orphans >/dev/null 2>&1 || true; }
trap limpiar EXIT

# Docker Hub a veces rechaza el pull anónimo; un logout limpia credenciales viejas.
docker logout >/dev/null 2>&1 || true

"${compose[@]}" up -d --build --wait db

psql_db() { "${compose[@]}" exec -T db psql -v ON_ERROR_STOP=1 -q -U postgres -d obravecina "$@"; }

esperar_postgres() {
  local intento
  for intento in $(seq 1 60); do
    if "${compose[@]}" exec -T db pg_isready -q -h 127.0.0.1 -U postgres -d obravecina &&
      "${compose[@]}" exec -T db psql -q -h 127.0.0.1 -U postgres -d obravecina -c 'select 1' \
        >/dev/null 2>&1; then
      return 0
    fi
    sleep 1
  done
  echo "PostgreSQL no quedó listo a tiempo." >&2
  return 1
}
esperar_postgres

psql_db < "$raiz/platform/docker/auth.sql"
shopt -s nullglob
for migracion in "$raiz"/migrations/*.sql; do
  echo "Migración: $(basename "$migracion")"
  psql_db < "$migracion"
done

"${compose[@]}" --profile completo up -d --wait almacen postgrest

esperar_postgrest() {
  local intento
  for intento in $(seq 1 60); do
    if curl -fsS -o /dev/null "http://127.0.0.1:${OBRAVECINA_POSTGREST_PORT}/" 2>/dev/null; then
      return 0
    fi
    sleep 1
  done
  echo "PostgREST no quedó listo a tiempo." >&2
  "${compose[@]}" --profile completo logs postgrest >&2 || true
  return 1
}
esperar_postgrest

cd "$raiz"
pnpm exec vitest run packages/adapters-local/src/docker.test.ts tests/contrato/puertos-008.test.ts tests/contrato/api-v1.contrato.test.ts tests/contrato/operador-aislamiento.contrato.test.ts tests/carga/csv-500.test.ts
