# Data Model: Difuminado en el teléfono

**Feature**: [spec.md](./spec.md) | **Base**: [001/data-model.md](../001-captura-guiada/data-model.md)

Amplía el modelo de la 001. Mismas reglas: RLS, grants explícitos, `anon` sin escritura (D-03).

## Servidor

### `capturas` (columnas nuevas)

| Campo | Tipo | Reglas |
|---|---|---|
| `zonas_auto` | `smallint` | zonas cubiertas en el teléfono por los detectores (FR-016) |
| `zonas_vecino` | `smallint` | zonas que agregó el vecino (FR-016) |
| `zonas_servidor` | `smallint` | zonas que agregó la revisión del servidor; más de 0 implica "corregida en servidor" |
| `corregida_en_servidor` | `boolean` | FR-010; la moderación la ve primero (004) |
| `version_detectores_tel` | `text` | por ejemplo `yunet-2026.12+placas-0.3` |
| `version_detectores_srv` | `text` | la vigente en el servidor al revisar |
| `revisada_en` | `timestamptz` | nula mientras no termine la revisión |
| `placas_bajo_meta` | `boolean` | FR-018; verdadero si el detector de placas que la procesó está por debajo de SC-002; la moderación revisa las placas |

**Estados de la captura** (amplía la 001):

- `reservada → en_cuarentena`: el objeto llegó;
- `en_cuarentena → revisada`: el servidor quitó los metadatos, revisó y corrigió si hizo falta;
  el objeto recibido se borró;
- `en_cuarentena → en_cuarentena` (reintento): la revisión falló o se cortó; el cron reintenta;
- `revisada → aprobada` o `rechazada`: moderación humana (004).

Una captura sin `revisada_en` nunca llega a la cola de moderación (FR-009).

### `detectores`

| Campo | Tipo | Reglas |
|---|---|---|
| `nombre` | `text` | `caras` \| `placas` |
| `version` | `text` | semántica |
| `sha256` | `text` | 64 hexadecimales; igual al manifiesto incluido en la app (D-36) |
| `estado` | `text` | `vigente` \| `retirado`; un solo `vigente` por nombre |
| `cobertura_medida` | `numeric(5,2)` | porcentaje medido en el conjunto de evaluación; nulo si aún no se midió |
| `bajo_meta` | `boolean` | solo `placas`: verdadero si `cobertura_medida` < 95 (SC-002); activa el aviso de FR-018 |

Solo lectura pública; la escribe la migración que publica cada versión. El aviso de FR-018 sale de
`bajo_meta` del detector `placas` vigente: lo decide la versión publicada, nunca el teléfono.

### Bucket (D-08)

| Prefijo | Contenido | Vida |
|---|---|---|
| `cuarentena/` | archivo recibido del teléfono | se borra al terminar la revisión; ciclo de vida de 1 día como respaldo |
| `revisadas/` | versión revisada y, si hizo falta, corregida | hasta la moderación: se borra al rechazarla o al cumplir `fotos.cuarentena_max_dias` (009 FR-019); ciclo de vida de 15 días como respaldo |
| `aprobadas/` | foto aprobada (004) | hasta cumplir `fotos.aprobadas_tras_cierre_dias` desde el cierre de la obra (009 FR-019) |

"Foto en cuarentena" (FR-009) cubre `cuarentena/` y `revisadas/`: todo lo que todavía no se
moderó. Detalle de plazos en 001/research.md D-08.

Ninguna imagen de las zonas detectadas se guarda en ningún lugar (FR-016).

## Teléfono

| Almacén | Contenido | Vida |
|---|---|---|
| OPFS `pendientes/<id>` | foto original **sin difuminar** cuando el difuminado falló | hasta difuminarla o `difuminado.pendiente_max_horas` desde la captura (FR-007) |
| IndexedDB `pendientes_difuminar` | `id`, `punto_codigo`, `capturada_en`, `intentos`, último error | igual que su foto |
| Cache Storage `modelos-v<n>` | modelos ONNX verificados por SHA-256 | hasta que cambie la versión |

Al difuminarse, la foto pasa a `cola_envio` (001) y el original se borra de OPFS en el mismo
paso.

## Evaluación (fuera de la base)

`tools/evaluacion/manifiesto.json`: lista de las 200 fotos con su SHA-256 y las anotaciones COCO
(cajas de caras con su alto en píxeles, cajas de placas con la marca de legible). Las fotos se
guardan en el bucket privado de evaluación (D-39).
