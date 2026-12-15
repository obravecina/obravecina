#!/usr/bin/env bash
# Conecta las integraciones s3 y bedrock de un entorno (001/research.md D-08, ADR 0010;
# docs/despliegue-aws.md).
#
#   platform/aws/conectar-integraciones.sh <preview|production> <perfil de AWS>
#
# - s3: el bucket que creó platform/aws/crear-bucket.sh para este perfil y entorno.
# - bedrock: fijada al perfil de inferencia de EE. UU. de Nova 2 Lite, llamado desde us-east-2
#   (ADR 0010). Antes comprueba que el perfil esté ACTIVE.
# - Es idempotente: conectar de nuevo lo que ya está conectado no cambia nada.
#
# Lo corre Marco: cambia los permisos del entorno (principio XII; ADR 0006).
set -euo pipefail

# shellcheck source=platform/aws/comun.sh
source "$(dirname "$0")/comun.sh"
leer_argumentos "$@"
verificar_credenciales

# Debe coincidir con el valor por defecto de ia.modelo_bedrock en el catálogo (lo comprueba
# tests/despliegue/infra-aws.test.ts).
MODELO_BEDROCK="us.amazon.nova-2-lite-v1:0"

# Nombres de las integraciones. Se pueden cambiar en .aws-local.env si ya se crearon a mano con
# otro nombre (por ejemplo INTEGRACION_FOTOS__obravecina__preview=fotos).
INTEGRACION_FOTOS="$(leer_local "$(clave_local INTEGRACION_FOTOS)")"
INTEGRACION_FOTOS="${INTEGRACION_FOTOS:-fotos_${ENTORNO}}"
INTEGRACION_IA="$(leer_local "$(clave_local INTEGRACION_IA)")"
INTEGRACION_IA="${INTEGRACION_IA:-ia_nova}"

BUCKET="$(leer_local "$(clave_local BUCKET_FOTOS)")"
[ -n "$BUCKET" ] ||
  error "No hay bucket de $ENTORNO para el perfil $PERFIL. Corre antes: platform/aws/crear-bucket.sh $ENTORNO $PERFIL"

# El bucket existe, es privado y está cifrado (el skill pide comprobarlo antes de conectar).
aws s3api head-bucket --bucket "$BUCKET" --profile "$PERFIL" --region "$REGION" >/dev/null 2>&1 ||
  error "El bucket $BUCKET no existe o no es accesible. Corre crear-bucket.sh $ENTORNO $PERFIL."
[ "$(aws s3api get-bucket-policy-status --bucket "$BUCKET" --profile "$PERFIL" --region "$REGION" \
  --query 'PolicyStatus.IsPublic' --output text)" = "False" ] || error "El bucket $BUCKET es público."
aws s3api get-bucket-encryption --bucket "$BUCKET" --profile "$PERFIL" --region "$REGION" >/dev/null ||
  error "El bucket $BUCKET no tiene cifrado."
ok "Bucket $BUCKET: existe, privado y cifrado"

# El perfil de Nova está ACTIVE en la región. El ARN sale de AWS, no se arma a mano.
read -r ESTADO_NOVA ARN_NOVA < <(aws bedrock list-inference-profiles --region "$REGION" \
  --profile "$PERFIL" --type-equals SYSTEM_DEFINED \
  --query "inferenceProfileSummaries[?inferenceProfileId=='$MODELO_BEDROCK'].[status,inferenceProfileArn]" \
  --output text) || true
[ "${ESTADO_NOVA:-}" = "ACTIVE" ] ||
  error "El perfil $MODELO_BEDROCK no está ACTIVE en $REGION (estado: ${ESTADO_NOVA:-no encontrado})."
ok "Perfil $MODELO_BEDROCK: ACTIVE en $REGION"

echo "Se van a conectar al entorno $ENTORNO de $APP:"
echo "  - s3 '$INTEGRACION_FOTOS' → bucket $BUCKET"
echo "  - bedrock '$INTEGRACION_IA' → $MODELO_BEDROCK"
if [ "$ENTORNO" = "preview" ]; then
  echo "  ! preview es pública: sin control de acceso, cualquiera con el enlace puede llamar a las"
  echo "    rutas que usen Bedrock, y el costo es de la cuenta."
fi
confirmar "¿Conectar?"

# La forma con tipo crea la integración (o reutiliza la del mismo nombre y recurso); la forma sin
# tipo la conecta al entorno y es idempotente.
aws amplifygen3 integration connect s3 --name "$INTEGRACION_FOTOS" --id "$BUCKET" \
  --app "$APP" --env "$ENTORNO" --profile "$PERFIL" --region "$REGION"
aws amplifygen3 integration connect --name "$INTEGRACION_FOTOS" \
  --app "$APP" --env "$ENTORNO" --profile "$PERFIL" --region "$REGION"
guardar_local "$(clave_local INTEGRACION_FOTOS)" "$INTEGRACION_FOTOS"

aws amplifygen3 integration connect bedrock --name "$INTEGRACION_IA" --arn "$ARN_NOVA" \
  --app "$APP" --env "$ENTORNO" --profile "$PERFIL" --region "$REGION"
aws amplifygen3 integration connect --name "$INTEGRACION_IA" \
  --app "$APP" --env "$ENTORNO" --profile "$PERFIL" --region "$REGION"
guardar_local "$(clave_local INTEGRACION_IA)" "$INTEGRACION_IA"

echo
echo "== integration get $INTEGRACION_FOTOS"
aws amplifygen3 integration get --name "$INTEGRACION_FOTOS" --profile "$PERFIL" --region "$REGION"
echo
echo "== integration get $INTEGRACION_IA"
aws amplifygen3 integration get --name "$INTEGRACION_IA" --profile "$PERFIL" --region "$REGION"
echo
echo "Comprueba: BUCKET_NAME y BUCKET_REGION en la primera, BEDROCK_REGION=$REGION y"
echo "BEDROCK_MODEL_ID=$MODELO_BEDROCK en la segunda, las dos conectadas a $ENTORNO."
echo "Las variables llegan al servidor con el siguiente despliegue de $ENTORNO."
