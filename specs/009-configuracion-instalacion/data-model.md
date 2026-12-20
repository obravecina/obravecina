# Data Model: Configuración y operación de la instalación (009)

**Spec**: [spec.md](./spec.md) | **Research**: [research.md](./research.md)

Todo cambio es aditivo y compatible con la versión anterior del código (principio XI). Cada tabla
nueva lleva en la misma migración:

- `enable row level security`;
- una política por operación y rol (`anon` y `authenticated`), con `(select auth.uid())`;
- `revoke all` y `grant` por operación o por columna.

Ninguna función usa `SECURITY DEFINER` y todas llevan `set search_path = ''`. No se crea ningún
rol. Escribe con `service_role` solo el servidor, después de comprobar la sesión.

## Migraciones (a partir de `20261219007000`, UTC)

| Archivo | Contenido |
|---|---|
| `20261219007000_parametros_configuracion.sql` | Generado por `tools/parametros/generar-migracion.ts`: deja `parametros_defecto` igual al catálogo, con `fotos.aprobadas_tras_cierre_dias` y `punto.nombre_max_caracteres` (D-142) |
| `20261219007100_paises.sql` | Generado desde `config/paises/*.json`: tablas `paises` y `valores_pais`, y `municipalidades.pais` con valor por defecto `'pe'` (D-141) |
| `20261219007200_operadores.sql` | Tablas `operadores`, `avisos_operador` y `auditoria_instalacion`; `es_operador()`; disparadores de conjuntos disjuntos y de último operador activo (D-131 a D-135) |
| `20261219007300_operador_lecturas.sql` | Políticas de lectura del operador en `funcionarios`, `roles_funcionario`, `auditoria` y `valores_parametro`; `auditoria.elemento_tipo` acepta `municipalidad`; disparador de marca de demostración fija; funciones `crear_municipalidad` y `contar_administradoras_activas` (D-136, D-137) |
| `20261219007400_valores_parametro_niveles.sql` | Amplía `valores_parametro` a todos los niveles, agrega el rango estrechado, el disparador nuevo, los permisos por columna, `parametro_vigente` con la herencia completa y `parametro_resuelto` (D-138 a D-140) |
| `20261219007500_conservacion_fotos.sql` | `obras.terminada_en` con su disparador, tabla `borrados_por_plazo`, funciones `capturas_vencidas_por_plazo` y `registrar_borrado_por_plazo`, y `v_panel_cola_fotos` con `vence_en` y `por_vencer` (D-143) |
| `20261219007600_configuracion_reinicio_demo.sql` | Nueva versión de `reiniciar_demostracion()` que vuelve la configuración de la demostración a sus valores (D-145) |

## Entidades

### Parámetro — catálogo en el código, `parametros_defecto` en la base (existen)

La tabla y el tipo no cambian. Entran dos claves:

| Clave | Tipo | Defecto | Rango | Cambia desde | Privacidad |
|---|---|---|---|---|---|
| `fotos.aprobadas_tras_cierre_dias` | entero, días | 1825 | 365–1825 | municipalidad | solo bajar |
| `punto.nombre_max_caracteres` | entero, caracteres | 60 | 30–80 | solo código | — |

Los textos van en `apps/web/src/i18n/{es,en}.ts`, con la clave `parametros.<clave>` (FR-021).

### País — `paises` (nueva, generada)

| Columna | Tipo | Regla |
|---|---|---|
| `codigo` | `text` PK | `^[a-z]{2}$` (ISO 3166-1 alfa-2) |
| `ley_datos` | `text` | 3–120 caracteres, por ejemplo `Ley 29733` |
| `politica_url` | `text` | `https://…` |
| `emergencias` | `jsonb` | arreglo de `{numero, servicio}` con al menos 1 elemento; `servicio` es una clave i18n |
| `identificador_obra` | `jsonb` | `{nombre, patron}`; `patron` es una expresión regular que valida el identificador |
| `zona_horaria` | `text` | IANA, por ejemplo `America/Lima` |
| `idioma` | `text` | `es` o `en` |
| `detector_placas` | `jsonb` | `{id, version, sha256}` |

- RLS: `anon` y `authenticated` leen todo, porque es público y no tiene datos personales. Nadie
  escribe por la Data API, porque las filas llegan con la migración generada.
- **Perú** (`pe.json`, FR-017): `Ley 29733`, emergencias `105` (Policía), `116` (Bomberos) y
  `106` (SAMU), identificador `CUI` con patrón numérico, zona `America/Lima`, idioma `es` y el
  detector de placas vigente de 002.

### Valor del país — `valores_pais` (nueva, generada)

`pais` (FK a `paises`), `clave` (FK a `parametros_defecto`), `valor jsonb`,
`rango_min numeric null` y `rango_max numeric null`, con `unique (pais, clave)`. La RLS es igual
que la de `paises`. El CI valida cada fila con `validarPerfilPais` antes de generar la migración.

### Municipalidad — `municipalidades` (existe; una columna y un disparador nuevos)

