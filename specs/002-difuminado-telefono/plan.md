# Implementation Plan: Difuminado en el teléfono

**Branch**: `002-difuminado-telefono` | **Date**: 2026-12-14 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/002-difuminado-telefono/spec.md`

## Summary

Antes de subir, el teléfono detecta caras y placas en la foto completa y en mosaicos con
traslape, las cubre con pixelado y desenfoque con un 25% de margen, y vuelve a codificar la
imagen sin metadatos, con 2048 px como máximo. Si los modelos no cargan o fallan, nada se sube:
la foto espera en el almacenamiento privado del sitio hasta 24 h. En el servidor, cada foto entra
en cuarentena y se revisa con los mismos detectores y el mismo código (`@obravecina/edge-blur`).
Si algo quedó sin cubrir, se corrige y se marca para la moderación.

Este plan usa la base común de [001/plan.md](../001-captura-guiada/plan.md) y
[001/research.md](../001-captura-guiada/research.md) (D-01 a D-16). Sus decisiones propias están
en [research.md](./research.md) (D-30 a D-39).

## Technical Context

**Language/Version**: TypeScript ~6.0 sobre Node.js 24, igual que la 001.

**Primary Dependencies**:

- `onnxruntime-web` en el teléfono y `onnxruntime-node` en el servidor (MIT).
- YuNet (MIT) para caras; para placas, LPD-YuNet de OpenCV Zoo (Apache-2.0) si alcanza la meta,
  o el modo "solo caras" de FR-018 (D-31).
- `sharp` en el servidor para quitar metadatos y volver a codificar.
- Web Worker con `OffscreenCanvas`; OPFS para la foto pendiente.

**Storage**: Las columnas nuevas de `capturas` y la tabla `detectores` ([data-model.md](./data-model.md));
los prefijos `cuarentena/` y `revisadas/` del bucket; OPFS, IndexedDB y Cache Storage en el
teléfono.

**Testing**:

- Vitest con fast-check para la geometría de cajas, el margen, la unión y el redondeo.
- Pruebas de contrato de `edge-blur` con un detector falso y con los modelos reales en Node.
- Playwright con limitación de CPU para el rendimiento y la falla cerrada.
- Script de evaluación con las 200 fotos (D-39).

**Target Platform**: Igual que la 001. WASM con SIMD es obligatorio; los hilos y WebGPU se usan
si están disponibles.

**Project Type**: Módulo compartido (`packages/edge-blur`) más integración en la PWA y en la API.

**Performance Goals**: Menos de 4 s por foto en el 90% de los casos en gama media (SC-003);
revisión en el servidor de menos de 10 s por foto, dentro del límite de 60 s por pedido (D-38).

**Constraints**:

- La foto original nunca sale del teléfono (FR-012).
- Modelos solo desde nuestro dominio y verificados por huella (FR-008).
- Licencias compatibles con Apache-2.0 (D-31).
- Cuerpo de los pedidos de 6 MB como máximo (la foto va directo a S3).
- Sin trabajo en segundo plano en el cómputo de Amplify (D-38).

**Scale/Scope**: Cientos de fotos por semana en el piloto; dos detectores; un conjunto de
evaluación de 200 fotos.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principio | Cómo lo cumple | Estado |
|---|---|---|
| I. Privacidad primero | Difuminado en el teléfono antes de subir; falla cerrada; sin metadatos; segunda revisión en el servidor; el original nunca sale del teléfono; la versión recibida sin corregir se borra. | ✅ |
| II. Vecinos sin cuenta | Sin cambios. | ✅ |
| III. Seguridad verificable | Huella de los modelos dentro del código; CSP sin orígenes externos para modelos y WASM; las columnas nuevas con RLS. | ✅ |
| IV. La IA ayuda, no decide | Los detectores no publican nada: la moderación humana aprueba (004). No se analizan emociones; solo se localizan zonas para cubrirlas. | ✅ |
| VI. Abierto y portable | `edge-blur` no depende de ninguna nube; los detectores corren igual en las tres. | ✅ |
| VII. Costo controlado | Detección en el teléfono; el servidor solo revisa fotos de 2048 px. | ✅ |
| VIII. Pruebas primero | El difuminado es crítico: las pruebas de contrato de `edge-blur` y de la falla cerrada se escriben antes. | ✅ |
| IX. Bilingüe, claro y accesible | Progreso, errores y la foto pendiente en el catálogo es/en; el progreso se anuncia por lector de pantalla. | ✅ |
| X. Solo datos de demostración | Fotos de evaluación con permiso, fuera del repositorio público (D-39). | ✅ |
| XI y XII | Sin cambios respecto de la 001: nada se despliega desde aquí. | ✅ |

**Resultado**: pasa. Re-evaluado después de la fase 1: sin cambios.

## Project Structure

### Documentation (this feature)

```text
specs/002-difuminado-telefono/
├── plan.md
├── research.md          # D-30 a D-39
├── data-model.md
├── quickstart.md
├── contracts/edge-blur.md
└── tasks.md             # /speckit-tasks
```

### Source Code (repository root)

```text
packages/edge-blur/src/
├── index.ts               # puedeSubirse (existe), procesarFoto
├── puertos.ts             # Detector, Lienzo, ImagenRGBA
├── mosaicos.ts            # D-32
├── cajas.ts               # margen, recorte, NMS
├── tratamiento.ts         # D-33
└── manifiesto.ts          # nombres, versiones y SHA-256 de los modelos (D-36)
apps/web/src/
├── workers/difuminado.worker.ts   # onnxruntime-web, Lienzo con OffscreenCanvas
├── difuminado/                    # pantalla de revisión, zonas del vecino, progreso
└── cola/pendientes-difuminar.ts   # OPFS e IndexedDB, 24 h
apps/web/public/modelos/           # *.onnx versionados (descargados y verificados)
server/src/
├── difuminado/detector-node.ts    # onnxruntime-node con los mismos modelos
├── difuminado/lienzo-sharp.ts
└── rutas/v1/capturas.ts           # confirmar → revisar en cuarentena (D-38)
migrations/                        # columnas nuevas de capturas, tabla detectores
tools/evaluacion/                  # manifiesto, anotaciones y medición (D-39)
docs/modelos/                      # tarjeta de modelo por versión, con licencias
```

**Structure Decision**: Toda la lógica del difuminado vive en `packages/edge-blur`, que ya existe.
El teléfono y el servidor solo aportan los adaptadores de `Detector` y `Lienzo`.

## Prerrequisitos fuera del código (los hace Marco)

1. Reunir las 200 fotos de evaluación con permiso y crear el bucket privado de evaluación (D-39).
2. Medir LPD-YuNet con las fotos de evaluación y decidir entre el detector de placas y el modo
   "solo caras" (D-31, FR-018). Si queda el modo "solo caras", aprobar antes la enmienda del
   principio I.

## Complexity Tracking

| Tensión | Por qué | Cómo se resuelve |
|---|---|---|
| El modo "solo caras" (FR-018) no cumple el principio I ("caras y placas"). | Puede que ningún detector de placas con licencia compatible alcance la meta antes del hackathon. | El modo queda apagado hasta que se apruebe una enmienda del principio I (decisión pendiente). |
