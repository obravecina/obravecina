#!/usr/bin/env bash
# T054: el difuminado falso (VITE_DIFUMINADO_FALSO) nunca llega a un build de la web.
# Uso: sin-difuminado-falso.sh apps/web/dist (construido con la variable puesta, el peor caso).
set -euo pipefail
dist="${1:?Falta la carpeta del build}"
[ -f "$dist/index.html" ] || { echo "✗ $dist no tiene un build de la web." >&2; exit 1; }
# El nombre de la variable o el resultado fijo del difuminado falso (regionesDifuminadas: 0).
if grep -rlE 'VITE_DIFUMINADO_FALSO|regionesDifuminadas: ?0([^0-9.]|$)' "$dist"; then
  echo "✗ El difuminado falso llegó al build (archivos arriba)." >&2
  exit 1
fi
echo "✓ Sin difuminado falso en $dist"
