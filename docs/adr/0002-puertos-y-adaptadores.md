# 0002. Arquitectura de puertos y adaptadores

- Estado: aceptada
- Fecha: 2026-12-14

## Contexto

La constitución (principio VI) exige que el mismo núcleo corra en AWS Amplify, en Google Cloud
(Cloud Run, Cloud SQL, Cloud Storage) y en Docker con PostgreSQL, PostgREST y MinIO. El proveedor
de IA también debe poder cambiarse.

## Decisión

- `packages/domain` contiene las reglas del negocio y no depende de ninguna nube.
- `packages/ports` define las interfaces: `AlmacenFotos`, `ProveedorIA`, `RepositorioOpiniones`
  y las que vengan.
- `packages/adapters-aws`, `packages/adapters-gcp` y `packages/adapters-local` las implementan.
  Son los únicos paquetes que pueden importar SDK de nube.
- `server` arma la app con los adaptadores que correspondan al entorno.
- ESLint lo hace cumplir: `no-restricted-imports` bloquea `@aws-sdk/*`, `aws-amplify`,
  `@google-cloud/*` y `minio` fuera de `packages/adapters-*`.

## Consecuencias

- Las pruebas del núcleo usan adaptadores en memoria y no necesitan nube ni credenciales.
- Agregar una nube nueva es agregar un paquete de adaptadores, sin tocar el núcleo.
- Hay más interfaces que mantener; cada puerto nuevo se justifica en una spec.
