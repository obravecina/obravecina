#!/usr/bin/env bash
# Crea o corrige el bucket privado de fotos de un entorno (001/research.md D-08;
# docs/despliegue-aws.md).
#
#   platform/aws/crear-bucket.sh <preview|production> <perfil de AWS>
#
# - El nombre lleva un sufijo al azar, nunca el número de cuenta, y se guarda en .aws-local.env
#   (fuera de git).
# - Es idempotente: si el bucket ya existe, no lo crea de nuevo; vuelve a aplicar y verifica el
#   bloqueo de acceso público, el cifrado AES256, la propiedad de objetos, la política de solo TLS
#   y el CORS con el origen del entorno.
# - No toca el ciclo de vida: queda fuera hasta cerrar los prefijos de cuarentena (D-08).
#
# Lo corre Marco: crea un recurso con costo (principio XII; ADR 0006).
set -euo pipefail

# shellcheck source=platform/aws/comun.sh
source "$(dirname "$0")/comun.sh"
leer_argumentos "$@"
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

if [ "$estado" = "nuevo" ]; then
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
  region_bucket="$(aws s3api get-bucket-location --bucket "$BUCKET" --profile "$PERFIL" \
    --region "$REGION" --query LocationConstraint --output text)"
  [ "$region_bucket" = "$REGION" ] || error "El bucket $BUCKET está en $region_bucket, no en $REGION."
  echo "El bucket $BUCKET ya existe: se verifican y corrigen sus ajustes."
  confirmar "¿Aplicar los ajustes de D-08 a $BUCKET?"
fi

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
aws s3api put-bucket-tagging --bucket "$BUCKET" --profile "$PERFIL" --region "$REGION" \
  --tagging "TagSet=[{Key=proyecto,Value=obravecina},{Key=entorno,Value=$ENTORNO}]"

# Verificación: todo de solo lectura.
echo "Verificando $BUCKET..."
[ "$(aws s3api get-bucket-encryption --bucket "$BUCKET" --profile "$PERFIL" --region "$REGION" \
  --query 'ServerSideEncryptionConfiguration.Rules[0].ApplyServerSideEncryptionByDefault.SSEAlgorithm' \
  --output text)" = "AES256" ] || error "El cifrado no es AES256."
ok "Cifrado AES256"

bloqueos="$(aws s3api get-public-access-block --bucket "$BUCKET" --profile "$PERFIL" --region "$REGION" \
  --query 'PublicAccessBlockConfiguration.[BlockPublicAcls,IgnorePublicAcls,BlockPublicPolicy,RestrictPublicBuckets]' \
  --output text)"
[ "$(echo "$bloqueos" | tr -s '[:space:]' ' ' | sed 's/ $//')" = "True True True True" ] ||
  error "El bloqueo de acceso público no está completo: $bloqueos"
ok "Bloqueo de acceso público"

[ "$(aws s3api get-bucket-policy-status --bucket "$BUCKET" --profile "$PERFIL" --region "$REGION" \
  --query 'PolicyStatus.IsPublic' --output text)" = "False" ] || error "El bucket es público."
aws s3api get-bucket-policy --bucket "$BUCKET" --profile "$PERFIL" --region "$REGION" \
  --query Policy --output text | grep -q '"aws:SecureTransport":"false"' ||
  error "Falta la política de solo TLS."
ok "No público y solo TLS"

if [ -n "$ORIGEN" ]; then
  aws s3api get-bucket-cors --bucket "$BUCKET" --profile "$PERFIL" --region "$REGION" \
    --query 'CORSRules[0].AllowedOrigins[0]' --output text | grep -qx "$ORIGEN" ||
    error "El CORS no tiene el origen $ORIGEN."
  ok "CORS: POST desde $ORIGEN"
fi

versionado="$(aws s3api get-bucket-versioning --bucket "$BUCKET" --profile "$PERFIL" --region "$REGION" \
  --query Status --output text)"
if [ "$versionado" = "Enabled" ]; then
  echo "! El versionado está activo: un borrado no sería definitivo (D-08). Revísalo a mano."
else
  ok "Sin versionado"
fi

echo "Listo. Ciclo de vida: sin aplicar todavía (pendiente en D-08)."
echo "Siguiente paso: platform/aws/conectar-integraciones.sh $ENTORNO $PERFIL"
