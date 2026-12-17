# YuNet (caras)

| Campo                  | Valor                                                                                                                                                                                                |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Nombre                 | `caras`                                                                                                                                                                                              |
| Versión                | `2023mar`                                                                                                                                                                                            |
| Origen                 | [OpenCV Zoo, `face_detection_yunet_2023mar.onnx`](https://github.com/opencv/opencv_zoo/tree/main/models/face_detection_yunet)                                                                        |
| Licencia del código    | MIT. El directorio del modelo declara que todos sus archivos usan MIT. Texto en [`licencias/YuNet-MIT.txt`](./licencias/YuNet-MIT.txt).                                                              |
| Licencia de los pesos  | MIT, el mismo directorio y el mismo `LICENSE`.                                                                                                                                                       |
| Origen de los pesos    | Publicados por OpenCV Zoo. El README remite a [libfacedetection](https://github.com/ShiqiYu/libfacedetection) y a [libfacedetection.train](https://github.com/ShiqiYu/libfacedetection.train).       |
| Datos de entrenamiento | WIDER Face, según el README de YuNet. El detalle del entrenamiento está en libfacedetection.train.                                                                                                   |
| SHA-256                | `8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4`                                                                                                                                   |
| Archivo en la app      | `apps/web/public/modelos/caras-2023mar.onnx`                                                                                                                                                         |
| Entrada del ONNX       | `1×3×640×640`, float32.                                                                                                                                                                              |
| Métricas               | Las del autor en WIDER Face (AP easy 0,834, medium 0,824, hard 0,708). La medición en el conjunto de evaluación de 200 fotos (SC-001) todavía no se hizo: las fotos no están en esta máquina (D-39). |
| Estado                 | `vigente`                                                                                                                                                                                            |

Copyright del `LICENSE`: Shiqi Yu, 2020. No se modificaron los pesos.
