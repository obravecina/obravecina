#!/usr/bin/env bash
# Baterías de contrato contra el stack de Docker (001/research.md D-14; T029).
# Levanta el almacén de fotos (SeaweedFS) con credenciales de un solo uso, corre
# packages/adapters-local/src/docker.test.ts y al terminar borra el contenedor y sus datos, que son
# solo de esta prueba (proyecto de Compose "obravecina-pruebas-docker").
set -euo pipefail

raiz="$(cd "$(dirname "$0")/../.." && pwd)"
compose=(docker compose -f "$raiz/platform/docker/compose.yaml" -p obravecina-pruebas-docker
  --profile almacen)

OBRAVECINA_S3_PORT="${OBRAVECINA_S3_PORT:-18343}"
OBRAVECINA_S3_ACCESS_KEY="prueba-$(openssl rand -hex 8)"
OBRAVECINA_S3_SECRET_KEY="$(openssl rand -hex 24)"
export OBRAVECINA_S3_PORT OBRAVECINA_S3_ACCESS_KEY OBRAVECINA_S3_SECRET_KEY
export OBRAVECINA_S3_ENDPOINT="http://127.0.0.1:${OBRAVECINA_S3_PORT}"
export OBRAVECINA_S3_BUCKET="obravecina-fotos-prueba"

limpiar() { "${compose[@]}" down -v --remove-orphans >/dev/null 2>&1 || true; }
trap limpiar EXIT

"${compose[@]}" up -d --wait almacen

cd "$raiz"
pnpm exec vitest run packages/adapters-local/src/docker.test.ts
