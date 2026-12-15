# Contrato de pantallas: captura guiada

Rutas de la PWA y lo que cada pantalla garantiza. Todos los textos salen del catálogo es/en
(FR-014); `?lang=es|en` funciona en todas las rutas.

| Ruta | Pantalla | Garantías |
|---|---|---|
| `/p/:codigo` | Ficha del punto (entrada del QR) | Carga en menos de 5 s con 4G (SC-005); muestra el nombre del punto y de la obra; si el punto está inactivo, lo dice y enlaza la página de la obra. |
| `/p/:codigo/llegada` | Llegada al punto | Muestra la distancia y la dirección hasta el punto; habilita "Abrir la cámara" solo dentro del radio (FR-003). |
| `/p/:codigo/captura` | Cámara guiada | Antes de la cámara: aviso de privacidad, si falta (FR-019), explicación de cada permiso (FR-013) y el aviso "No ingreses a la obra", que sigue visible mientras la cámara está activa (FR-005). Guía con texto más vibración o sonido (FR-015). Disparo automático (FR-007); disparo manual a los 20 s (FR-009). |
| `/mapa` | Mapa de obras y puntos | Historia 3 (P3). |
| `/pendientes` | Fotos pendientes de envío | Lista y permite borrar (FR-018). |
| `/privacidad` | Política completa | Enlazada desde el aviso (FR-019). |

## Estados de la guía (anunciados también por lector de pantalla)

`buscando_ubicacion` → `fuera_del_radio` | `ubicacion_imprecisa` → `alineando` → `alineado`
(500 ms estable) → `disparada`; en cualquier estado activo, al cumplir `captura.disparo_manual_tras_s` aparece `manual_disponible`.

## Códigos de error que la pantalla traduce

Los `codigo` de `Problema` en [captura.openapi.yaml](./captura.openapi.yaml) se traducen con las
claves `errores.captura.<codigo>` del catálogo.
