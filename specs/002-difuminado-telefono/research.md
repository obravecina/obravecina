# Research: Difuminado en el teléfono

**Feature**: [spec.md](./spec.md) | **Plan**: [plan.md](./plan.md) | **Fecha**: 2026-12-14

Este plan reutiliza las decisiones comunes D-01 a D-16 de
[001/research.md](../001-captura-guiada/research.md). Aquí van las propias del difuminado (D-30 en
adelante).

## D-30. Un solo motor de detección para el teléfono y el servidor

- **Decision**: `packages/edge-blur` contiene el proceso completo en TypeScript puro:
  1. mosaicos;
  2. detección;
  3. unión de cajas;
  4. margen de `difuminado.margen_pct`;
  5. pixelado más desenfoque;
  6. reducción;
  7. nueva codificación.

  Depende de un puerto `Detector` (`detectar(imagen, tipo) → cajas`) y de un puerto `Lienzo`
  (operaciones de píxeles). En el teléfono, el `Detector` usa `onnxruntime-web` (WASM con SIMD e
  hilos; WebGPU si existe) dentro de un Web Worker. En el servidor usa `onnxruntime-node` con los
  **mismos archivos de modelo y la misma versión** (FR-010, FR-016).
- **Rationale**: El servidor vuelve a revisar "con los mismos detectores". Compartir el código
  garantiza los mismos umbrales y el mismo tratamiento, y permite probar la lógica en Node.
- **Alternatives considered**: MediaPipe Tasks solo en el navegador (no corre igual en Node);
  servicios de nube de detección (sacan la foto sin difuminar del teléfono, contra el principio
  I).

## D-31. Modelos y licencias

- **Decision**: Solo modelos con licencia compatible con Apache-2.0 (MIT, Apache-2.0 o BSD).
  - **Caras**: YuNet (OpenCV Zoo, licencia MIT), exportado a ONNX. Es pequeño y está pensado para
    caras pequeñas.
  - **Placas**: no se entrena un detector antes del hackathon. Se evalúan dos detectores
    publicados, con la licencia verificada de punta a punta (código, pesos y origen de los
    pesos), y cada uno tiene su tarjeta de modelo en `docs/modelos/`:
    - **LPD-YuNet (OpenCV Zoo)**: candidato principal. Todo su directorio (código y pesos ONNX)
      está bajo Apache-2.0, con aviso de copyright de WATRIX; se incluye el texto de la
      licencia y la atribución. Está entrenado con placas chinas, y el propio README advierte
      que puede rendir menos con placas de otros países, así que hay que medirlo. Los datos de
      entrenamiento no están documentados.
    - **open-image-models (detectores YOLOv9 de placas)**: el código es MIT, pero los pesos no
      declaran licencia ni el código y los datos con que se entrenaron. Las implementaciones de
      YOLOv9 conocidas tienen licencia GPL-3.0 o AGPL-3.0. No se distribuyen esos pesos salvo
      que su autor confirme por escrito una licencia compatible; hasta entonces solo se pueden
      medir en local, sin publicarlos.
    - Primero se mide LPD-YuNet con una muestra de 20 a 30 fotos de evaluación con placas
      peruanas; después, cada candidato con el conjunto completo (D-39).
    - Si ninguno alcanza SC-002, se usa el mejor con licencia compatible, con el aviso en
      pantalla de FR-018, la marca para que la moderación revise las placas y el resultado
      medido publicado tal cual en `docs/modelos/placas.md`. El teléfono sigue difuminando placas
      y se cumple el principio I sin enmienda.
    - Solo si ningún detector de placas se puede usar (por licencia, integridad o tiempo) se
      plantearía un modo "solo caras", que necesita una enmienda del principio I (constitución
      4.0.0) con su ADR. Se prepara solo si llega a pasar.
- **Rationale**: Un modelo con licencia AGPL o de uso no comercial (por ejemplo, Ultralytics
  YOLOv8, o los modelos SCRFD de insightface) no puede ir en un plug-in Apache-2.0.
- **Alternatives considered**: YOLOv8 o YOLO11 para placas (AGPL); SCRFD (pesos no comerciales);
  BlazeFace de MediaPipe (Apache-2.0, pero pierde caras lejanas; queda como alternativa si YuNet
  no cumple SC-001).
- **Riesgo**: ningún candidato llega al 95% con placas peruanas. En ese caso rige FR-018 y un
  detector entrenado para placas peruanas, con datos de licencia abierta, queda para el piloto.
  La muestra temprana dice pronto cuán lejos estamos.

## D-32. Mosaicos con traslape

- **Decision**: Se analiza la foto completa reducida a 640 px y, además, mosaicos de 640 px con
  25% de traslape sobre la foto a resolución completa de la cámara (FR-003, FR-017). Las cajas se
  unen con supresión de no máximos (umbral IoU de 0,4) en coordenadas de la foto original. El
  umbral de confianza es bajo (`difuminado.umbral_caras` y `difuminado.umbral_placas`), porque es
  mejor difuminar de más que de menos. Los dos solo pueden bajar (principio XIII).
- **Rationale**: Una cara de 20 px en una foto de 4000 px desaparece al reducirla; el mosaico la
  conserva. El traslape evita perder caras partidas por el borde.
- **Alternatives considered**: Solo la foto reducida (pierde caras lejanas); una sola pasada a
  resolución completa (demasiado lenta en gama media).

