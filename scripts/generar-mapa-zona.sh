#!/usr/bin/env bash
# 015 D-209. La descarga remota es un paso manual de quien opera la instalación.
set -euo pipefail
export LC_ALL=C

fallar() { printf '%s\n' "$1" >&2; exit 1; }
uso='Uso: scripts/generar-mapa-zona.sh --bbox oeste,sur,este,norte --nombre nombre [--fuente archivo]'
bbox=''
nombre=''
fuente=''
while (( $# )); do
  [[ $# -ge 2 && -n "$2" ]] || fallar "$uso"
  case "$1" in
    --bbox) [[ -z "$bbox" ]] || fallar "$uso"; bbox=$2 ;;
    --nombre) [[ -z "$nombre" ]] || fallar "$uso"; nombre=$2 ;;
    --fuente) [[ -z "$fuente" ]] || fallar "$uso"; fuente=$2 ;;
    *) fallar "$uso" ;;
  esac
  shift 2
done
[[ -n "$bbox" && -n "$nombre" ]] || fallar "$uso"
[[ "$nombre" =~ ^[a-z0-9][a-z0-9-]{0,62}$ ]] || fallar 'Nombre de mapa inválido.'
for herramienta in node pnpm git pmtiles; do
  command -v "$herramienta" >/dev/null || fallar "Falta la herramienta $herramienta."
done
node -e '
  const valores = process.argv[1].split(",");
  const [o,s,e,n] = valores.map(Number);
  if (valores.length !== 4 || !valores.every(v => /^-?\d+(\.\d+)?(e[+-]?\d+)?$/i.test(v))
      || !(o >= -180 && o < e && e <= 180 && s >= -90 && s < n && n <= 90)) process.exit(1);
' -- "$bbox" || fallar 'Límites inválidos. Usa oeste,sur,este,norte.'

carpeta=apps/web/public/mapas
destino="$carpeta/$nombre.pmtiles"
[[ -f scripts/generar-mapa-zona.sh && -d "$carpeta" ]] || fallar 'Ejecuta desde la raíz del repositorio.'
for tramo in apps apps/web apps/web/public "$carpeta" "$destino"; do
  [[ ! -L "$tramo" ]] || fallar 'La salida no admite enlaces simbólicos.'
done
[[ ! -d "$destino" ]] || fallar 'La ruta de salida es una carpeta.'
git check-ignore -q -- "$destino" || fallar 'Git no ignora el destino. No se generó el archivo.'

if [[ -z "$fuente" ]]; then
  fecha=$(node -p 'new Date(Date.now()-86400000).toISOString().slice(0,10).replaceAll("-","")')
  fuente="https://build.protomaps.com/$fecha.pmtiles"
elif [[ "$fuente" != https://* && ! -f "$fuente" ]]; then
  fallar 'La fuente local no existe.'
fi
[[ "$fuente" != -* ]] || fallar 'Fuente inválida.'

# Validar antes de reemplazar un mapa ya vinculado.
temporal=$(mktemp -d "$carpeta/.extracto.XXXXXXXX")
archivo="$temporal/$nombre.pmtiles"
limpiar() {
  if [[ -f "$archivo" || -L "$archivo" ]]; then unlink "$archivo"; fi
  rmdir "$temporal"
}
trap limpiar EXIT
pmtiles extract "$fuente" "$archivo" --bbox="$bbox" --maxzoom=15 || fallar 'No se pudo extraer la zona.'
[[ -s "$archivo" && ! -L "$archivo" ]] || fallar 'Falta el extracto.'
pnpm --silent mapas:validar "$archivo" "$bbox" || fallar 'El extracto no pasó la validación.'
bytes=$(wc -c < "$archivo" | tr -d '[:space:]')
mv "$archivo" "$destino"
printf 'Ruta: /mapas/%s.pmtiles\nBytes: %s\nBbox: %s\n' "$nombre" "$bytes" "$bbox"
