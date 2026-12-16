#!/usr/bin/env bash
# Crea o corrige el bucket privado de fotos de un entorno (001/research.md D-08;
# docs/despliegue-aws.md).
#
#   platform/aws/crear-bucket.sh <preview|production> <perfil de AWS> [--verificar]
#
# - El nombre lleva un sufijo al azar, nunca el número de cuenta, y se guarda en .aws-local.env
#   (fuera de git).
# - Es idempotente: si el bucket ya existe, no lo crea de nuevo; vuelve a aplicar el bloqueo de
#   acceso público, el cifrado AES256, la propiedad de objetos, la política de solo TLS, el CORS
#   con el origen del entorno y el ciclo de vida, y después lo verifica todo.
# - El ciclo de vida sale de platform/aws/s3-ciclo-de-vida.json, la única fuente de esas reglas.
# - Con --verificar no cambia nada: solo lee el bucket y avisa de lo que no coincide.
#
# Lo corre Marco: crea un recurso con costo (principio XII; ADR 0006).
set -euo pipefail

# shellcheck source=platform/aws/comun.sh
source "$(dirname "$0")/comun.sh"

VERIFICAR=0
argumentos=()
for argumento in "$@"; do
  if [ "$argumento" = "--verificar" ]; then
    VERIFICAR=1
  else
    argumentos+=("$argumento")
  fi
done
leer_argumentos ${argumentos[@]+"${argumentos[@]}"}
verificar_credenciales

CLAVE_BUCKET="$(clave_local BUCKET_FOTOS)"
BUCKET="$(leer_local "$CLAVE_BUCKET")"

# Origen del entorno para el CORS, tomado de la salida del CLI (nunca de una plantilla).
URL_ENTORNO="$(aws amplifygen3 env get --env "$ENTORNO" --app "$APP" --profile "$PERFIL" \
  --region "$REGION" --output json | campo_json Url)"
