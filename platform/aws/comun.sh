# Funciones comunes de crear-bucket.sh y conectar-integraciones.sh (docs/despliegue-aws.md).
# Se carga con `source`; no se ejecuta solo.

REGION="us-east-2"   # Región del proyecto: nada se crea en otra (CLAUDE.md, ADR 0010).
APP="obravecina"
RAIZ="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
POLITICAS="$RAIZ/platform/aws/politicas"
# Reglas de ciclo de vida del bucket de fotos: única fuente (001/research.md D-08).
CICLO_DE_VIDA="$RAIZ/platform/aws/s3-ciclo-de-vida.json"
# Nombres de recursos por perfil y entorno. Fuera de git (.gitignore): nunca va al repositorio.
ARCHIVO_LOCAL="${OBRAVECINA_AWS_LOCAL:-$RAIZ/.aws-local.env}"
# El CLI de Amplify lee amplify.jsonc del directorio actual.
cd "$RAIZ"

error() {
  echo "✗ $*" >&2
  exit 1
}

ok() {
  echo "✓ $*"
}

uso() {
  echo "Uso: $0 <preview|production> <perfil de AWS>" >&2
  exit 2
}

# Valida los dos argumentos y deja ENTORNO y PERFIL.
leer_argumentos() {
  [ "$#" -eq 2 ] || uso
  ENTORNO="$1"
  PERFIL="$2"
  case "$ENTORNO" in
    preview | production) ;;
    *) uso ;;
  esac
  [[ "$PERFIL" =~ ^[A-Za-z0-9_.-]+$ ]] || error "Perfil no válido: $PERFIL"
}

# Clave de .aws-local.env para un recurso de este perfil y entorno, por ejemplo
# BUCKET_FOTOS__obravecina__preview (sin puntos ni guiones).
clave_local() {
  local recurso="$1"
  echo "${recurso}__${PERFIL//[.-]/_}__${ENTORNO}"
}

# Lee un valor de .aws-local.env sin ejecutar el archivo. Vacío si no está.
leer_local() {
  local clave="$1"
  [ -f "$ARCHIVO_LOCAL" ] || return 0
  grep -E "^${clave}=" "$ARCHIVO_LOCAL" | tail -n 1 | cut -d= -f2-
}

# Guarda o reemplaza un valor en .aws-local.env.
guardar_local() {
  local clave="$1" valor="$2" temporal
  temporal="$(mktemp)"
  if [ -f "$ARCHIVO_LOCAL" ]; then
    grep -v -E "^${clave}=" "$ARCHIVO_LOCAL" >"$temporal" || true
  else
    echo "# Recursos de AWS de esta máquina (docs/despliegue-aws.md). Fuera de git." >"$temporal"
  fi
  echo "${clave}=${valor}" >>"$temporal"
  mv "$temporal" "$ARCHIVO_LOCAL"
  chmod 600 "$ARCHIVO_LOCAL"
}

# Comprueba que el perfil tiene credenciales válidas, sin mostrar el número de cuenta.
verificar_credenciales() {
  aws sts get-caller-identity --profile "$PERFIL" --region "$REGION" >/dev/null 2>&1 ||
    error "El perfil $PERFIL no tiene credenciales válidas. Corre: aws login --profile $PERFIL"
  ok "Credenciales del perfil $PERFIL"
}

# Pide confirmación. Sigue solo con "s".
confirmar() {
  local respuesta
  read -r -p "$1 [s/N] " respuesta
  [ "$respuesta" = "s" ] || [ "$respuesta" = "S" ] || error "Cancelado: no se cambió nada."
}

# Lee un campo de primer nivel de un JSON en la entrada estándar (con Node, que ya está instalado).
campo_json() {
  node -e '
    let texto = "";
    process.stdin.on("data", (d) => (texto += d)).on("end", () => {
      const valor = JSON.parse(texto)[process.argv[1]];
      process.stdout.write(valor === undefined || valor === null ? "" : String(valor));
    });' "$1"
}

# Copia una plantilla de platform/aws/politicas/ a un archivo temporal, con sus marcadores
# reemplazados. Uso: plantilla <archivo> [MARCADOR valor]...
plantilla() {
  local origen="$POLITICAS/$1" destino
  shift
  destino="$(mktemp)"
  cp "$origen" "$destino"
  while [ "$#" -ge 2 ]; do
    sed -i.bak "s|__$1__|$2|g" "$destino" && rm -f "$destino.bak"
    shift 2
  done
  if grep -q "__[A-Z]*__" "$destino"; then
    error "Quedó un marcador sin reemplazar en $1"
  fi
  echo "$destino"
}

# Compara las reglas de ciclo de vida esperadas (el archivo del repositorio) con las del bucket
# (salida JSON de get-bucket-lifecycle-configuration). Compara por ID el estado, el prefijo, los
# plazos y cualquier otro ajuste. Imprime cada diferencia y devuelve 1 si hay alguna.
comparar_ciclo_de_vida() {
  node -e '
    const fs = require("node:fs");
    const leer = (ruta) => JSON.parse(fs.readFileSync(ruta, "utf8")).Rules ?? [];
    const conocidos = new Set([
      "ID", "Status", "Filter", "Prefix", "Expiration", "AbortIncompleteMultipartUpload",
    ]);
    const forma = (r) => {
      const otros = Object.fromEntries(Object.entries(r).filter(([k]) => !conocidos.has(k)));
      return JSON.stringify({
        estado: r.Status,
        prefijo: r.Filter?.Prefix ?? r.Filter?.And?.Prefix ?? r.Prefix ?? "",
        vence_dias: r.Expiration?.Days ?? null,
        multiparte_dias: r.AbortIncompleteMultipartUpload?.DaysAfterInitiation ?? null,
        otros,
      });
    };
    const porId = (reglas) => new Map(reglas.map((r) => [r.ID, forma(r)]));
    const esperadas = porId(leer(process.argv[1]));
    const actuales = porId(leer(process.argv[2]));
    const diferencias = [];
    for (const [id, f] of esperadas) {
      if (!actuales.has(id)) diferencias.push("falta la regla " + id);
      else if (actuales.get(id) !== f)
        diferencias.push("la regla " + id + " es distinta: " + actuales.get(id) + " (se espera " + f + ")");
    }
    for (const id of actuales.keys()) {
      if (!esperadas.has(id)) diferencias.push("sobra la regla " + id);
    }
    if (diferencias.length > 0) {
      console.log(diferencias.join("\n"));
      process.exit(1);
    }' "$1" "$2"
}
