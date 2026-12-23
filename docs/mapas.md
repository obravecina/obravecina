# Mapa de `/mapa`: demostración, mapa real y copia sin conexión

`/mapa` tiene dos modos. El que se usa lo decide el **build**:

| Modo             | Cuándo                                                | Qué dibuja                                                                                                            |
| ---------------- | ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| **Demostración** | Sin `VITE_MAPA_PMTILES_URL` (o con una ruta inválida) | `/mapas/demostracion.pmtiles` y la geometría inventada de `estiloDemo()`. Es el modo por defecto y el de las pruebas. |
| **Real**         | Con `VITE_MAPA_PMTILES_URL` válida                    | Un extracto de OpenStreetMap en PMTiles, servido desde este mismo sitio. Sin geometría inventada.                     |

Nada sale a servidores de teselas de terceros: el `.pmtiles` y los glyphs se piden al mismo origen
(`/mapas/…`), así que caben en `connect-src 'self'`, `img-src 'self' data: blob:` y
`worker-src 'self' blob:`.

## Variables de build

Se leen al compilar (`pnpm build`); ver [apps/web/.env.example](../apps/web/.env.example).

| Variable                | Obligatoria | Valor                                                                                       |
| ----------------------- | ----------- | ------------------------------------------------------------------------------------------- |
| `VITE_MAPA_PMTILES_URL` | no          | Ruta del mismo origen, p. ej. `/mapas/zona.pmtiles`.                                        |
| `VITE_MAPA_GLYPHS_URL`  | no          | Plantilla `/mapas/fuentes/{fontstack}/{range}.pbf`. Sin ella el mapa real no dibuja textos. |
| `VITE_MAPA_CENTRO`      | no          | `lng,lat,zoom`. Si falta, el centro sale de la cabecera del `.pmtiles`.                     |

Las rutas deben empezar por `/`; se rechazan `//host`, `http(s)://` y cualquier otro esquema, y en
ese caso `/mapa` vuelve sola al modo de demostración (`leerConfigMapa`, `apps/web/src/mapa/zona.ts`).

## Esquema de teselas y estilo

`estiloReal()` (`apps/web/src/mapa/estilo.ts`) está escrito para el **esquema de teselas de
Protomaps v4** (el de los builds públicos de OpenStreetMap de Protomaps):

- capas: `earth`, `landuse`, `water`, `buildings`, `roads`, `places` (el estilo no usa `pois`,
  `landcover`, `boundaries` ni `transit`);
- propiedades que lee: `kind` (p. ej. `park`, `minor_road`, `major_road`, `highway`, `path`),
  `kind_detail` (no se usa todavía) y `name`.

Si el esquema cambia de versión, las capas se quedan vacías sin avisar: revisa con
`pmtiles show <archivo>` y el visor de la herramienta que los nombres de capa y de propiedad sigan
siendo estos. Las capas de texto solo se declaran si hay `VITE_MAPA_GLYPHS_URL`.

## Licencias y atribución

- **Código:** Apache-2.0, como el resto del repositorio.
- **Datos del mapa:** © OpenStreetMap contributors, bajo la ODbL. El `.pmtiles` es un dato externo
  al código y **no se versiona**. El mapa lo atribuye con `© OpenStreetMap contributors` (texto
  `mapa.atribucion` de los catálogos, control de atribución compacto de MapLibre).
- **Glyphs:** Noto Sans Regular y Noto Sans Medium, rangos `0-255`, `256-511` y `8192-8447`, con la
  licencia SIL Open Font License 1.1 (copia en `apps/web/public/mapas/fuentes/LICENSE-OFL.txt`).
  Son los `.pbf` ya generados del proyecto público `protomaps/basemaps-assets`, carpeta `fonts/`.
  Pesan unos 65 a 130 KB cada rango (unos 540 KB en total) y sí van en Git.
- **Bibliotecas:** `maplibre-gl` (BSD-3-Clause) y `pmtiles` (BSD-3-Clause). No se agregó ninguna
  dependencia nueva ni con licencia GPL o AGPL.

### Cómo reponer los glyphs (si hiciera falta)

Los tres rangos de cada pila, desde la raíz del repositorio:

```sh
BASE=https://raw.githubusercontent.com/protomaps/basemaps-assets/main/fonts
for pila in "Noto%20Sans%20Regular" "Noto%20Sans%20Medium"; do
  dir="apps/web/public/mapas/fuentes/$(printf '%b' "${pila//%/\\x}")"
  mkdir -p "$dir"
  for rango in 0-255 256-511 8192-8447; do
    curl -fsSL -o "$dir/$rango.pbf" "$BASE/$pila/$rango.pbf"
  done
done
curl -fsSL -o apps/web/public/mapas/fuentes/LICENSE-OFL.txt "$BASE/OFL.txt"
```

## Generar un `.pmtiles` de prueba (fuera de Git)

Necesitas la herramienta `pmtiles` (go-pmtiles) instalada en tu máquina. Los valores entre
`<…>` son marcadores: usa los tuyos y no los guardes en el repositorio.

```sh
# 1. Elige la fecha de un build público de Protomaps (lista en maps.protomaps.com/builds).
# 2. Extrae solo tu zona, hasta el zoom 15:
pmtiles extract https://build.protomaps.com/<FECHA>.pmtiles \
  apps/web/public/mapas/zona.pmtiles \
  --bbox=<oeste>,<sur>,<este>,<norte> \
  --maxzoom=15

# 3. Comprueba el tamaño, el esquema y el centro:
pmtiles show apps/web/public/mapas/zona.pmtiles
```

