#!/usr/bin/env bash
# Prueba de humo del build del servidor (ADR 0004). Arranca server/dist/main.js como lo hace el
# adaptador de Node.js de Amplify y exige que /api/salud responda 200. Con el build de la web
# presente (apps/web/dist/insertar.html), exige también que /insertar/obras/DEMO-0001 sirva el marco
# insertable y que la API pública responda sin caerse (007 US5), que /api/v1/openapi.json responda 200 y que la lectura por CUI no se caiga (008); sin datos
# responde 404, nunca 5xx. Falla si el proceso no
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
    # Marco insertable: solo se exige si existe la web compilada (el servidor lee su insertar.html).
    if [[ -f "$raiz/apps/web/dist/insertar.html" ]]; then
      marco="$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$puerto/insertar/obras/DEMO-0001" || true)"
      if [[ "$marco" != "200" ]]; then
        echo "/insertar/obras/DEMO-0001 respondió $marco (se esperaba 200)." >&2
        cat "$registro" >&2
        exit 1
      fi
      echo "/insertar/obras/DEMO-0001 respondió 200."
    else
      echo "Sin apps/web/dist/insertar.html: no se comprueba /insertar (corre pnpm --filter @obravecina/web build)."
    fi
    # La API pública con el servidor compilado: sin base de datos responde 404 o 503, pero no 500.
    publica="$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$puerto/api/v1/publica/obras/DEMO-0001?lang=es" || true)"
    if [[ "$publica" == "000" || "$publica" =~ ^5(0[0-24-9]|[1-9][0-9]) ]]; then
      echo "/api/v1/publica/obras/DEMO-0001 respondió $publica." >&2
      cat "$registro" >&2
      exit 1
    fi
    echo "/api/v1/publica/obras/DEMO-0001?lang=es respondió $publica."
    # Contrato v1 (008): el documento OpenAPI se sirve sin base de datos y sin sesión.
    openapi="$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$puerto/api/v1/openapi.json" || true)"
    if [[ "$openapi" != "200" ]]; then
      echo "/api/v1/openapi.json respondió $openapi (se esperaba 200)." >&2
      cat "$registro" >&2
      exit 1
    fi
    echo "/api/v1/openapi.json respondió 200."
    # Lectura por CUI: sin base de datos responde 404 o 503, nunca 500 ni sin respuesta.
    resumen="$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$puerto/api/v1/obras/DEMO-0001/resumen" || true)"
    if [[ "$resumen" == "000" || "$resumen" =~ ^5(0[0-24-9]|[1-9][0-9]) ]]; then
      echo "/api/v1/obras/DEMO-0001/resumen respondió $resumen." >&2
      cat "$registro" >&2
      exit 1
    fi
    echo "/api/v1/obras/DEMO-0001/resumen respondió $resumen."
    exit 0
  fi
  sleep 1
done

echo "/api/salud no respondió 200 en ${intentos} s (último estado: ${estado:-ninguno})." >&2
cat "$registro" >&2
exit 1