ORIGEN=""
if [[ "$URL_ENTORNO" =~ ^https://[a-z0-9.-]+$ ]]; then
  ORIGEN="$URL_ENTORNO"
  ok "Origen de $ENTORNO: $ORIGEN"
else
  echo "! $ENTORNO todavía no tiene URL (no se ha desplegado): el bucket queda sin CORS."
  echo "  Vuelve a correr este script después del primer despliegue de $ENTORNO."
fi

# ¿Existe ya el bucket?
estado="nuevo"
if [ -n "$BUCKET" ]; then
  if salida="$(aws s3api head-bucket --bucket "$BUCKET" --profile "$PERFIL" --region "$REGION" 2>&1)"; then
    estado="existe"
  elif [[ "$salida" == *"403"* || "$salida" == *"Forbidden"* ]]; then
    error "El bucket $BUCKET existe pero no es de esta cuenta. Borra su línea de .aws-local.env."
  elif [[ "$salida" != *"404"* && "$salida" != *"Not Found"* ]]; then
    error "No se pudo comprobar el bucket $BUCKET: $salida"
  fi
fi

if [ "$estado" = "existe" ]; then
  region_bucket="$(aws s3api get-bucket-location --bucket "$BUCKET" --profile "$PERFIL" \
    --region "$REGION" --query LocationConstraint --output text)"
  [ "$region_bucket" = "$REGION" ] || error "El bucket $BUCKET está en $region_bucket, no en $REGION."
fi

if [ "$VERIFICAR" = "1" ]; then
  [ "$estado" = "existe" ] ||
    error "No hay bucket de $ENTORNO para el perfil $PERFIL que verificar. Corre el script sin --verificar."
  echo "Modo de verificación: no se cambia nada en $BUCKET."
elif [ "$estado" = "nuevo" ]; then
  if [ -z "$BUCKET" ]; then
    sufijo="$(od -An -N4 -tx1 /dev/urandom | tr -d ' \n')"
    BUCKET="obravecina-fotos-${ENTORNO}-${sufijo}"
  fi
  echo "Se va a crear el bucket $BUCKET en $REGION (perfil $PERFIL), privado y cifrado."
  confirmar "¿Crear el bucket?"
  aws s3api create-bucket --bucket "$BUCKET" --region "$REGION" --profile "$PERFIL" \
    --create-bucket-configuration "LocationConstraint=$REGION" \
    --object-ownership BucketOwnerEnforced >/dev/null
  guardar_local "$CLAVE_BUCKET" "$BUCKET"
  ok "Bucket creado y guardado en .aws-local.env ($CLAVE_BUCKET)"
else
  echo "El bucket $BUCKET ya existe: se vuelven a aplicar y se verifican sus ajustes."
  confirmar "¿Aplicar los ajustes de D-08 a $BUCKET?"
fi

if [ "$VERIFICAR" = "0" ]; then
  # Ajustes de D-08. Cada put reemplaza el ajuste completo, así que repetirlos no cambia nada.
  aws s3api put-public-access-block --bucket "$BUCKET" --profile "$PERFIL" --region "$REGION" \
    --public-access-block-configuration "file://$POLITICAS/bloqueo-publico.json"
  aws s3api put-bucket-ownership-controls --bucket "$BUCKET" --profile "$PERFIL" --region "$REGION" \
    --ownership-controls "file://$POLITICAS/propiedad.json"
  aws s3api put-bucket-encryption --bucket "$BUCKET" --profile "$PERFIL" --region "$REGION" \
    --server-side-encryption-configuration "file://$POLITICAS/cifrado.json"
  politica="$(plantilla solo-tls.json BUCKET "$BUCKET")"
  aws s3api put-bucket-policy --bucket "$BUCKET" --profile "$PERFIL" --region "$REGION" \
    --policy "file://$politica"
  rm -f "$politica"
  if [ -n "$ORIGEN" ]; then
    cors="$(plantilla cors.json ORIGEN "$ORIGEN")"
    aws s3api put-bucket-cors --bucket "$BUCKET" --profile "$PERFIL" --region "$REGION" \
      --cors-configuration "file://$cors"
    rm -f "$cors"
  fi
  # Reemplaza todas las reglas del bucket por las del archivo (D-08).
  aws s3api put-bucket-lifecycle-configuration --bucket "$BUCKET" --profile "$PERFIL" \
    --region "$REGION" --lifecycle-configuration "file://$CICLO_DE_VIDA"
  aws s3api put-bucket-tagging --bucket "$BUCKET" --profile "$PERFIL" --region "$REGION" \
    --tagging "TagSet=[{Key=proyecto,Value=obravecina},{Key=entorno,Value=$ENTORNO}]"
fi

# Verificación: todo de solo lectura. Avisa de cada problema y sigue, para mostrarlos todos.
echo "Verificando $BUCKET..."
PROBLEMAS=0
problema() {
  echo "✗ $*"
  PROBLEMAS=$((PROBLEMAS + 1))
}

if [ "$(aws s3api get-bucket-encryption --bucket "$BUCKET" --profile "$PERFIL" --region "$REGION" \
  --query 'ServerSideEncryptionConfiguration.Rules[0].ApplyServerSideEncryptionByDefault.SSEAlgorithm' \
  --output text 2>/dev/null)" = "AES256" ]; then
  ok "Cifrado AES256"
else
  problema "El cifrado no es AES256."
fi

bloqueos="$(aws s3api get-public-access-block --bucket "$BUCKET" --profile "$PERFIL" --region "$REGION" \
  --query 'PublicAccessBlockConfiguration.[BlockPublicAcls,IgnorePublicAcls,BlockPublicPolicy,RestrictPublicBuckets]' \
  --output text 2>/dev/null || true)"
if [ "$(echo "$bloqueos" | tr -s '[:space:]' ' ' | sed 's/ $//')" = "True True True True" ]; then
  ok "Bloqueo de acceso público"
else
  problema "El bloqueo de acceso público no está completo: ${bloqueos:-sin configurar}"
fi

if [ "$(aws s3api get-bucket-policy-status --bucket "$BUCKET" --profile "$PERFIL" --region "$REGION" \
  --query 'PolicyStatus.IsPublic' --output text 2>/dev/null)" = "False" ] &&
  aws s3api get-bucket-policy --bucket "$BUCKET" --profile "$PERFIL" --region "$REGION" \
    --query Policy --output text 2>/dev/null | grep -q '"aws:SecureTransport":"false"'; then
  ok "No público y solo TLS"
else
  problema "El bucket es público o le falta la política de solo TLS."
fi

if [ -n "$ORIGEN" ]; then
  if [ "$(aws s3api get-bucket-cors --bucket "$BUCKET" --profile "$PERFIL" --region "$REGION" \
    --query 'CORSRules[0].[AllowedOrigins[0],join(`,`,AllowedMethods)]' --output text 2>/dev/null |
    tr -s '[:space:]' ' ' | sed 's/ $//')" = "$ORIGEN GET,POST" ]; then
    ok "CORS: GET y POST desde $ORIGEN"
  else
    problema "El CORS no permite GET y POST desde $ORIGEN."
  fi
fi

ciclo_actual="$(mktemp)"
aws s3api get-bucket-lifecycle-configuration --bucket "$BUCKET" --profile "$PERFIL" \
  --region "$REGION" --output json >"$ciclo_actual" 2>/dev/null || echo '{"Rules":[]}' >"$ciclo_actual"
if diferencias="$(comparar_ciclo_de_vida "$CICLO_DE_VIDA" "$ciclo_actual")"; then
  ok "Ciclo de vida igual a platform/aws/s3-ciclo-de-vida.json"
else
  problema "El ciclo de vida del bucket no coincide con platform/aws/s3-ciclo-de-vida.json:"
  echo "$diferencias" | sed 's/^/    /'
fi
rm -f "$ciclo_actual"

versionado="$(aws s3api get-bucket-versioning --bucket "$BUCKET" --profile "$PERFIL" --region "$REGION" \
  --query Status --output text 2>/dev/null || true)"
if [ "$versionado" = "Enabled" ]; then
  problema "El versionado está activo: un borrado no sería definitivo (D-08). Revísalo a mano."
else
  ok "Sin versionado"
fi

if [ "$PROBLEMAS" -gt 0 ]; then
  if [ "$VERIFICAR" = "1" ]; then
    error "$PROBLEMAS ajuste(s) no coinciden. Corre el script sin --verificar para corregirlos."
  fi
  error "$PROBLEMAS ajuste(s) no quedaron bien después de aplicarlos. Revisa los mensajes de arriba."
fi

echo "Listo: $BUCKET cumple D-08."
[ "$VERIFICAR" = "1" ] || echo "Siguiente paso: platform/aws/conectar-integraciones.sh $ENTORNO $PERFIL"