## D-33. Tratamiento irreversible

- **Decision**: Cada caja crece `difuminado.margen_pct` por lado y se recorta a la imagen. Primero se pixela con
  bloques de `max(8 px, lado/8)` y luego se aplica un desenfoque gaussiano de radio
  `max(6 px, lado/10)`. Las zonas que agrega el vecino reciben el mismo tratamiento (FR-005). La
  imagen final se **vuelve a codificar desde los píxeles** (`OffscreenCanvas.convertToBlob` en
  WebP de calidad 0,8, con JPEG como respaldo), así que no conserva metadatos (FR-006) ni los
  píxeles originales de las zonas.
- **Rationale**: El pixelado grueso más el desenfoque impide recuperar la cara aunque se intente
  revertir uno de los dos efectos.

## D-34. Tamaño de envío

- **Decision**: Se detecta sobre la foto completa; después de difuminar, se reduce al lado mayor
  `difuminado.lado_max_px` y se codifica en WebP de calidad 0,8. Si el archivo pasa de
  `difuminado.peso_objetivo_kb` con margen (meta SC-007: 700 KB), se baja la calidad hasta 0,6.

## D-35. Rendimiento en gama media

- **Decision**: Web Worker dedicado con `onnxruntime-web` en WASM con SIMD y 2 a 4 hilos
  (necesita aislamiento de origen cruzado: cabeceras COOP y COEP en las rutas de la app), o
  WebGPU donde exista. Los modelos se cargan una vez y se reutilizan entre fotos. La meta es menos
  de 4 s en el 90% de las fotos (SC-003). Se mide en Playwright con limitación de CPU, más una
  prueba manual en el teléfono de referencia.
- **Aislamiento**: se usa `Cross-Origin-Embedder-Policy: credentialless` para no romper las
  imágenes firmadas del bucket. Si un navegador no lo admite, el Worker corre con un solo hilo y
  se mide aparte.
- **Riesgo**: si los mosaicos no entran en 4 s, se reduce el número de mosaicos priorizando la
  franja central de la foto, donde suelen estar las personas y los vehículos, y se mide el efecto
  en SC-001 y SC-002.

## D-36. Modelos servidos desde nuestro dominio y verificados

- **Decision**: Los modelos se publican en `apps/web/public/modelos/<nombre>-<version>.onnx` y se
  sirven desde `dist`. El manifiesto de modelos (nombre, versión y SHA-256) se incluye **dentro
  del JavaScript de la app** al construirla. El Worker descarga el modelo, calcula el SHA-256 con
  `crypto.subtle.digest` y lo rechaza si no coincide (FR-008). Los modelos verificados se guardan
  en Cache Storage. La CSP no permite descargar modelos ni WASM de otros orígenes.
- **Rationale**: Un manifiesto en el mismo servidor que el modelo no protege si ese servidor está
  comprometido. Dentro del JavaScript, la huella viaja con el código que ya se confía.

## D-37. Foto pendiente sin difuminar

- **Decision**: Si el difuminado falla, la foto original se guarda en el **sistema de archivos
  privado del origen** (OPFS), nunca en la galería ni en una descarga. Junto a ella se guarda un
  registro en IndexedDB (punto, momento de la captura, intentos). Se reintenta al abrir la app y
  cuando los modelos vuelven a cargar. Al cumplir `difuminado.pendiente_max_horas` desde la captura se borra y se avisa (FR-007).
- **Rationale**: OPFS es privado del sitio y no aparece en la galería.

## D-38. Revisión en el servidor dentro del límite de 60 s

- **Decision**: `POST /api/v1/capturas/{id}/confirmar` (de la 001) descarga el objeto de
  `cuarentena/` y lo procesa:
  1. quita metadatos y vuelve a codificar con `sharp` (FR-011);
  2. corre el mismo proceso de detección (D-30);
  3. si encuentra algo sin cubrir, lo difumina, guarda solo esa versión y la marca "corregida en
     servidor";
  4. borra el objeto recibido (FR-010).

  Las capturas que no terminen la revisión (por corte o error) quedan
  `en_cuarentena_sin_revisar`, y `/api/cron` las reintenta en lotes que caben en 50 s. Ninguna
  pasa a moderación sin revisar (FR-009).
- **Rationale**: El cómputo de Amplify corta cada pedido a los 60 s y no tiene trabajo en segundo
  plano (skill `aws-amplify`, límites de despliegue). Procesar una foto de `difuminado.lado_max_px` tarda pocos
  segundos en Node.
- **Alternatives considered**: Una cola con Lambda (más infraestructura, fuera del modelo de
  Amplify Gen 3 que pide el principio XI).

## D-39. Conjunto de evaluación

- **Decision**: 200 fotos de calle de demostración con caras y placas marcadas a mano, en formato
  COCO. El manifiesto, las anotaciones y el script de medición (`tools/evaluacion/`) van en el
  repositorio. Las fotos se guardan fuera del repositorio público, en un bucket privado de
  evaluación, porque tienen personas aunque sean del equipo y hayan dado su permiso (principio
  X). El script reporta la cobertura por tamaño de cara y por legibilidad de placa, y falla si no
  se cumplen SC-001 y SC-002 (FR-014).
- **Prerrequisito (Marco)**: reunir las fotos con su permiso y crear el bucket de evaluación.
