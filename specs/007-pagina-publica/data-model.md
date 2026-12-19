# Data Model: Página pública y time-lapse

Dos tablas nuevas, ningún cambio de columnas en tablas existentes. Las fechas se guardan en UTC
(`timestamptz`); solo las metas agrupan por semana de Lima (D-97). Migraciones en
[research.md](./research.md) D-107.

## Tablas

### `versiones_reducidas` (D-95, D-96)

Una fila por foto aprobada que ya tiene sus versiones livianas.

| Columna | Tipo | Reglas |
|---|---|---|
| `captura_id` | `uuid` PK, FK `capturas(id)` | la captura está `aprobada` al insertar (disparador) |
| `clave` | `text` único | `^[A-Za-z0-9_-]{22}$` (128 bits, base64url) |
| `anchos` | `smallint[]` | los anchos generados, p. ej. `{480,1280}` |
| `creada_en` | `timestamptz` | `default now()` |

- Objetos: `reducidas/v-{clave}-{ancho}.webp` (no choca con `reducidas/{uuid}-silueta.webp` de la
  001). `esObjetoFotoValido` ya los acepta.
- Disparador `validar_version_reducida` (sin `SECURITY DEFINER`): el insert falla si la captura no
  está `aprobada`.
- RLS: `anon` y `authenticated` sin ninguna operación (políticas `… is not null and false` por
  operación, como `fichas_obra`). Solo `service_role`. La clave llega al público solo dentro de la
  instantánea.
- Se borra la fila al retirar la foto, al borrar su captura y en el reinicio de la demostración.

### `instantaneas_publicas` (D-93, D-94)

| Columna | Tipo | Reglas |
|---|---|---|
| `obra_id` | `uuid` PK, FK `obras(id)` | |
| `cui` | `text` único | copia de `obras.cui`, para leer por CUI sin unir |
| `esquema` | `smallint` | versión del formato de `datos` (empieza en 1) |
| `version` | `bigint` | sube en cada regeneración; es el `ETag` y el control de carrera |
| `datos` | `jsonb` | `InstantaneaPublica` (abajo); `jsonb_typeof = 'object'` |
| `generada_en` | `timestamptz` | |
| `sucia` | `boolean` | `default false`; la marca una opinión nueva o una regeneración fallida |
| `sucia_desde` | `timestamptz` null | coherente con `sucia` (`check`) |

- RLS:
  - `anon` `SELECT`: `using (exists (select 1 from public.obras o where o.id = obra_id and
    o.estado in ('activa','terminada')))`. Con `grant select (obra_id, cui, esquema, version,
    datos, generada_en)`: `anon` no ve `sucia`.
  - `anon` `INSERT`/`UPDATE`/`DELETE`: prohibidas por política.
  - `authenticated`: las cuatro prohibidas por política y sin `grant`.
  - `service_role`: todas.
- Regeneración con carrera controlada: `update … set version = version + 1, … where obra_id = $1
  and version = $2`. Si no actualiza ninguna fila, otra instancia ya regeneró.

## Formato de `datos` (`InstantaneaPublica`, esquema 1)

Lo arma `armarInstantanea` en `packages/domain/src/pagina-publica.ts`. Lleva los dos idiomas; la
API devuelve uno (D-106). Ningún campo admite texto libre de vecinos, códigos de caso, motivos de
propuesta, ids anónimos ni datos de funcionarios (FR-008).

```text
InstantaneaPublica
├── obra: { cui, nombre, estado: 'activa'|'terminada', municipalidad }
├── ficha: FichaObra | null          # copia de fichas_obra con datosAl (FR-006, FR-011)
├── resultado: ResultadoPublico      # obra; ya con la regla de 10 (FR-004, SC-006)
├── temas: { id, es, en }[]          # nombres de los temas que aparecen en temasTop
├── puntos: PuntoPublico[]
│   ├── codigo, nombre, estado: 'activo'|'inactivo'
│   ├── resultado: ResultadoPublico
│   └── cuadros: { clave, capturadaEn }[]   # más reciente primero (FR-002, FR-017)
├── respuestas: { id, publicadaEn, es, en|null, enAprobado }[]   # más reciente primero
├── preguntasFrecuentes: { id, preguntaEs, respuestaEs, preguntaEn|null, respuestaEn|null }[]
├── metas: MetaBarrio[]              # D-98
└── generadaEn
```

- `respuestas.firma`: siempre la municipalidad (`obra.municipalidad`), nunca la persona que la
  escribió (`creada_por` no entra).