- Un distrito hasta el zoom 15 suele pesar unos 5 a 30 MB; el zoom 16 puede duplicarlo.
- `apps/web/public/mapas/*.pmtiles` está en `.gitignore` (la demostración es la única excepción).
  Comprueba con `git check-ignore -v apps/web/public/mapas/zona.pmtiles`.
- Compila con las variables y despliega el preview con el procedimiento de siempre
  ([despliegue-aws.md](despliegue-aws.md)). El archivo debe estar en `apps/web/public/mapas/` **al
  compilar**, para que quede en la salida. Los scripts de despliegue los corre Marco.
- El servidor del preview debe responder `Accept-Ranges: bytes` y `206` con `Content-Range` para
  `/mapas/zona.pmtiles` (así lee el mapa solo los pedazos que necesita), y `200` con
  `Content-Length` a una petición sin `Range` (la descarga sin conexión).

## Copia sin conexión (opt-in)

- El `.pmtiles` y los glyphs **no están en el precaché** del service worker
  (`globIgnores: ['insertar.*', 'mapas/**']`). `pnpm fragmentos:verificar` comprueba que el
  precaché de `dist/sw.js` no tenga `.pmtiles` ni `.pbf`, que `uqr` sí esté y que
  `.vite/manifest.json` no.
- El botón **«Guardar mapa para usar sin conexión»** baja el archivo entero con una petición normal
  (`200 OK`, sin `Range`), con barra de avance (indeterminada si el servidor no manda
  `Content-Length`), y lo guarda en **OPFS** o, si OPFS no escribe de verdad (se sondea al
  ejecutar: Safari puede tener `getDirectory` sin `createWritable`), en **IndexedDB**.
- Un mapa solo cuenta como guardado si su metadato se escribió al final y el tamaño del archivo
  coincide; una descarga cortada nunca se abre. Se guardan `etag`, `last-modified` y tamaño para
  avisar «Hay una versión más nueva del mapa».
- El mapa lee la copia con un `Source` propio (`FuenteBlob`, `Blob.slice`) que reemplaza en el
  `Protocol` de `pmtiles` a la lectura remota. Al **borrar**, se quita esa entrada
  (`protocolo.tiles.delete(url)`) antes de recargar el mapa, y la lectura remota por rangos vuelve.
- La copia depende de la cuota del navegador (`navigator.storage.estimate()` avisa si no cabe) y el
  sistema puede desalojarla; se pide `navigator.storage.persist()` como mejor esfuerzo.

## Qué se prueba a mano con un extracto real

Las pruebas automáticas usan el modo de demostración y dobles de OPFS e IndexedDB. Con un extracto
real en el preview hay que mirar a mano:

1. Calles, parques y nombres legibles en 320, 360 y 1280 px; la atribución visible.
2. `206` y `Content-Range` sobre el archivo real; `200` y `Content-Length` sin `Range`.
3. Guardar, pasar a modo avión y recargar; borrar y comprobar que el mapa vuelve por red.
4. Chrome (OPFS) y Safari (respaldo en IndexedDB); tiempo y espacio con datos móviles.

## Mapas por municipalidad (015-a)

En `/operacion`, abre la ficha de la municipalidad y busca **Mapa de la zona**. El rectángulo
sugerido cubre las áreas de las obras activas y terminadas, con un kilómetro de margen por lado.
Puedes editarlo. Si no hay áreas, completa oeste, sur, este y norte en grados.

1. Copia el comando de la ficha y ejecútalo desde la raíz con Node, pnpm y go-pmtiles instalados.
   Por ejemplo, para una zona ficticia usa
   `scripts/generar-mapa-zona.sh --bbox -2,-1,-1,0 --nombre ejemplo`. La descarga remota de
   Protomaps es un **paso manual del operador**. El script usa la fecha UTC de ayer. Si ese build
   aún no existe, elige uno publicado y pasa su URL con `--fuente`. Para repetir la extracción
   desde un archivo local usa `--fuente <archivo>`. Los agentes solo prueban con una fuente local
   y un ejecutable simulado.
2. El script comprueba que Git ignora el destino, extrae hasta el zoom 15 y verifica los límites,
   las seis capas y los campos del estilo real antes de reemplazar el archivo. Anota la ruta,
   los bytes y los límites que imprime. El archivo queda en `apps/web/public/mapas/` y nunca se
   agrega a Git. Inclúyelo en los archivos estáticos del mismo origen al preparar la publicación.
3. Con la migración de mapas aplicada y el archivo publicado, introduce la ruta en la ficha
   (por ejemplo, `/mapas/ejemplo.pmtiles`) y pulsa **Vincular mapa**. La pantalla comprueba
   `HEAD` con estado 200 y tamaño positivo. Verifica el tamaño, los límites, la versión y ambas
   auditorías. Si reemplazas el archivo, vuelve a vincularlo para incrementar la versión.
4. **Quitar mapa** retira el vínculo y aumenta la versión. Conserva el archivo estático.
   `GET /api/v1/mapa/zonas` solo lista los vínculos actuales y admite cinco minutos de caché.

La elección de zona en el teléfono y las copias sin conexión por versión quedan para 015-b.
La extracción en un worker remoto y el alojamiento en un bucket o CDN aparte quedan para la fase 2.
