# 0002. Arquitectura de puertos y adaptadores

- Estado: aceptada
- Fecha: 2026-12-14

> **2026-12-15:** MinIO fue reemplazado por SeaweedFS como almacén compatible con S3 en Docker.
> Ver [001/research.md, D-05](../../specs/001-captura-guiada/research.md#d-05-arquitectura-de-puertos-y-adaptadores-elegidos-por-puerto).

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

## Actualización 2026-12-14

Sin cambiar esta decisión, 001/research.md la precisa:

- `server` elige un adaptador por puerto. `OBRAVECINA_NUBE` da el valor por defecto y cada
  puerto puede elegir el suyo, por ejemplo datos en AWS e IA en Vertex (D-05).
- `ProveedorIA` pasa a llamarse `LlmProvider` y solo transporta. Los prompts, la validación
  de las respuestas y el gasto viven en el núcleo (D-10).
- El inicio de sesión de los funcionarios va detrás del puerto `IdentidadFuncionarios` (D-18).
- La infraestructura de cada plataforma se describe según el ADR 0012.
- Cómo agregar un adaptador: [docs/adaptadores.md](../adaptadores.md).
