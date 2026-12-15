# Docker

Stack local y autohospedado de ObraVecina, con `docker compose` (ADR 0012): PostgreSQL,
PostgREST, SeaweedFS (fotos) y Better Auth propio.

Archivos previstos:

- `compose.yaml`: los servicios (001/tasks.md, T006). El almacén de fotos (`almacen`) es
  SeaweedFS, con la API de S3 y el POST firmado de `AlmacenFotos`. Reemplaza a MinIO, que dejó
  de publicar imágenes de Docker. No arranca sin `OBRAVECINA_S3_ACCESS_KEY` y
  `OBRAVECINA_S3_SECRET_KEY`; `pnpm test:docker` los genera para cada corrida.
- `auth.sql`: el esquema `auth` con `auth.uid()`, que lee el `sub` del JWT desde
  `request.jwt.claims`. Lo usan las políticas RLS fuera de Amplify y las pruebas pgTAP.
- `identidad.sql`: las tablas de Better Auth, en el esquema `identidad`.
- `postgrest/`: la configuración de PostgREST, que valida el JWT con las claves públicas (JWKS)
  de Better Auth.

`auth.sql` e `identidad.sql` no van en `migrations/`, porque en Amplify esos esquemas son de la
plataforma (001/research.md D-18).

Ver [docs/adaptadores.md](../../docs/adaptadores.md).
