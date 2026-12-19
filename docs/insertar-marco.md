# Insertar la obra en otra web

La página de una obra se puede mostrar dentro de otra web (por ejemplo, la de la municipalidad)
con un `<iframe>`. El marco muestra el nombre de la obra, un selector de punto, el time-lapse del
punto, el ánimo del barrio, la última respuesta y un enlace a la obra completa. No usa cookies,
cuentas ni terceros. Contrato completo:
[specs/007-pagina-publica/contracts/insertar.md](../specs/007-pagina-publica/contracts/insertar.md).

## Código de inserción

Una sola línea. En el panel, la pantalla de la obra lo muestra listo para copiar, con el `title`
en el idioma elegido.

```html
<iframe
  src="https://{origen}/insertar/obras/{cui}?lang=es"
  title="Time-lapse y ánimo del barrio de la obra"
  loading="lazy"
  sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
  referrerpolicy="no-referrer"
  style="width:100%;max-width:640px;aspect-ratio:3/4;border:0"
></iframe>
```

Reemplaza `{origen}` por el origen de la app y `{cui}` por el CUI de la obra.

El `sandbox` no lleva `allow-same-origin`: el marco corre con un origen opaco, sin cookies ni
almacenamiento, y ninguna de las dos páginas puede leer a la otra.

## Parámetros

| Parámetro | Valores                                               | Si falta o es inválido                          |
| --------- | ----------------------------------------------------- | ----------------------------------------------- |
| `lang`    | `es`, `en`                                            | sigue a `navigator.language` (español o inglés) |
| `punto`   | código público de 8 caracteres de un punto de la obra | abre el punto con la foto más reciente          |

## Cabeceras de `/insertar/*`

```text
Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self';
  connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors *
Cross-Origin-Resource-Policy: cross-origin
Referrer-Policy: no-referrer
Cache-Control: public, max-age=<publica.actualizacion_max_min·60>
```

- Sin `X-Frame-Options`, sin COOP ni COEP y sin `Set-Cookie`.
- La página completa (`/obras/{cui}`) y el resto de la app siguen con `frame-ancestors 'none'`: solo
  se puede insertar el marco.
- Las rutas `/api/v1/publica/*` responden con `Access-Control-Allow-Origin: *` y sin credenciales.
- El marco se compila aparte como script clásico (`insertar.js`) más un archivo CSS
  (`insertar.css`): la CSP no admite módulos ni estilos en línea. No entra al precaché de la PWA.

## Presupuesto de peso

| Medida                                                          | Límite          |
| --------------------------------------------------------------- | --------------- |
| HTML + JS + CSS del marco, sin comprimir                        | menos de 70 KB  |
| JSON de la vista pública del peor caso (30 puntos, 300 cuadros) | menos de 30 KB  |
| Total antes de las imágenes                                     | menos de 100 KB |
| Pedidos a otros dominios y cookies                              | 0               |

`tests/build/insertar-peso.test.ts` construye el marco y falla si algún límite se pasa.

## Fotos de demostración

**`pnpm demo:fotos` solo genera las imágenes sintéticas en el almacén local.** En un entorno
desplegado, el time-lapse de demostración muestra cuadros sin imagen después de cada reinicio de la
demostración, hasta que se suban imágenes de demostración por el camino normal de aprobación.
