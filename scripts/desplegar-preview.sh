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

APP="obravecina"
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

# En --prebuilt la web se compila en local: exportamos URL y clave pública del backend de preview.
backend_info_json="$(aws amplifygen3 backend info --app "$APP" --env "$ENTORNO" --profile "$PERFIL" --output json)"
AMPLIFY_BACKEND_URL="$(node -e 'const d = JSON.parse(process.argv[1]); process.stdout.write(d.BackendUrl ?? "");' "$backend_info_json")"
AMPLIFY_BACKEND_PUBLISHABLE_KEY="$(node -e 'const d = JSON.parse(process.argv[1]); process.stdout.write(d.PublishableKey ?? "");' "$backend_info_json")"
if [ -z "$AMPLIFY_BACKEND_URL" ] || [ -z "$AMPLIFY_BACKEND_PUBLISHABLE_KEY" ]; then
  echo "No se pudo obtener BackendUrl o PublishableKey desde aws amplifygen3 backend info." >&2
  exit 1
fi
export AMPLIFY_BACKEND_URL AMPLIFY_BACKEND_PUBLISHABLE_KEY

# >>> 014: origen del bucket de fotos para la CSP del HTML (FR-016, D-195). Sin él, la política
# bloquearía las siluetas firmadas y la subida firmada: el script se detiene antes de compilar,
# nunca sigue en silencio. BUCKET_NAME y BUCKET_REGION los aporta la integración s3 del entorno.
if ! variables_entorno="$(aws amplifygen3 var list --all -e "$ENTORNO" --profile "$PERFIL")"; then
  echo "No se pudieron leer las variables de $ENTORNO para armar OBRAVECINA_CSP_ORIGENES." >&2
  exit 1
fi
OBRAVECINA_CSP_ORIGENES="$(node -e '
  const variables = {};
  for (const linea of process.argv[1].split("\n")) {
    const m = /^([A-Z_][A-Z0-9_]*)=(\S*)/.exec(linea.trim());
    if (m) variables[m[1]] = m[2];
  }
  const bucket = variables.BUCKET_NAME ?? "";
  const region = variables.BUCKET_REGION ?? "";
  // Host virtual con TLS, el que usa el SDK al firmar: nombre compatible con DNS y sin puntos.
  if (!/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket)) process.exit(1);
  if (!/^[a-z]{2}(-[a-z]+)+-[0-9]+$/.test(region)) process.exit(1);
  process.stdout.write(`https://${bucket}.s3.${region}.amazonaws.com`);
' "$variables_entorno")" || OBRAVECINA_CSP_ORIGENES=""
# Solo para el primer despliegue de un entorno nuevo, antes de crear el bucket (su CORS necesita la
# URL del entorno): se pide de forma explícita y se avisa. Sin esa variable, el script se detiene.
if [ -z "$OBRAVECINA_CSP_ORIGENES" ] && [ "${OBRAVECINA_CSP_SIN_FOTOS:-}" = "1" ]; then
  echo "AVISO: OBRAVECINA_CSP_SIN_FOTOS=1: la CSP queda solo con 'self' y las fotos no cargarán." >&2
  echo "Conecta la integración s3 y vuelve a desplegar sin esa variable." >&2
elif [ -z "$OBRAVECINA_CSP_ORIGENES" ]; then
  echo "No se pudo resolver el origen del bucket de fotos para OBRAVECINA_CSP_ORIGENES:" >&2
  echo "falta la integración s3 de $ENTORNO (BUCKET_NAME y BUCKET_REGION) o sus valores no son válidos." >&2
  echo "Revisa: aws amplifygen3 var list --all -e $ENTORNO --profile $PERFIL" >&2
  exit 1
fi
export OBRAVECINA_CSP_ORIGENES
echo "CSP: origen del bucket de fotos resuelto desde la integración s3 de $ENTORNO."
# <<< 014

