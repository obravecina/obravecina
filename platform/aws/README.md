# AWS

ObraVecina corre en AWS con el AWS Amplify nuevo (Gen 3), en `us-east-2` (principio XI).

- La infraestructura se describe en `amplify.jsonc`, en la raíz del repositorio, porque el CLI
  `aws amplifygen3` lo lee ahí. Esta carpeta no repite nada.
- El esquema de la base vive en `migrations/`, igual para todas las plataformas.
- El CLI de Amplify no crea buckets. El bucket de fotos y las integraciones se preparan con dos
  scripts que solo corre Marco. La guía completa está en
  [docs/despliegue-aws.md](../../docs/despliegue-aws.md).
  - `crear-bucket.sh <entorno> <perfil> [--verificar]`: crea o corrige el bucket privado del
    entorno con las plantillas de `politicas/` y las reglas de `s3-ciclo-de-vida.json`. Con
    `--verificar` solo lee y avisa de lo que no coincide.
  - `conectar-integraciones.sh <entorno> <perfil>`: conecta s3 y bedrock (ADR 0010).
  - `comun.sh`: funciones que usan los dos.
  - Los nombres de los recursos quedan en `.aws-local.env`, fuera de git.
- `s3-ciclo-de-vida.json`: reglas de respaldo del bucket de fotos (001/research.md D-08). Es la
  única fuente: `crear-bucket.sh` las aplica desde este archivo, sin copiarlas.
- Sin Terraform por ahora: Gen 3 solo tiene recursos de CloudFormation, y quitar el backend
  borra sus datos (ADR 0012).
- Ningún agente despliega, promueve, revierte ni borra (principio XII). Esas acciones las hace
  Marco.

Ver [docs/adaptadores.md](../../docs/adaptadores.md).
