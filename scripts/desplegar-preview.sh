#!/usr/bin/env bash
# Compila en esta máquina y despliega a preview con --prebuilt (ADR 0004).
#
# El build en la nube de Amplify falla con INTERNAL_SERVICE_ERROR. Este script hace lo mismo que
# deploy.install y deploy.build de amplify.jsonc, pero en local, y sube .amplify/ ya compilado.
# --prebuilt también sube amplify.jsonc (con backend.auth) y migrations/.
#
# Solo despliega a preview. Lo corre Marco: ningún agente despliega (principio XII).
# Uso: scripts/desplegar-preview.sh
set -euo pipefail

PERFIL="obravecina"
ENTORNO="preview"

cd "$(dirname "$0")/.."

if [ -n "$(git status --porcelain)" ]; then
  echo "Hay cambios sin commit. Despliega solo código con commit:" >&2
  git status --short >&2
  exit 1
fi

# El servidor corre en Node.js 24 en Amplify; se compila con la misma versión.
version_node="$(node -p 'process.versions.node.split(".")[0]')"
if [ "$version_node" != "24" ]; then
  echo "Se necesita Node 24 y hay Node $(node -v). Prueba: fnm use 24" >&2
  exit 1
fi

echo "Rama: $(git branch --show-current)  Commit: $(git log --oneline -1)"

# Igual que deploy.install (corepack ya está activo en esta máquina).
pnpm install --frozen-lockfile

# Igual que deploy.build. El adaptador corre "pnpm build" por su cuenta y después empaqueta en
# .amplify/.
pnpm exec adapter-nodejs build --entrypoint server/dist/main.js --route /api --static-dir apps/web/dist

aws amplifygen3 deploy -e "$ENTORNO" --prebuilt --profile "$PERFIL"
