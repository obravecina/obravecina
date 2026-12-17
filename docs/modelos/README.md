# Tarjetas de modelo

Cada detector publicado tiene una tarjeta en esta carpeta (research.md D-31). Solo entran
modelos con licencia compatible con Apache-2.0 (MIT, Apache-2.0 o BSD), verificada en el
código, en los pesos y en el origen de los pesos. No se entrena ningún detector en esta
especificación.

## Plantilla

Copiar a `<nombre>.md` y completar cada campo. Si un dato no está publicado, se escribe
"no documentado"; no se inventa.

| Campo                  | Qué anotar                                                            |
| ---------------------- | --------------------------------------------------------------------- |
| Nombre                 | Identificador corto (`caras`, `placas`, …).                           |
| Versión                | La del manifiesto incluido en la app.                                 |
| Origen                 | Repositorio y archivo exactos de los pesos.                           |
| Licencia del código    | SPDX y enlace al texto.                                               |
| Licencia de los pesos  | SPDX y enlace al texto. Si no hay licencia declarada, no se publican. |
| Origen de los pesos    | Quién los publicó y de qué exportación salen.                         |
| Datos de entrenamiento | Conjunto, o "no documentado".                                         |
| SHA-256                | 64 hexadecimales, iguales al manifiesto y a la tabla `detectores`.    |
| Métricas               | Resultado en el conjunto de evaluación, tal cual se midió.            |
| Estado                 | `vigente` o `retirado`.                                               |

## Modelos de esta versión

- [Caras: YuNet](./caras-yunet.md)
- [Placas: LPD-YuNet](./placas.md)

Los pesos vigentes se descargan y se verifican con `pnpm modelos:obtener`.