- `respuestas` no lleva `cita_opinion_id`, `cita_fragmento` ni `captura_id` de la tabla base.
- `MetaBarrio = { tipo: 'racha_semanas' | 'puntos_con_foto_semana' | 'respuestas_publicadas',
  valor: number, total?: number }`. El texto sale del catálogo (`publica.metas.<tipo>`).

## Entradas del dominio (puras)

| Función | Archivo | Qué hace |
|---|---|---|
| `armarInstantanea(entrada, ahora, parametros)` | `pagina-publica.ts` | arma `InstantaneaPublica`; vuelve a aplicar `puedePublicarResultado`; ordena cuadros y respuestas |
| `calcularMetas(fotos, puntos, respuestas, ahora, rachaMin)` | `metas-barrio.ts` | racha y semana actual con `lunesSemanaLima` |
| `rachaSemanas(lunesConFoto, lunesActual)` | `metas-barrio.ts` | semanas seguidas; la semana en curso sin foto no corta |
| `vistaPublica(inst, lang)` | `pagina-publica.ts` | elige idioma con `textoPublicoRespuesta`; quita los cuadros salvo el último |
| `cuadrosDePunto(inst, codigo)` | `pagina-publica.ts` | cuadros de un punto, o `undefined` |
| `puntoPorDefecto(inst, codigo?)` | `pagina-publica.ts` | Q5: el pedido si existe; si no, el de la foto más reciente |
| `cabecerasCachePublica(maxMin)` | `pagina-publica.ts` | D-100 |
| `debeRegenerarAlLeer(fila, ahora, maxMin)` | `pagina-publica.ts` | D-94, camino 2 |
| `claveReducida()` / `objetoReducido(clave, ancho)` | `reducidas.ts` | D-96 (Web Crypto, sin Node) |

`EntradaInstantanea` solo tiene: obra, ficha, resultados (obra y puntos), temas activos, puntos,
fotos aprobadas con clave reducida (`puntoId`, `clave`, `capturadaEn`), respuestas publicadas y
preguntas frecuentes publicadas. Una prueba de tipo (`expectTypeOf`) falla si aparece un campo de
comentario, caso, propuesta o funcionario.

## Puertos nuevos (`packages/ports`)

```text
RepositorioPaginaPublica
  leer(cui) → { datos, version, generadaEn, sucia, suciaDesde } | undefined
  entradaInstantanea(obraId) → EntradaInstantanea | undefined   # undefined si la obra es inactiva
  guardar(obraId, cui, datos, versionAnterior | null) → boolean   # false = otra instancia ganó
  marcarSucia(obraId, ahora)
  porRegenerar(ahora, maxEdadHoras) → obraId[]
  obraDeCaptura(capturaId) / obraDePunto(puntoId) → obraId

RepositorioReducidas
  guardar(capturaId, clave, anchos)
  porClave(clave) → { capturaId } | undefined
  deCaptura(capturaId) → { clave, anchos } | undefined
  borrar(capturaId)
  aprobadasSinReducida(limite) → { capturaId, objeto }[]
  clavesDeDemostracion() → { clave, anchos }[]

ReductorImagenes
  reducir(bytes, anchoPx, calidad) → Uint8Array (image/webp)
```

Implementaciones: `adapters-local` (`postgrest.ts`, `memoria.ts`), `adapters-aws` (`backend.ts`,
mismo SQL), `adapters-gcp` si el adaptador tiene repositorios. `ReductorImagenes` vive en
`server/src/publica/reductor-sharp.ts` (y uno falso en memoria para las pruebas).

## Estados y transiciones

- Captura: `aprobada → retirada` (ya existe en la base). Nuevo efecto: borra `versiones_reducidas`
  y sus objetos, regenera la instantánea (D-104).
- Instantánea: `limpia → sucia` (opinión nueva o regeneración fallida) → `limpia` (regeneración
  correcta). Sin fila hasta la primera regeneración: la ruta pública la crea al primer pedido de
  una obra visible (mismo camino 2 de D-94).

## Reinicio de la demostración

`reiniciar_demostracion()` (D-107) borra, antes de `capturas`, las filas de `versiones_reducidas`
de capturas de la demostración y las de `instantaneas_publicas` de sus obras, y vuelve a sembrar
las capturas aprobadas del time-lapse y sus claves fijas. La tarea `reinicio_demostracion` borra antes los
objetos `reducidas/v-*` de esas claves.
