#!/usr/bin/env bash
# Pruebas pgTAP de RLS y grants (001/research.md D-14).
# Levanta un PostgreSQL de prueba con Docker, aplica platform/docker/auth.sql y migrations/ en
# orden, y corre tests/db/*.test.sql con pg_prove. Al terminar borra ese PostgreSQL y sus datos,
# que son solo de esta prueba (proyecto de Compose "obravecina-pruebas").
set -euo pipefail

raiz="$(cd "$(dirname "$0")/../.." && pwd)"
compose=(docker compose -f "$raiz/platform/docker/compose.yaml" -p obravecina-pruebas)
export OBRAVECINA_PG_PORT="${OBRAVECINA_PG_PORT:-54339}"

limpiar() { "${compose[@]}" down -v --remove-orphans >/dev/null 2>&1 || true; }
trap limpiar EXIT

"${compose[@]}" up -d --build --wait db

psql_db() { "${compose[@]}" exec -T db psql -v ON_ERROR_STOP=1 -q -U postgres -d obravecina "$@"; }

# La imagen de PostgreSQL arranca un servidor temporal solo por socket mientras se inicializa, y
# después lo reinicia: `pg_isready` por socket puede decir "listo" antes de tiempo. Se espera por
# TCP, que solo abre el servidor definitivo, y luego a que una consulta funcione.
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

psql_db -c 'create extension if not exists pgtap;'
psql_db < "$raiz/platform/docker/auth.sql"

shopt -s nullglob
for migracion in "$raiz"/migrations/*.sql; do
  echo "Migración: $(basename "$migracion")"
  psql_db < "$migracion"
done

pruebas=("$raiz"/tests/db/*.test.sql)
if [ ${#pruebas[@]} -eq 0 ]; then
  echo "No hay pruebas pgTAP."
  exit 0
fi

"${compose[@]}" exec -T db rm -rf /tmp/pruebas
"${compose[@]}" exec -T db mkdir -p /tmp/pruebas
for prueba in "${pruebas[@]}"; do
  "${compose[@]}" cp "$prueba" "db:/tmp/pruebas/$(basename "$prueba")"
done
"${compose[@]}" exec -T db sh -c 'pg_prove -U postgres -d obravecina /tmp/pruebas/*.test.sql'
