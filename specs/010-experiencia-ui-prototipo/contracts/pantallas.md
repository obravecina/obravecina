# Contrato: pantallas de la 010

Todas usan [componentes.md](./componentes.md) y [tokens.md](./tokens.md). Todo texto sale de
`apps/web/src/i18n/es.ts` y `en.ts`. Las rutas existentes no cambian de URL ni de comportamiento.

## `/` — Inicio (FR-019, US3)

```
┌ Cabecera: [icono] ObraVecina · Mapa · Cómo funciona · Mis casos · … · ES|EN ┐
│ h1 «Sigue las obras de tu barrio»  (inicio.titulo)                          │
│ p  inicio.instrucciones · inicio.sinCuenta (se conservan)                    │
│ [Buscar por CUI ________] [Buscar]   ← patrón del perfil de país vigente     │
│ [Ver el mapa]  [Cómo funciona]                                               │
│ h2 «Obras»                                                                   │
│ ┌Tarjeta───────────────┐ ┌Tarjeta───────────────┐                            │
│ │ Nombre de la obra    │ │ …                    │  1 col <600, 2 ≥900, 3 ≥1250│
│ │ [CUI 1234567] [Activa]│ │                      │                            │
│ │ Municipalidad X      │ │ [Demostración]       │                            │
│ │ 4 puntos · foto 12 dic│ │                      │                            │
│ └──────────────────────┘ └──────────────────────┘                            │
│ [Ver más obras]  ← si `siguiente` no es null                                 │
└ Pie ─────────────────────────────────────────────────────────────────────────┘
```

- Lista: `GET /api/v1/publica/obras`; «Ver más» pide `?desde=<siguiente>` y agrega.
- Sin obras → `Vacio` (`inicio.vacio`); sin conexión → `Aviso` (`inicio.sinConexion`). El
  buscador y los enlaces siguen visibles.
- CUI inválido: mensaje `inicio.buscar.formato` con el nombre del identificador del perfil
  (`CUI`) y sin navegar. Válido: navega a `/obras/{cui}` con `Enlace`.

## `/obras/:cui` — Página pública (FR-017, FR-018)

- Sin cambios de estructura de la 007, con los componentes base.
- Si `obra.demostracion`, `FranjaDemostracion` arriba del `h1`: es «Municipalidad de
  demostración · datos ficticios» / en «Demo municipality · fictional data».

## `/como-funciona` — Guía (FR-021 a FR-023, US4)

Ruta estática del cliente, en el bloque `Vecinos` de `App.tsx`; se precachea con la app.

1. **Cinco pasos** (`<ol>`), cada uno con título y una frase:
   1. Llega al punto de foto de la obra (marca en el sitio o mapa).
   2. Toma la foto guiada; caras y placas se difuminan en tu teléfono.
   3. Da tu opinión sobre la obra (sin cuenta).
   4. La municipalidad revisa, modera y responde.
   5. Sigue el avance en la página pública y el time-lapse.
2. **Salvaguardas** (`<ul>`), con valores de `numeroVigente`:
   - `como.salvaguardas.unaOpinion` → `opinion.por_telefono_punto_semana` opinión por teléfono,
     punto y semana.
   - `como.salvaguardas.umbral` → los resultados se publican desde `opinion.minimo_publicar`
     opiniones.
   - `como.salvaguardas.topeIa` → la IA solo propone borradores; cada municipalidad tiene un tope
     mensual (`ia.tope_mensual_usd`, por defecto en el catálogo) y una persona aprueba todo.
   - `como.salvaguardas.privacidad` → la ubicación solo valida el punto y se descarta; enlace a
     `/privacidad`.
3. **Glosario** (`<dl>`): CUI, expediente técnico, residente de obra, supervisor de obra,
   valorización, adicional de obra, ampliación de plazo, recepción de obra, liquidación de obra.
   Definiciones de una o dos frases, en lenguaje claro, sin citar entidades reales salvo el
   significado general del término.
4. **Pruébalo** (`Tarjeta`): toma la primera página de `GET /api/v1/publica/obras` y muestra hasta
   3 obras con `demostracion = true`; incluye el enlace «Entrar como funcionario de demostración»
   a `/panel` (004). Si no hay ninguna obra de demostración, la tarjeta no se muestra.

No hay reproductor de guion, modo demostración global ni texto por municipalidad.

## `/panel/*` (FR-025, FR-026)

- `NavPildoras` reemplaza `panel-nav`; sección actual con `aria-current="page"`.
- Preguntas y casos: `ChipDatoOculto` sobre el texto ya filtrado.
- Fotos (evidencia): `Tarjeta` con la foto, `Insignia` de estado y acciones `Boton`.
- Obra: el fragmento para insertar de la 007 conserva su `textarea` de solo lectura y usa
  `BotonCopiar` (mismo texto `panel.obra.insertar.copiar`).
- Borrador de IA: `Insignia tono="ia"` + modelo + fecha; sin citas ni verificación.
- Avisos de demostración y de vencimiento con `Aviso`.
- Ajustes: la pantalla de configuración de la 009 con los componentes base.
- `/panel/entrar`: `AltaTotp` en el paso `configurar`.

## `/operacion/*` (FR-027)

- Mismos componentes base; ninguno de `panel/`, `publica/`, `caso/`, `opinion/` ni `propuesta/`.
- `/operacion/entrar`: `AltaTotp` en el paso `configurar`.
- Sin cambios de datos ni de rutas de la 009.

## Vistas públicas restantes (FR-024)

`/mapa`, `/obras/:cui/preguntar`, `/obras/:cui/preguntas-frecuentes`, `/casos` (con
`DetalleCaso`), denuncia, emergencia, `/p/:codigo/captura`, opinión (003) y propuestas (005):
mismos flujos; cambian solo contenedores, tarjetas, avisos, botones e insignias. Emergencia usa
`Aviso tono="error"` con `--coral`.