# Igual que deploy.build. El adaptador corre "pnpm build" por su cuenta y después empaqueta en
# .amplify/.
pnpm exec adapter-nodejs build --entrypoint server/dist/main.js --route /api --static-dir apps/web/dist

# Post-build para Lambda NodeJs-24.x linux/arm64 y fallback SPA.
COMPUTE_DIR=".amplify/compute/default"
COMPUTE_APP="$COMPUTE_DIR/app"
SERVER_NM="$COMPUTE_APP/server/node_modules"
MANIFIESTO=".amplify/deployment-manifest.json"

root_sharp_pkg="$(node -e 'process.stdout.write(require("node:fs").realpathSync("server/node_modules/sharp"))')"
root_sharp_nm="$(dirname "$root_sharp_pkg")"
root_ort_pkg="$(node -e 'process.stdout.write(require("node:fs").realpathSync("server/node_modules/onnxruntime-node"))')"
root_ort_nm="$(dirname "$root_ort_pkg")"

compute_sharp_pkg="$(node -e 'process.stdout.write(require("node:fs").realpathSync(process.argv[1]))' "$SERVER_NM/sharp")"
compute_sharp_nm="$(dirname "$compute_sharp_pkg")"
compute_ort_pkg="$(node -e 'process.stdout.write(require("node:fs").realpathSync(process.argv[1]))' "$SERVER_NM/onnxruntime-node")"

# a. Materializa dependencias JS enlazadas por pnpm dentro de app/server/node_modules/.
mkdir -p "$SERVER_NM/@img"
for dep in detect-libc semver; do
  rm -rf "${SERVER_NM:?}/$dep"
  cp -rL "$root_sharp_nm/$dep" "$SERVER_NM/$dep"
done
rm -rf "${SERVER_NM:?}/onnxruntime-common"
cp -rL "$root_ort_nm/onnxruntime-common" "$SERVER_NM/onnxruntime-common"
rm -rf "${SERVER_NM:?}/@img/colour"
cp -rL "$root_sharp_nm/@img/colour" "$SERVER_NM/@img/colour"

# b. Prepara binarios nativos linux/arm64 de onnxruntime-node y elimina linux/x64.
napi_dir="$(node -e '
  const fs = require("node:fs");
  const base = process.argv[1];
  const encontrada = fs.readdirSync(base).find((d) => d.startsWith("napi-"));
  if (!encontrada) process.exit(1);
  process.stdout.write(encontrada);
' "$root_ort_pkg/bin")"
if [ ! -d "$root_ort_pkg/bin/$napi_dir/linux/arm64" ]; then
  echo "Falta $root_ort_pkg/bin/$napi_dir/linux/arm64 en el workspace." >&2
  exit 1
fi
mkdir -p "$compute_ort_pkg/bin/$napi_dir/linux"
rm -rf "${compute_ort_pkg:?}/bin/$napi_dir/linux/arm64" "${compute_ort_pkg:?}/bin/$napi_dir/linux/x64"
cp -rL "$root_ort_pkg/bin/$napi_dir/linux/arm64" "$compute_ort_pkg/bin/$napi_dir/linux/arm64"

# c. Descarga @img/sharp-linux-arm64 y su @img/sharp-libvips-linux-arm64 exacto (sin fijar versión)
# y copia ambos en .pnpm/sharp@... y en app/server/node_modules/@img/.
tmp_sharp="$(mktemp -d)"
trap 'rm -rf "$tmp_sharp"' EXIT

sharp_version="$(node -e 'process.stdout.write(JSON.parse(require("node:fs").readFileSync(process.argv[1], "utf8")).version)' "$root_sharp_pkg/package.json")"
sharp_arm64_dir="$tmp_sharp/sharp-linux-arm64"
mkdir -p "$sharp_arm64_dir"
sharp_tgz="$(npm pack --silent --pack-destination "$tmp_sharp" "@img/sharp-linux-arm64@${sharp_version}" | tail -n 1)"
tar -xzf "$tmp_sharp/$sharp_tgz" -C "$sharp_arm64_dir" --strip-components=1

