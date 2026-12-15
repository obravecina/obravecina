# 0012. Infraestructura como código por plataforma

- Estado: aceptada
- Fecha: 2026-12-14

> **2026-12-15:** MinIO fue reemplazado por SeaweedFS como almacén compatible con S3 en Docker.
> Ver [001/research.md, D-05](../../specs/001-captura-guiada/research.md#d-05-arquitectura-de-puertos-y-adaptadores-elegidos-por-puerto).

## Contexto

El principio VI pide que el mismo núcleo corra en AWS Amplify, en Google Cloud y en Docker. Cada
plataforma necesita describir su infraestructura en archivos versionados, para que una
instalación nueva se pueda repetir y revisar por pull request.

Usar una sola herramienta en las tres plataformas parece más simple, pero no lo es:

- AWS Amplify Gen 3 se describe con `amplify.jsonc` y el CLI `aws amplifygen3` (principio XI, el
  skill `aws-amplify`). Gen 3 solo tiene recursos de CloudFormation, sin proveedor de Terraform,
  y quitar el backend borra sus datos. Manejarlo desde Terraform obligaría a envolver
  CloudFormation, y un plan que quite el backend sin que nadie lo note borraría los datos.
- Google Cloud no tiene un equivalente de `amplify.jsonc`. Su forma habitual es HCL con Terraform
  u OpenTofu.
- Docker ya tiene su formato: `docker compose`.

## Decisión

- **AWS**: `amplify.jsonc` en la raíz y el CLI `aws amplifygen3`, como indica el skill
  (principio XI). Sin Terraform por ahora. `platform/aws/README.md` solo explica dónde está cada
  cosa.
- **Google Cloud**: HCL compatible con Terraform y con OpenTofu, en `platform/gcp`, para Cloud
  Run, Cloud SQL, Cloud Storage, Vertex AI y Secret Manager. Los secretos viven en Secret Manager
  y nunca en el HCL, en los `*.tfvars` ni en el estado versionado. El estado no se guarda en el
  repositorio.
- **Docker**: `docker compose` en `platform/docker`, con PostgreSQL, PostgREST, MinIO y Better
  Auth propio. Los archivos `auth.sql` e `identidad.sql` viven ahí, porque solo se aplican fuera
  de Amplify (001/research.md D-18).
- Ningún agente aplica ni destruye infraestructura (principio XII). `.claude/settings.json`
  bloquea `terraform apply`, `terraform destroy`, `tofu apply` y `tofu destroy`, además de los
  despliegues de Amplify que ya estaban bloqueados. Esas acciones las hace Marco.
- Alcance hasta el 20 de diciembre de 2026: la estructura de carpetas, este ADR y la sección de
  [docs/adaptadores.md](../adaptadores.md). El HCL de GCP llega después.

## Consecuencias

- Cada plataforma usa la herramienta que su proveedor recomienda, y quien conoce esa plataforma
  la reconoce.
- Hay tres formatos que mantener. Lo que comparten (migraciones en `migrations/`, el catálogo de
  parámetros y las variables `OBRAVECINA_*` de 001/research.md D-05) no se repite en ninguno.
- Si Amplify Gen 3 ofrece más adelante un proveedor de Terraform, esta decisión se revisa con un
  ADR nuevo.
