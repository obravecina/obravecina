#!/usr/bin/env bash
# Borra las ramas locales que ya están unidas a main.
#
# Uso:
#   scripts/limpiar-ramas.sh
#
# Lo corre Marco a mano. Ningún agente lo ejecuta (constitución, principio XII).
# - Solo toca ramas locales: nunca borra ramas del remoto.
# - Borra con `git branch -d`, que se niega a borrar una rama sin unir. Nunca usa -D.
# - Muestra la lista y pide confirmación antes de borrar.
set -euo pipefail

RAMA_BASE="main"

# git switch existe desde git 2.23.
version="$(git --version | sed -E 's/^git version ([0-9]+)\.([0-9]+).*/\1 \2/')"
mayor="${version% *}"
menor="${version#* }"
if [ "$mayor" -lt 2 ] || { [ "$mayor" -eq 2 ] && [ "$menor" -lt 23 ]; }; then
  echo "Este script necesita git 2.23 o superior (tienes $(git --version))." >&2
  exit 1
fi

cd "$(git rev-parse --show-toplevel)"

if [ -n "$(git status --porcelain)" ]; then
  echo "Hay cambios sin guardar. Haz commit o guárdalos con git stash antes de limpiar." >&2
  exit 1
fi

git switch "$RAMA_BASE"
git pull --ff-only
git fetch --prune

ramas="$(git for-each-ref --merged "$RAMA_BASE" --format='%(refname:short)' refs/heads/ |
  grep -vx "$RAMA_BASE" || true)"

if [ -z "$ramas" ]; then
  echo "No hay ramas locales unidas a $RAMA_BASE para borrar."
  exit 0
fi

echo
echo "Estas ramas locales ya están unidas a $RAMA_BASE y se borrarán con git branch -d:"
printf '%s\n' "$ramas" | sed 's/^/  - /'
echo
printf '¿Borrarlas? [s/N] '
read -r respuesta
case "$respuesta" in
  s | S | si | sí | SI | Sí) ;;
  *)
    echo "No se borró nada."
    exit 0
    ;;
esac

# Los nombres de rama no pueden tener espacios, así que se pueden recorrer por palabras.
for rama in $ramas; do
  git branch -d "$rama"
done

echo "Listo."