- `pais text not null default 'pe' references paises (codigo)`.
- Disparador `municipalidades_demostracion_fija`, `before update of es_demostracion`: lanza
  `42501` siempre que `new.es_demostracion is distinct from old.es_demostracion` (US2-5).
- Sigue `municipalidades_una_demostracion`, el índice único parcial que ya existe (US2-4).
- Las políticas no cambian: `anon` y `authenticated` leen, y el alta la hace `service_role`
  mediante `crear_municipalidad` (D-136).

### Operador de la instalación — `operadores` (nueva)

| Columna | Tipo | Regla |
|---|---|---|
| `id` | `text` PK | 1–128 caracteres; es el `auth.uid()` de la cuenta |
| `correo` | `text` | 3–254 caracteres, `unique` en minúsculas |
| `nombre` | `text` | 1–120 caracteres |
| `estado` | `text` | `invitado`, `activo` o `de_baja` |
| `factor_confirmado_en` | `timestamptz null` | lo pone el servidor tras TOTP y códigos de recuperación; el reinicio lo vuelve a `null` |
| `invitado_por` | `text null` | FK a `operadores (id)`; `null` solo para el operador creado por el comando |
| `creado_en` | `timestamptz` | `now()` |
| `baja_en` | `timestamptz null` | |

Transiciones:

```text
invitado ──(configura factor)──► activo ──(baja, si no es el último activo)──► de_baja
                                   │
                                   └─(reinicio de factor)─► activo con factor_confirmado_en = null
```

- Disparador `operadores_ultimo_activo`: rechaza pasar a `de_baja` al último activo
  (FR-024, SC-008).
- Disparador `operadores_disjuntos`: rechaza un `id` presente en `funcionarios` o en
  `roles_funcionario`. Disparadores simétricos en esas dos tablas rechazan un `id` de
  `operadores` (D-132).
- RLS de `authenticated`: `select` solo `id = (select auth.uid())`; `insert`, `update` y `delete`
  negados. `anon` no tiene nada. Escribe `service_role`.
- Los códigos de recuperación viven solo como hash en la identidad (004), nunca en esta tabla.

### Aviso de alta de operador — `avisos_operador` (nueva)

`id`, `destinatario_id` (FK a `operadores`), `operador_nuevo_id` (FK a `operadores`),
`creado_en` y `visto_en null`.

- `authenticated`:
  - `select` donde `destinatario_id = auth.uid()` y `es_operador()`;
  - `update (visto_en)` sobre las mismas filas, solo de `null` a `now()`.
- Inserta `service_role` al invitar (FR-023).

### Entrada de auditoría de la instalación — `auditoria_instalacion` (nueva)

| Columna | Tipo | Regla |
|---|---|---|
| `id` | `uuid` PK | |
| `operador_id` | `text null` | `null` tras anonimizar o en una acción del comando sin operador |
| `operador_nombre` | `text null` | |
| `accion` | `text` | 1–80 caracteres: `operador.instalado`, `operador.invitado`, `operador.activado`, `operador.baja`, `operador.baja_rechazada`, `operador.factor_reiniciado`, `municipalidad.creada`, `municipalidad.marca_rechazada`, `administradora.invitada`, `administradora.factor_reiniciado`, `configuracion.cambiada`, `configuracion.restablecida`, `configuracion.ajustada`, `acceso.rechazado` |
| `municipalidad_id` | `uuid null` | FK; si la acción toca una municipalidad, también va una entrada a `auditoria` (FR-006) |
| `objetivo_tipo` / `objetivo_id` | `text` | |
| `motivo` | `text null` | 10–280 caracteres, obligatorio en los reinicios de factor |
| `canal_verificacion` | `text null` | `telefono_institucional`, `presencial` u `oficio`; obligatorio en el reinicio de factor de una administradora (FR-004) |
| `detalle` | `jsonb` | por ejemplo `{clave, nivel, anterior, nuevo}` |
| `creada_en` | `timestamptz` | |
| `anonimizar_en` | `timestamptz` | `creada_en` + `auditoria.conservacion_anios` vigente en el nivel instalación |

- Solo se agrega: el disparador `proteger_auditoria_instalacion` es igual a `proteger_auditoria`
  pero sin la excepción de demostración.
- `authenticated`: `select` con `es_operador()`; nada más. Inserta `service_role`.

### Auditoría municipal — `auditoria` (existe; cambios aditivos)

- `elemento_tipo` acepta también `municipalidad`: se quita el `check` y se vuelve a crear más
  amplio.
- Política nueva `auditoria_select_operador`:
  `persona_id = (select auth.uid()) and (select public.es_operador())`. El operador ve solo sus
  propias entradas (FR-006 y la clarificación). Las del operador se escriben con su `id` y
  `persona_nombre`, como las de una funcionaria.

### Lecturas del operador en tablas de 004 (políticas nuevas)

- `roles_funcionario`: `roles_funcionario_select_operador`, `rol = 'administracion' and
  es_operador()`.
