#!/usr/bin/env bash
# Prueba de humo del build del servidor (ADR 0004). Arranca server/dist/main.js como lo hace el
# adaptador de Node.js de Amplify y exige que /api/salud responda 200. Falla si el proceso no
# arranca o se cae: un bundle ESM que no carga deja el preview en 502 en todas las rutas.
# Uso: pnpm --filter @obravecina/server build && bash tests/despliegue/humo-servidor.sh
set -euo pipefail

raiz="$(cd "$(dirname "$0")/../.." && pwd)"
entrada="$raiz/server/dist/main.js"
puerto="${PUERTO_HUMO:-8790}"
intentos=30

if [[ ! -f "$entrada" ]]; then
  echo "Falta $entrada: corre antes el build del servidor." >&2
  exit 1
fi

registro="$(mktemp)"
# Sin OBRAVECINA_NUBE el servidor no usa nube, pero el bundle carga todos sus módulos igual.
env -u OBRAVECINA_NUBE PORT="$puerto" HOST=127.0.0.1 node "$entrada" >"$registro" 2>&1 &
pid=$!
trap 'kill "$pid" 2>/dev/null || true; rm -f "$registro"' EXIT

for ((i = 1; i <= intentos; i++)); do
  if ! kill -0 "$pid" 2>/dev/null; then
    echo "El servidor no arrancó:" >&2
    cat "$registro" >&2
    exit 1
  fi
  estado="$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$puerto/api/salud" || true)"
  if [[ "$estado" == "200" ]]; then
    echo "Servidor arriba: /api/salud respondió 200."
    exit 0
  fi
  sleep 1
done

echo "/api/salud no respondió 200 en ${intentos} s (último estado: ${estado:-ninguno})." >&2
cat "$registro" >&2
exit 1
