# Detectores de placas

Candidato publicado: **LPD-YuNet** de OpenCV Zoo. `open-image-models` se documenta abajo y
no se publica: sus pesos no declaran licencia.

## LPD-YuNet

| Campo                  | Valor                                                                                                                                                            |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Nombre                 | `placas`                                                                                                                                                         |
| Versión                | `2023mar`                                                                                                                                                        |
| Origen                 | [OpenCV Zoo, `license_plate_detection_lpd_yunet_2023mar.onnx`](https://github.com/opencv/opencv_zoo/tree/main/models/license_plate_detection_yunet)              |
| Licencia del código    | Apache-2.0. El directorio declara que todos sus archivos usan Apache 2.0. Texto en [`licencias/LPD-YuNet-Apache-2.0.txt`](./licencias/LPD-YuNet-Apache-2.0.txt). |
| Licencia de los pesos  | Apache-2.0, el mismo directorio y el mismo `LICENSE`.                                                                                                            |
| Origen de los pesos    | Contribución de Dong Xu (徐栋), WATRIX / 银河水滴, publicada en OpenCV Zoo.                                                                                      |
| Datos de entrenamiento | Placas chinas, según el README. El README advierte que el resultado con placas de otros países puede ser limitado. El conjunto concreto no está documentado.     |
| SHA-256                | `6d4978a7b6d25514d5e24811b82bfb511d166bdd8ca3b03aa63c1623d4d039c7`                                                                                               |
| Archivo en la app      | `apps/web/public/modelos/placas-2023mar.onnx`                                                                                                                    |
| Entrada del ONNX       | `1×3×240×320`, float32. Salidas `loc`, `conf` e `iou`.                                                                                                           |
| Estado                 | `vigente`                                                                                                                                                        |

Atribución: Dong Xu (徐栋), watrix.ai (银河水滴). Los pesos no se modificaron.

### Muestra temprana (T043)

La muestra de 20 a 30 fotos de evaluación con placas, del bucket privado (D-39), no está
en esta máquina. No hay un resultado de cobertura que publicar. El script
`pnpm evaluacion:muestra` queda listo: lee una carpeta local
(`OBRAVECINA_EVALUACION_MUESTRA`) y, si hay `anotaciones.json`, informa cobertura por placa
legible, tamaño de placa y tiempo. Cuando Marco deje la muestra, el resultado se agrega
aquí tal cual.

## open-image-models

| Campo                 | Valor                                                                                                                                          |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Origen                | [ankandrew/open-image-models](https://github.com/ankandrew/open-image-models)                                                                  |
| Licencia del código   | MIT (archivo `LICENSE` del repositorio, copyright 2024 ankandrew).                                                                             |
| Licencia de los pesos | No declarada. Tampoco están documentados el código ni los datos de entrenamiento de esos pesos.                                                |
| Publicación           | No se publican. Solo se podrían medir en local si los archivos ya estuvieran en la máquina, y no están.                                        |
| Motivo                | D-31: sin licencia de los pesos compatible con Apache-2.0 no se distribuyen. Las implementaciones conocidas de YOLOv9 usan GPL-3.0 o AGPL-3.0. |
