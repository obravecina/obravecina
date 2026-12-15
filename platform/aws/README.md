# AWS

ObraVecina corre en AWS con el AWS Amplify nuevo (Gen 3), en `us-east-2` (principio XI).

- La infraestructura se describe en `amplify.jsonc`, en la raíz del repositorio, porque el CLI
  `aws amplifygen3` lo lee ahí. Esta carpeta no repite nada.
- El esquema de la base vive en `migrations/`, igual para todas las plataformas.
- Sin Terraform por ahora: Gen 3 solo tiene recursos de CloudFormation, y quitar el backend
  borra sus datos (ADR 0012).
- Ningún agente despliega, promueve, revierte ni borra (principio XII). Esas acciones las hace
  Marco.

Ver [docs/adaptadores.md](../../docs/adaptadores.md).
