# Implementation Plan: Configuración y operación de la instalación

**Branch**: `009-configuracion-instalacion` | **Date**: 2026-12-19 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/009-configuracion-instalacion/spec.md`, con las
clarificaciones del 2026-12-14 y el inventario actualizado con las claves de 008 (D-127).

## Summary

La 009 cierra dos promesas de la constitución 3.3:

- **Principio II**: crea el rol "operación de la instalación", fuera de toda municipalidad y con
  doble factor siempre. Crea municipalidades, invita a su primera administradora, reinicia el
  factor de la última y administra el nivel instalación, sin acceso a lo que escriben o
  fotografían los vecinos.
- **Principio XIII**: completa la herencia de parámetros código → país → instalación →
  municipalidad → obra → punto, con perfiles de país versionados, una pantalla de configuración
  compartida y plazos de conservación de fotos.

Enfoque técnico (detalle en [research.md](./research.md)):

- **El operador queda aislado por construcción** (D-130 a D-133). Entra como `authenticated` con
  su credencial. No tiene filas en `funcionarios` ni en `roles_funcionario`, y unos disparadores
  impiden que las tenga, así que ninguna política ciudadana actual lo deja pasar. `es_operador()`
  es `SECURITY INVOKER` y lee solo la fila propia de `operadores`, sin recursión. Una prueba pgTAP
  barre todas las tablas ciudadanas y además vigila `pg_policies` contra regresiones. **No hay
  `SECURITY DEFINER` ni `CREATE ROLE`.**
- **Doble factor en tres capas** (D-133): identidad, middleware del servidor y
  `operadores.factor_confirmado_en` en las políticas. La base de Amplify no ve `aal` ni `amr`
  (skill `aws-amplify`, `backend-auth-keys.md`), así que no puede atar la política a la sesión.
  Queda anotado en Complexity Tracking.
- **`valores_parametro` se amplía sin romper 005** (D-138). Se quitan los `check` de 005 y se
  agregan índices únicos parciales y un rango estrechado. `anon` lee solo las columnas de valor,
  con permisos por columna. Se conserva `unique (nivel, obra_id, clave)`, del que depende el
  `onConflict` de 005.
- **La herencia ajusta, no ignora** (D-139). `resolverParametro` en el dominio y
  `parametro_vigente` en SQL ajustan al rango que llega y al sentido de privacidad. Los mismos
  vectores ([contracts/vectores-herencia.json](./contracts/vectores-herencia.json)) prueban las
  dos implementaciones. Ajustar al leer evita reescribir las filas de otras municipalidades.
- **Perfiles de país** en `config/paises/*.json` (D-141), validados con JSON Schema y
  `validarPerfilPais`. El generador de parámetros los convierte en `paises` y `valores_pais`.
- **Conservación de fotos** (D-143): una tarea nueva del cron, `obras.terminada_en`, un conteo en
  `borrados_por_plazo` para el time-lapse y la marca "Por vencer" en la cola.

## Technical Context

**Language/Version**: TypeScript estricto (Node ≥ 24) y SQL de PostgreSQL 17 (imagen de
`tests/docker`; PostgREST v13).

**Primary Dependencies**: las que ya hay. Hono (API), React + Vite (panel),
`@aws-amplifygen3/backend-client-js` (Data API), `@aws-amplifygen3/auth-js` (identidad; solo en
`packages/adapters-aws`), Better Auth (local) y `ajv` 2020 (ya instalado; ahora valida los
perfiles de país). **No hay dependencias nuevas.**

**Storage**: PostgreSQL de Amplify Gen 3 (AWS) y PostgreSQL + PostgREST (Docker y GCP).

- Tablas nuevas: `operadores`, `avisos_operador`, `auditoria_instalacion`, `paises`,
  `valores_pais` y `borrados_por_plazo`.
- Tablas ampliadas: `valores_parametro`, `municipalidades` (`pais`), `obras` (`terminada_en`) y
  `auditoria` (`elemento_tipo`).
- Archivos versionados: `config/paises/pe.json`.

**Testing**:

- Vitest: dominio, con los vectores compartidos y la prueba que recorre todo el catálogo;
  servidor; contrato en memoria; comando de instalación.
- pgTAP en `tests/db`: aislamiento del operador, herencia SQL, disparadores, conservación.
- `tests/docker`: PostgREST.
- Stack local de Amplify: V-2 a V-4.
- Playwright: panel de operación y pantalla de configuración.

**Target Platform**: Amplify Gen 3 con `adapter-nodejs` (ruta `/api`), Cloud Run (GCP) y Docker.

**Project Type**: Web (monorepo pnpm: `apps/web`, `server`, `packages/*`, `tools/`).

**Performance Goals**:

- `parametro_vigente` hace como mucho 6 lecturas por índice y es `stable`, para que no pese en
  las políticas que lo llaman.
- La pantalla de configuración trae el catálogo resuelto en un solo pedido
  (`parametros_resueltos`).
- Una administradora encuentra y cambia un parámetro en menos de 1 minuto (SC-005).

**Constraints**:

- Cero `SECURITY DEFINER` y cero `CREATE ROLE` (principio XI; 008 V-1).
- Solo `anon`, `authenticated` y `service_role`.
- Ningún claim propio en el JWT.
- Sin procesos de fondo: el cron cada `cron.intervalo_horas` (ADR 0009).
- Migraciones aditivas y compatibles con el código anterior.
- Ningún SDK de nube fuera de `packages/adapters-*`.
- Ningún texto fijo en `apps/web`.

**Scale/Scope**:

- Una instalación con pocos operadores y decenas de municipalidades.
- Unos 67 parámetros en el catálogo.
- Cientos a miles de filas en `valores_parametro`.
- Miles de fotos por obra a lo largo de su vida.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principio | Cómo lo cumple el diseño | Estado |
|---|---|---|
| I. Privacidad primero | Plazos de conservación con sentido "solo bajar" (`fotos.*`); borrado sin guardar las fotos y auditado por conteo (FR-020); la ley de datos sale del perfil de país; el operador no ve contenido de vecinos | ✅ |
| II. Vecinos sin cuenta | Operador fuera de toda municipalidad, con doble factor siempre (tres capas, D-133) y sin la excepción de demostración (D-132, D-133); la marca de demostración es inmutable en la base (disparador) y única (índice existente) | ✅ con una nota (Complexity Tracking) |
| III. Seguridad verificable | RLS con una política por operación y rol en cada tabla nueva; `anon` no escribe; el aislamiento del operador se garantiza en la base y se prueba en todas las tablas, con una guardia contra regresiones en `pg_policies`; permisos comprobados en el servidor y en la base; auditorías solo-agregar | ✅ |
| IV. La IA ayuda, no decide | La 009 no usa IA; `ia.*` solo entra a la pantalla dentro de su rango | ✅ N/A |
| V. Sentimiento sobre la obra | `opinion.minimo_publicar` es "solo subir"; `anon` lee el valor municipal para que la página pública nunca use un mínimo más bajo (D-138); los límites de una opinión por persona, punto y semana siguen como "solo código" | ✅ |
| VI. Abierto y portable | Puertos `RepositorioOperacion`, `RepositorioConfiguracion` y `RepositorioConservacion`; adaptadores en memoria, PostgREST (Docker/GCP) y Data API (AWS) con las mismas pruebas de contrato; el dominio es puro; los perfiles de país son archivos | ✅ |
| VII. Costo controlado | Sin servicios nuevos; una tarea más del cron existente | ✅ |
| VIII. Pruebas primero | Herencia, rangos, privacidad, permisos del operador, último operador, marca de demostración y conservación con pruebas antes de implementar (FR-022); cada FR con una prueba que cita su ID | ✅ (se verifica en las tareas) |
| IX. Bilingüe | Pantallas, explicaciones de parámetros (`parametros.<clave>`), emergencias del perfil y problemas RFC 9457 en es/en | ✅ |
| X. Solo demo | Correos `*@demo.example`, "Municipalidad Demo Norte" y un perfil de prueba `zz.json` solo en `tests/`; el perfil `pe` nombra la ley y el CUI del país, no municipalidades | ✅ |
| XI. Amplify según su skill | Migraciones con marca de tiempo, aditivas, sin `SECURITY DEFINER` y con `search_path = ''`; `db lint` en el CI; preview antes de producción; las restricciones de `valores_parametro` solo se amplían | ✅ con V-3 |
| XII. Agentes con límites | El comando de instalación es solo de Marco (se suma al ADR 0006 y a `CLAUDE.md`); el plan no despliega; V-2 y V-4 en preview son de Marco | ✅ |
| XIII. Configurable | Completa el catálogo (+2 claves), la herencia con estrechamiento y ajuste, la auditoría de cada cambio, la aplicación desde la siguiente acción y los perfiles de país | ✅ |

**Resultado del gate (antes de Phase 0)**: pasa. Riesgo principal: la base de Amplify no ve el
nivel de autenticación (`aal`) de la sesión. Se resuelve con las tres capas de D-133 y se anota
abajo. Hay un riesgo heredado: `IdentidadAmplify.sesion()` deduce `segundoFactor` de `aal` y
`amr`, que según el skill no están en el JWT. Se verifica en V-2 antes de US1.

**Re-check después de Phase 1**: pasa.

- Cada tabla nueva del modelo de datos tiene políticas por operación para `anon` y
  `authenticated`.
- Ninguna función nueva es `SECURITY DEFINER`.
- Las escrituras con `service_role` son las del patrón ya aceptado en 004 y 008: alta de
  municipalidad, invitaciones, auditoría y conservación, siempre después de comprobar la sesión.
- Los contratos no exponen contenido ciudadano. Las rutas que lo devolverían no existen a
  propósito, y una prueba de contrato lo verifica.

## Project Structure

### Documentation (this feature)

```text
specs/009-configuracion-instalacion/
├── plan.md                       # Este archivo
├── research.md                   # D-130 a D-146 y verificaciones V-2 a V-4
├── data-model.md                 # Tablas, políticas, funciones y migraciones
├── quickstart.md                 # Validación de punta a punta
├── contracts/
│   ├── operacion.openapi.yaml    # Panel de operación: sesión, operadores, municipalidades, auditoría
│   ├── configuracion.openapi.yaml# Pantalla de configuración (panel y operación)
│   ├── perfil-pais.schema.json   # JSON Schema 2020-12 de config/paises/*.json
│   ├── vectores-herencia.json    # Casos compartidos entre el dominio y SQL
│   ├── comando-instalacion.md    # pnpm obravecina:instalar (solo Marco)
│   └── pantallas.md              # Rutas de la SPA, textos y comportamiento
├── checklists/requirements.md    # (de /speckit.specify)
└── tasks.md                      # Lo crea /speckit.tasks (no este comando)
```

### Source Code (repository root)

```text
config/paises/
└── pe.json                          # perfil de Perú (FR-017)

packages/domain/src/configuracion/
├── catalogo.ts                      # + fotos.aprobadas_tras_cierre_dias, punto.nombre_max_caracteres;
│                                    #   validarValor con el rango que llega; valorVigente → resolverParametro
├── resolver.ts                      # resolverParametro: vigente, origen, rango por nivel, ajustado
├── perfil-pais.ts                   # validarPerfilPais (catálogo, privacidad, detector)
├── conservacion.ts                  # vencimientos y "por vencer"
└── operacion.ts                     # último operador, última administradora, motivo y canal

packages/ports/src/index.ts          # + RepositorioOperacion, RepositorioConfiguracion,
                                     #   RepositorioConservacion

packages/adapters-local/src/
├── memoria-operacion.ts             # repositorios en memoria (pruebas y contrato)
└── postgrest.ts                     # + repositorios de 009

packages/adapters-aws/src/
└── backend.ts                       # + repositorios de 009 (Data API; credencial del actor o service_role)

server/src/
├── middleware/sesion-operador.ts    # segundo factor, sin demostración, operador activo (D-133)
├── rutas/v1/operacion.ts            # /v1/operacion/* (sesión, operadores, municipalidades, auditoría)
├── rutas/v1/configuracion.ts        # /v1/panel/configuracion y /v1/operacion/configuracion
├── rutas/cron.ts                    # + tarea fotos_conservacion
├── i18n/{es,en}.ts                  # + problemas de 009
└── contenedor.ts / arranque.ts      # montan lo nuevo si el contenedor lo ofrece (patrón actual)

apps/web/src/
├── operacion/                       # panel de operación
├── configuracion/PantallaConfiguracion.tsx   # pantalla compartida (D-144)
├── panel/                           # + entradas a configuración; cola con "Por vencer"
├── publica/                         # + aviso de borrados por plazo en el time-lapse
└── i18n/{es,en}.ts                  # + operacion.*, configuracion.*, parametros.<clave>, paises.*

tools/
├── parametros/generar-migracion.ts  # + paises y valores_pais; migración 20261219007000
├── parametros/buscar-numeros.ts     # SC-001: números del inventario sin su clave en specs 001–008
├── paises/validar.ts                # pnpm paises:validar (FR-016)
└── instalacion/instalar.ts          # pnpm obravecina:instalar (solo Marco; D-134)

migrations/20261219007000 … 20261219007600_*.sql   # ver data-model.md

tests/
├── db/{operador_aislamiento,operadores,municipalidades_demostracion,valores_parametro_niveles,
│       parametros_herencia,paises,conservacion_fotos}.test.sql
├── paises/zz.json                   # perfil de demostración para SC-006
└── e2e/{operacion,configuracion}.spec.ts
```

**Structure Decision**: se mantiene el monorepo existente.

- Lo puro va a `packages/domain/src/configuracion/` y las interfaces a `packages/ports`.
- Cada plataforma va a su `packages/adapters-*`; GCP reutiliza el adaptador PostgREST.
- Los casos de uso y las rutas van a `server`, y las pantallas a `apps/web`.
- Los perfiles de país viven en `config/`, fuera del código, porque se agregan por PR sin tocar
  el núcleo (SC-006).
- El comando de instalación vive en `tools/`, como los demás generadores y scripts, y no se
  empaqueta en el servidor.

## Decisiones clave (resumen; detalle en research.md)

1. **Aislamiento del operador por construcción** (D-130, D-131, D-132): sin pertenencia no hay
   acceso; `es_operador()` sin recursión; disjunción con las funcionarias; prueba de barrido más
   guardia de `pg_policies`.
2. **Doble factor en tres capas** (D-133): identidad, servidor y base
   (`factor_confirmado_en`).
3. **Comando de instalación** (D-134): idempotente, solo crea el primer operador y muestra el
   enlace una vez; es solo de Marco.
4. **Alta de municipalidad con `service_role`** (D-136): la marca de demostración es inmutable por
   disparador y única por índice.
5. **`valores_parametro` ampliada** (D-138) y **herencia con ajuste** (D-139, D-140): permisos por
   columna para `anon`, vectores compartidos entre el dominio y SQL.
6. **Perfiles de país generados a tablas** (D-141), y **conservación por cron** (D-143).
7. **Inventario reconciliado con el catálogo** (D-142): el catálogo manda; la spec suma 9 claves
   y corrige `propuesta.atrasada_dias`.

## Seguimiento

- [ ] Actualizar el inventario de `spec.md` (D-142): sumar las 9 claves de 005 a 007 y corregir
      `propuesta.atrasada_dias` a 7 días (3–14). Entra como tarea de documentación en
      `/speckit.tasks`.
- [ ] **(Marco)**: V-2 y V-4 contra un preview antes de unir US1.
- [ ] **(Marco)**: sumar `pnpm obravecina:instalar` (`tools/instalacion/instalar.ts`) a la lista
      de scripts que solo él corre, en el ADR 0006 y en `CLAUDE.md`.
- [ ] Confirmación legal de los plazos `fotos.*` en el piloto (Assumptions de la spec).

## Complexity Tracking

| Punto a revisar | Por qué se necesita | Alternativa más simple descartada porque |
|---|---|---|
| El doble factor del operador no se puede atar a la sesión dentro de la RLS: la base comprueba `factor_confirmado_en` de la cuenta, y la sesión con segundo factor la garantizan la identidad y el servidor (D-133) | La Data API de Amplify no lleva `aal`, `amr` ni `sid` a SQL y no acepta claims propios | `auth.jwt() ->> 'aal'`: el claim no existe. Tabla de sesiones por `sid`: SQL no ve el `sid`. `SECURITY DEFINER` sobre el esquema de identidad: prohibido |
| `anon` lee `valores_parametro` (solo las columnas de valor) | `parametro_vigente` es `SECURITY INVOKER` y lo usan vistas públicas; sin el valor municipal, la página pública usaría el mínimo por defecto aunque la municipalidad lo haya subido (principio V) | Tabla de valores públicos aparte: dos fuentes que mantener iguales. `SECURITY DEFINER` en `parametro_vigente`: prohibido |
| Alta de municipalidad, invitaciones, reinicio de factor y conservación con `service_role` | Tocan la identidad, las semillas y dos auditorías, y la Data API no abre transacciones de varios pedidos; es el patrón de 004 y 008 | Hacerlo todo con la credencial del operador: exigiría darle `insert` en tablas municipales y de auditoría, más superficie que comprobar en el servidor y proteger con disparadores |