- `funcionarios`: `funcionarios_select_operador`, cuando existe un rol `administracion` con ese
  `funcionario_id` y `es_operador()`.
- La vista nueva `v_operacion_administradoras` (`security_invoker`) entrega `id`, `nombre`,
  `correo`, `estado` y `municipalidad_id`. Así la pantalla no recibe ninguna otra columna
  (US3-2).

### Valor configurado — `valores_parametro` (existe desde 005; se amplía)

| Columna | Cambio |
|---|---|
| `nivel` | `check` nuevo: `instalacion`, `municipalidad`, `obra` o `punto` |
| `municipalidad_id` | admite nulos, solo en el nivel instalación |
| `obra_id` / `punto_id` | forma por nivel: la obra lleva `obra_id`; el punto lleva `punto_id` y `obra_id` nulo |
| `clave` | se quita el `check` de 005 y se agrega FK a `parametros_defecto (clave)` |
| `rango_min`, `rango_max` | nuevas, `numeric null`: el rango que ese nivel deja a los de abajo |
| `cambiado_por`, `cambiado_en` | sin cambio; `anon` no tiene permiso sobre ellas |

Unicidad:

- se mantiene `unique (nivel, obra_id, clave)` (005);
- índices únicos parciales para instalación `(clave)`, municipalidad `(municipalidad_id, clave)` y
  punto `(punto_id, clave)`.

Disparador `validar_valor_parametro` (D-140): comprueba el tipo, el rango del catálogo,
`cambia_desde`, `solo_codigo`, el rango que llega de arriba, el sentido de privacidad, la
coherencia del rango propio y, para `obra.puntos_max_activos`, los puntos activos.

RLS:

| Operación | `anon` | `authenticated` |
|---|---|---|
| `select` | todas las filas, solo con las columnas de valor (permiso por columna) | filas de instalación + las de su municipalidad (cualquier rol), o todas si `es_operador()` |
| `insert` / `update` | no | instalación: `es_operador()`; municipalidad, obra y punto: rol `administracion` de esa municipalidad, que se comprueba contra la obra o el punto reales; `cambiado_por = auth.uid()` |
| `delete` (volver al valor heredado) | no | las mismas reglas que `insert` |

### Funciones de configuración

```text
parametro_vigente(clave, municipalidad, obra, punto) → jsonb        -- misma firma; herencia completa con ajuste (D-139)
parametro_resuelto(clave, nivel, municipalidad, obra, punto)
    → (vigente jsonb, origen text, rango_min numeric, rango_max numeric,
       valor_propio jsonb, ajustado boolean)                         -- para la pantalla
parametros_resueltos(nivel, municipalidad, obra, punto) → setof …    -- el catálogo entero de un nivel, en un solo pedido
```

Todas son `stable` y `SECURITY INVOKER`, con `execute` para `anon`, `authenticated` y
`service_role`. Para `punto`, la obra se deduce de `puntos_foto.obra_id`.

### Conservación de fotos

- `obras.terminada_en timestamptz null`, con el disparador `obras_marcar_terminada` (D-143).
  Estados:

  ```text
  activa ──► terminada (terminada_en = now()) ──► activa (terminada_en = null: el plazo se suspende)
  ```

- `borrados_por_plazo`: `id`, `obra_id`, `plazo` (`cuarentena` o `tras_cierre`), `cantidad > 0` y
  `ejecutado_en`.
  - RLS: `anon` y `authenticated` leen las de obras visibles, para el aviso del time-lapse; es un
    conteo sin datos personales.
  - Inserta `service_role`.
- `capturas_vencidas_por_plazo(ahora, limite)`: devuelve `(captura_id, obra_id, plazo, objeto)`.
  Solo la ejecuta `service_role`.
- `v_panel_cola_fotos`: dos columnas nuevas al final, `vence_en timestamptz` y
  `por_vencer boolean`.

### Reinicio de la demostración

`reiniciar_demostracion()` (nueva versión, `service_role`, sin `SECURITY DEFINER`) borra y
vuelve a sembrar los `valores_parametro` de la municipalidad marcada, de sus obras y de sus
puntos. Nunca toca las filas de nivel instalación, `paises` ni `valores_pais`.

## Relación con las reglas del dominio

| Regla | Dominio (`packages/domain/configuracion`) | Base |
|---|---|---|
| Herencia con ajuste | `resolverParametro` | `parametro_vigente` / `parametro_resuelto` (mismos vectores, [contracts/vectores-herencia.json](./contracts/vectores-herencia.json)) |
| Validación de un valor | `validarValor` (ampliada con el rango que llega) | disparador `validar_valor_parametro` |
| Perfil de país | `validarPerfilPais` | migración generada + `--check` en el CI |
| Último operador y última administradora | `operacion.ts` | disparador `operadores_ultimo_activo` y función `contar_administradoras_activas` |
| Vencimiento y "por vencer" | `conservacion.ts` | `capturas_vencidas_por_plazo` y `v_panel_cola_fotos` |