libvips_version="$(node -e '
  const pkg = JSON.parse(require("node:fs").readFileSync(process.argv[1], "utf8"));
  const ver = pkg.optionalDependencies && pkg.optionalDependencies["@img/sharp-libvips-linux-arm64"];
  if (!ver) process.exit(1);
  process.stdout.write(ver);
' "$sharp_arm64_dir/package.json")"
if [ -z "$libvips_version" ]; then
  echo "No se encontró optionalDependencies[@img/sharp-libvips-linux-arm64] en @img/sharp-linux-arm64@${sharp_version}." >&2
  exit 1
fi
libvips_arm64_dir="$tmp_sharp/sharp-libvips-linux-arm64"
mkdir -p "$libvips_arm64_dir"
libvips_tgz="$(npm pack --silent --pack-destination "$tmp_sharp" "@img/sharp-libvips-linux-arm64@${libvips_version}" | tail -n 1)"
tar -xzf "$tmp_sharp/$libvips_tgz" -C "$libvips_arm64_dir" --strip-components=1

mkdir -p "$compute_sharp_nm/@img" "$SERVER_NM/@img"
for destino_img in "$compute_sharp_nm/@img" "$SERVER_NM/@img"; do
  rm -rf "${destino_img:?}/sharp-linux-arm64" "${destino_img:?}/sharp-libvips-linux-arm64"
  cp -rL "$sharp_arm64_dir" "$destino_img/sharp-linux-arm64"
  cp -rL "$libvips_arm64_dir" "$destino_img/sharp-libvips-linux-arm64"
done

# d. Copia index.html dentro de compute/default/static/ para que Lambda pueda servir la SPA.
mkdir -p "$COMPUTE_DIR/static"
cp -L ".amplify/static/index.html" "$COMPUTE_DIR/static/index.html"

# e. Mantiene routes[1].fallback apuntando al cómputo default para las rutas cliente de la SPA.
node -e '
  const fs = require("node:fs");
  const ruta = process.argv[1];
  const manifiesto = JSON.parse(fs.readFileSync(ruta, "utf8"));
  if (!Array.isArray(manifiesto.routes) || !manifiesto.routes[1] || manifiesto.routes[1].source !== "^/.*$") {
    console.error("No se encontró routes[1] (^/.*$) en", ruta);
    process.exit(1);
  }
  manifiesto.routes[1].fallback = { kind: "compute", computeName: "default" };
  fs.writeFileSync(ruta, `${JSON.stringify(manifiesto, null, 2)}\n`, "utf8");
' "$MANIFIESTO"

# f. Verifica que los binarios nativos arm64 y el index.html existan antes de subir.
ort_binding="$compute_ort_pkg/bin/$napi_dir/linux/arm64/onnxruntime_binding.node"
if [ ! -f "$ort_binding" ]; then
  echo "Falta onnxruntime_binding.node para linux/arm64: $ort_binding" >&2
  exit 1
fi
if [ -d "$compute_ort_pkg/bin/$napi_dir/linux/x64" ]; then
  echo "Todavía existe linux/x64 en onnxruntime-node." >&2
  exit 1
fi
if [ -z "$(find "$SERVER_NM/@img/sharp-libvips-linux-arm64/lib" -maxdepth 1 -name 'libvips-cpp.so*' -print -quit 2>/dev/null)" ] \
  || [ -z "$(find "$compute_sharp_nm/@img/sharp-libvips-linux-arm64/lib" -maxdepth 1 -name 'libvips-cpp.so*' -print -quit 2>/dev/null)" ]; then
  echo "Falta libvips-cpp.so* para linux/arm64 en sharp." >&2
  exit 1
fi
if [ ! -f "$COMPUTE_DIR/static/index.html" ]; then
  echo "Falta .amplify/compute/default/static/index.html." >&2
  exit 1
fi

aws amplifygen3 deploy -e "$ENTORNO" --prebuilt --profile "$PERFIL"
