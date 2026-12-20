# Contrato del CSV de obras

Cada fila se valida y se aplica con las mismas reglas que `PUT /v1/obras/{cui}`
([openapi.yaml](./openapi.yaml), `ObraEntrada`) y con la misma función de base `guardar_obra`.
Plantilla: [plantilla-obras.csv](./plantilla-obras.csv) (la descarga el panel, FR-017).

## Formato

- UTF-8 (se acepta y se ignora la marca BOM). RFC 4180: separador `,`, comillas dobles para
  campos con comas, saltos de línea o comillas (`""` dentro de un campo).
- Primera fila: cabecera exacta, en este orden. Columnas desconocidas o faltantes rechazan el
  archivo entero antes de procesar filas (`cabecera_invalida`).
- Números con punto decimal y sin separador de miles. Fechas `AAAA-MM-DD`.
- Fila vacía: se ignora. Filas con CUI repetido dentro del archivo: se aplica la primera y las
  demás se rechazan con `cui_repetido_en_archivo`.

| Columna | Obligatoria | Campo de `ObraEntrada` | Notas |
|---|---|---|---|
| `cui` | sí | (ruta) `cui` | Perú: 7 dígitos; demostración: `DEMO-` y 4 dígitos |
| `nombre` | sí | `nombre` | 1–200 |
| `descripcion` | sí | `descripcion` | 1–2000 |
| `ejecutor` | sí | `ejecutor` | 1–200 |
| `monto` | sí | `monto.valor` | ≥ 0 |
| `moneda` | no (PEN) | `monto.moneda` | ISO 4217 |
| `plazo_inicio` | sí | `plazo.inicio` | |
| `plazo_fin` | sí | `plazo.fin` | ≥ `plazo_inicio` |
| `avance_pct` | sí | `avance_pct` | 0–100 |
| `estado` | no (activa) | `estado` | `activa`, `terminada`, `inactiva` |
| `area_geojson` | sí | `area` | Geometría GeoJSON `Polygon` en una celda, entre comillas |

## Informe

El panel muestra (y la respuesta de `POST /v1/panel/integracion/cargas-csv/{id}/continuar` devuelve):

```json
{
  "id": "…",
  "estado": "terminada",
  "filas_total": 20,
  "aceptadas": 17,
  "sin_cambios": 1,
  "rechazos": [
    {
      "fila": 7,
      "type": "https://obravecina.org/problemas/datos_invalidos",
      "title": "Datos inválidos",
      "status": 422,
      "codigo": "datos_invalidos",
      "errors": [
        { "puntero": "/area/coordinates/0", "codigo": "poligono_abierto", "detalle": "El primer y el último punto del anillo deben ser iguales." }
      ]
    }
  ]
}
```

- `fila` cuenta desde 1 en la primera fila de datos (la cabecera es la fila 0).
- Volver a subir el mismo archivo no duplica obras: las filas ya cargadas salen como `sin_cambios`.
- Un CUI de otra municipalidad se rechaza con `no_encontrado`, sin revelar que existe.

## Panel (no forma parte de `/v1` pública)

| Método y ruta | Rol | Qué hace |
|---|---|---|
| `GET /api/v1/panel/integracion/cargas-csv/plantilla` | administración | Descarga la plantilla |
| `POST /api/v1/panel/integracion/cargas-csv` (`text/csv`) | administración | Crea la carga, valida la cabecera, procesa el primer tramo |
| `POST /api/v1/panel/integracion/cargas-csv/{id}/continuar` | administración | Procesa el siguiente tramo; devuelve el informe parcial |
| `GET /api/v1/panel/integracion/cargas-csv/{id}` | administración | Informe |
