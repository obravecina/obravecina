/**
 * Genera, desde el catálogo de parámetros (principio XIII; 001/research.md D-17):
 * - la migración que crea `parametros_defecto` y deja la tabla igual al catálogo (la función
 *   `parametro_vigente` ya existe y no se vuelve a crear: una versión nueva pisaría la actual);
 * - la prueba pgTAP que verifica que la base tiene los mismos valores que el catálogo;
 * - desde la 009 (D-141): la migración de `paises` y `valores_pais` desde `config/paises/*.json` y
 *   la prueba pgTAP que verifica que la base coincide con esos archivos, y el registro
 *   `packages/domain/src/datos/paises.json` con esos mismos perfiles (así un país nuevo es un
 *   archivo JSON y no un cambio en el código).
 *
 * Uso: `pnpm parametros:generar` (con `--check` no escribe: sale con error si los archivos del disco
 * difieren de los generados). Una migración aplicada no se edita: cuando el catálogo cambie,
 * se crea una migración nueva (`aws amplifygen3 local migration create`) y se cambia
 * `ARCHIVOS.migracion` por ella; su `insert ... on conflict` deja la tabla igual al catálogo.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Parametro } from '../../packages/domain/src/configuracion/catalogo.js';
import type { PerfilPais } from '../../packages/domain/src/configuracion/perfil-pais.js';

export const ARCHIVOS = {
  migracion: 'migrations/20261219007000_parametros_configuracion.sql',
  prueba: 'tests/db/parametros_defecto.test.sql',
  // 009 D-141: perfiles de país (config/paises/*.json) a las tablas `paises` y `valores_pais`.
  paises: 'migrations/20261219007100_paises.sql',
  pruebaPaises: 'tests/db/paises.test.sql',
  // 009 US6: los mismos perfiles, como un solo JSON que el dominio importa al compilar (SC-006).
  perfiles: 'packages/domain/src/datos/paises.json',
} as const;

const ENCABEZADO =
  '-- Generado por tools/parametros/generar-migracion.ts desde el catálogo de parámetros.\n' +
  '-- No editar a mano (principio XIII; 001/research.md D-17).\n';

function literal(texto: string): string {
  return `'${texto.replaceAll("'", "''")}'`;
}

function valorJson(p: Parametro): string {
  return literal(JSON.stringify(p.defecto));
}

function fila(p: Parametro): string {
  const minimo = p.tipo === 'texto' ? 'null' : String(p.min);
  const maximo = p.tipo === 'texto' ? 'null' : String(p.max);
  const permitidos =
    p.tipo === 'texto' ? `${literal(JSON.stringify(p.permitidos))}::jsonb` : 'null';
  const privacidad = p.privacidad ? literal(p.privacidad) : 'null';
  return (
    `  (${literal(p.clave)}, ${literal(p.tipo)}, ${valorJson(p)}::jsonb, ${minimo}, ${maximo}, ` +
    `${permitidos}, ${literal(p.cambiaDesde)}, ${privacidad})`
  );
}

export function sqlMigracion(catalogo: readonly Parametro[]): string {
  const filas = [...catalogo].sort((a, b) => a.clave.localeCompare(b.clave)).map(fila);
  return `${ENCABEZADO}
-- Valores por defecto del catálogo. Son públicos (no hay datos personales): anon y authenticated
-- los leen; nadie los escribe por la Data API. Los valores por nivel llegan con la 009.
create table if not exists public.parametros_defecto (
  clave        text primary key,
  tipo         text not null check (tipo in ('entero', 'decimal', 'texto')),
  valor        jsonb not null,
  minimo       numeric,
  maximo       numeric,
  permitidos   jsonb,
  cambia_desde text not null
    check (cambia_desde in ('pais', 'instalacion', 'municipalidad', 'obra', 'solo_codigo')),
  privacidad   text check (privacidad in ('solo_bajar', 'solo_subir'))
);

alter table public.parametros_defecto enable row level security;

drop policy if exists "parametros_defecto_select_publico" on public.parametros_defecto;
create policy "parametros_defecto_select_publico" on public.parametros_defecto for select
  to anon, authenticated using (true);

grant select on public.parametros_defecto to anon, authenticated;

insert into public.parametros_defecto
  (clave, tipo, valor, minimo, maximo, permitidos, cambia_desde, privacidad)
values
${filas.join(',\n')}
on conflict (clave) do update set
  tipo = excluded.tipo,
  valor = excluded.valor,
  minimo = excluded.minimo,
  maximo = excluded.maximo,
  permitidos = excluded.permitidos,
  cambia_desde = excluded.cambia_desde,
  privacidad = excluded.privacidad;

-- parametro_vigente no se vuelve a crear aquí: la última versión (20261219002100) también lee
-- valores_parametro y esta migración no debe pisarla.
`;
}

export function sqlPrueba(catalogo: readonly Parametro[]): string {
  const ordenado = [...catalogo].sort((a, b) => a.clave.localeCompare(b.clave));
  const casos = ordenado.map(
    (p) =>
      `select is(public.parametro_vigente(${literal(p.clave)}), ${valorJson(p)}::jsonb, ` +
      `${literal(`${p.clave}: defecto del catálogo`)});`,
  );
  const ejemplo = ordenado[0];
  if (!ejemplo) throw new Error('El catálogo está vacío');
  return `${ENCABEZADO}
begin;
select plan(${casos.length + 5});

select is((select count(*)::int from public.parametros_defecto), ${ordenado.length},
  'parametros_defecto tiene exactamente las claves del catálogo');
select is(public.parametro_vigente('no.existe'), null::jsonb, 'una clave desconocida no tiene valor');

${casos.join('\n')}

set local role anon;
select is(public.parametro_vigente(${literal(ejemplo.clave)}), ${valorJson(ejemplo)}::jsonb,
  'anon lee el valor vigente');
select throws_ok(
  $$insert into public.parametros_defecto (clave, tipo, valor, cambia_desde)
    values ('x.y', 'entero', '1', 'obra')$$,
  '42501', null, 'anon no inserta parámetros');
select throws_ok(
  $$update public.parametros_defecto set valor = '0'$$,
  '42501', null, 'anon no cambia parámetros');
reset role;

select * from finish();
rollback;
`;
}

// ---------------------------------------------------------------------------------------------
// Perfiles de país (009 D-141)

/** Lee `config/paises/*.json` (menos el esquema), ordenados por código. Sin carpeta, no hay perfiles. */
export function leerPerfiles(raiz: URL): PerfilPais[] {
  const carpeta = new URL('config/paises/', raiz);
  if (!existsSync(carpeta)) return [];
  return readdirSync(carpeta)
    .filter((f) => f.endsWith('.json') && f !== 'perfil-pais.schema.json')
    .sort()
    .map((f) => JSON.parse(readFileSync(new URL(f, carpeta), 'utf8')) as PerfilPais);
}

const json = (valor: unknown): string => `${literal(JSON.stringify(valor))}::jsonb`;
const numero = (n: number | undefined): string => (n === undefined ? 'null' : String(n));

function filaPais(p: PerfilPais): string {
  return (
    `  (${literal(p.codigo)}, ${literal(p.leyDatos)}, ${literal(p.politicaUrl)}, ` +
    `${json(p.emergencias)}, ${json(p.identificadorObra)}, ${literal(p.zonaHoraria)}, ` +
    `${literal(p.idioma)}, ${json(p.detectorPlacas)})`
  );
}

function filasValoresPais(perfiles: readonly PerfilPais[]): string[] {
  return perfiles.flatMap((p) =>
    Object.entries(p.parametros)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(
        ([clave, v]) =>
          `  (${literal(p.codigo)}, ${literal(clave)}, ${json(v.valor)}, ` +
          `${numero(v.rangoAbajo?.min)}, ${numero(v.rangoAbajo?.max)})`,
      ),
  );
}

export function sqlPaises(perfiles: readonly PerfilPais[]): string {
  const ordenados = [...perfiles].sort((a, b) => a.codigo.localeCompare(b.codigo));
  const valores = filasValoresPais(ordenados);
  const insertarPaises = ordenados.length
    ? `insert into public.paises
  (codigo, ley_datos, politica_url, emergencias, identificador_obra, zona_horaria, idioma,
   detector_placas)
values
${ordenados.map(filaPais).join(',\n')}
on conflict (codigo) do update set
  ley_datos = excluded.ley_datos,
  politica_url = excluded.politica_url,
  emergencias = excluded.emergencias,
  identificador_obra = excluded.identificador_obra,
  zona_horaria = excluded.zona_horaria,
  idioma = excluded.idioma,
  detector_placas = excluded.detector_placas;
`
    : '';
  const insertarValores = valores.length
    ? `
insert into public.valores_pais (pais, clave, valor, rango_min, rango_max)
values
${valores.join(',\n')}
on conflict (pais, clave) do update set
  valor = excluded.valor,
  rango_min = excluded.rango_min,
  rango_max = excluded.rango_max;
`
    : '';
  return `${ENCABEZADO}
-- 009 D-141: perfiles de país. Los datos son públicos (ley, política, emergencias, detector) y no
-- llevan datos personales: anon y authenticated los leen; nadie los escribe por la Data API,
-- porque las filas llegan con esta migración generada desde config/paises/*.json.
-- Sin SECURITY DEFINER.
create table if not exists public.paises (
  codigo             text primary key check (codigo ~ '^[a-z]{2}$'),
  ley_datos          text not null check (char_length(ley_datos) between 3 and 120),
  politica_url       text not null check (politica_url ~ '^https://'),
  emergencias        jsonb not null
    check (jsonb_typeof(emergencias) = 'array' and jsonb_array_length(emergencias) >= 1),
  identificador_obra jsonb not null
    check (jsonb_typeof(identificador_obra) = 'object'
           and identificador_obra ? 'nombre' and identificador_obra ? 'patron'),
  zona_horaria       text not null check (char_length(zona_horaria) between 3 and 60),
  idioma             text not null check (idioma in ('es', 'en')),
  detector_placas    jsonb not null
    check (jsonb_typeof(detector_placas) = 'object'
           and detector_placas ? 'id' and detector_placas ? 'version' and detector_placas ? 'sha256')
);

-- El valor que el país fija para una clave del catálogo, con el rango que deja a los de abajo.
create table if not exists public.valores_pais (
  pais       text not null references public.paises (codigo),
  clave      text not null references public.parametros_defecto (clave),
  valor      jsonb not null check (jsonb_typeof(valor) in ('number', 'string')),
  rango_min  numeric,
  rango_max  numeric,
  primary key (pais, clave),
  check ((rango_min is null) = (rango_max is null)),
  check (rango_min is null or rango_min <= rango_max)
);

create index if not exists valores_pais_clave_idx on public.valores_pais (clave);

alter table public.paises enable row level security;
alter table public.valores_pais enable row level security;

drop policy if exists "paises_select_anon" on public.paises;
create policy "paises_select_anon" on public.paises for select to anon using (true);
drop policy if exists "paises_select_authenticated" on public.paises;
create policy "paises_select_authenticated" on public.paises for select to authenticated using (true);
drop policy if exists "paises_insert_anon" on public.paises;
create policy "paises_insert_anon" on public.paises for insert
  to anon with check ((select auth.uid()) is not null and false);
drop policy if exists "paises_insert_authenticated" on public.paises;
create policy "paises_insert_authenticated" on public.paises for insert
  to authenticated with check ((select auth.uid()) is not null and false);
drop policy if exists "paises_update_anon" on public.paises;
create policy "paises_update_anon" on public.paises for update
  to anon using ((select auth.uid()) is not null and false)
  with check ((select auth.uid()) is not null and false);
drop policy if exists "paises_update_authenticated" on public.paises;
create policy "paises_update_authenticated" on public.paises for update
  to authenticated using ((select auth.uid()) is not null and false)
  with check ((select auth.uid()) is not null and false);
drop policy if exists "paises_delete_anon" on public.paises;
create policy "paises_delete_anon" on public.paises for delete
  to anon using ((select auth.uid()) is not null and false);
drop policy if exists "paises_delete_authenticated" on public.paises;
create policy "paises_delete_authenticated" on public.paises for delete
  to authenticated using ((select auth.uid()) is not null and false);

drop policy if exists "valores_pais_select_anon" on public.valores_pais;
create policy "valores_pais_select_anon" on public.valores_pais for select to anon using (true);
drop policy if exists "valores_pais_select_authenticated" on public.valores_pais;
create policy "valores_pais_select_authenticated" on public.valores_pais for select
  to authenticated using (true);
drop policy if exists "valores_pais_insert_anon" on public.valores_pais;
create policy "valores_pais_insert_anon" on public.valores_pais for insert
  to anon with check ((select auth.uid()) is not null and false);
drop policy if exists "valores_pais_insert_authenticated" on public.valores_pais;
create policy "valores_pais_insert_authenticated" on public.valores_pais for insert
  to authenticated with check ((select auth.uid()) is not null and false);
drop policy if exists "valores_pais_update_anon" on public.valores_pais;
create policy "valores_pais_update_anon" on public.valores_pais for update
  to anon using ((select auth.uid()) is not null and false)
  with check ((select auth.uid()) is not null and false);
drop policy if exists "valores_pais_update_authenticated" on public.valores_pais;
create policy "valores_pais_update_authenticated" on public.valores_pais for update
  to authenticated using ((select auth.uid()) is not null and false)
  with check ((select auth.uid()) is not null and false);
drop policy if exists "valores_pais_delete_anon" on public.valores_pais;
create policy "valores_pais_delete_anon" on public.valores_pais for delete
  to anon using ((select auth.uid()) is not null and false);
drop policy if exists "valores_pais_delete_authenticated" on public.valores_pais;
create policy "valores_pais_delete_authenticated" on public.valores_pais for delete
  to authenticated using ((select auth.uid()) is not null and false);

revoke all on public.paises, public.valores_pais from public, anon, authenticated;
grant select on public.paises, public.valores_pais to anon, authenticated, service_role;

${insertarPaises}${insertarValores}
-- Las municipalidades que ya existen quedan en Perú (valor por defecto) y el código anterior sigue
-- insertando sin país (D-141).
alter table public.municipalidades
  add column if not exists pais text not null default 'pe' references public.paises (codigo);
create index if not exists municipalidades_pais_idx on public.municipalidades (pais);
`;
}

export function sqlPruebaPaises(perfiles: readonly PerfilPais[]): string {
  const ordenados = [...perfiles].sort((a, b) => a.codigo.localeCompare(b.codigo));
  const valores = filasValoresPais(ordenados);
  const pruebas: string[] = [];
  for (const p of ordenados) {
    const donde = `where codigo = ${literal(p.codigo)}`;
    const campos: [string, string][] = [
      ['ley_datos', literal(p.leyDatos)],
      ['politica_url', literal(p.politicaUrl)],
      ['zona_horaria', literal(p.zonaHoraria)],
      ['idioma', literal(p.idioma)],
    ];
    for (const [columna, valor] of campos) {
      pruebas.push(
        `select is((select ${columna} from public.paises ${donde}), ${valor}, ${literal(`${p.codigo}: ${columna} igual al JSON`)});`,
      );
    }
    const jsons: [string, unknown][] = [
      ['emergencias', p.emergencias],
      ['identificador_obra', p.identificadorObra],
      ['detector_placas', p.detectorPlacas],
    ];
    for (const [columna, valor] of jsons) {
      pruebas.push(
        `select is((select ${columna} from public.paises ${donde}), ${json(valor)}, ${literal(`${p.codigo}: ${columna} igual al JSON`)});`,
      );
    }
    for (const [clave, v] of Object.entries(p.parametros).sort(([a], [b]) => a.localeCompare(b))) {
      pruebas.push(
        `select is((select valor from public.valores_pais where pais = ${literal(p.codigo)} and clave = ${literal(clave)}), ${json(v.valor)}, ${literal(`${p.codigo}: ${clave} igual al JSON`)});`,
      );
    }
  }
  const fijas = 11;
  return `${ENCABEZADO}
begin;
select plan(${pruebas.length + fijas});

select is((select count(*)::int from public.paises), ${ordenados.length},
  'paises tiene exactamente los perfiles de config/paises');
select is((select count(*)::int from public.valores_pais), ${valores.length},
  'valores_pais tiene exactamente los valores de los perfiles');

${pruebas.join('\n')}

-- Las municipalidades que ya existían quedan en Perú (data-model.md municipalidades.pais).
select is((select count(*)::int from public.municipalidades where pais <> 'pe'), 0,
  'las municipalidades de antes quedan con pais = pe');
insert into public.municipalidades (id, nombre)
  values ('00000000-0000-4000-8000-000000009001', 'Municipalidad país por defecto');
select is((select pais from public.municipalidades
            where id = '00000000-0000-4000-8000-000000009001'), 'pe',
  'una municipalidad nueva sin país toma pe');
select throws_ok(
  $$insert into public.municipalidades (nombre, pais) values ('Municipalidad sin país', 'zz')$$,
  '23503', null, 'municipalidades.pais rechaza un país que no existe');

set local role anon;
select is((select count(*)::int from public.paises), ${ordenados.length}, 'anon lee los países');
select throws_ok(
  $$insert into public.paises (codigo, ley_datos, politica_url, emergencias, identificador_obra,
      zona_horaria, idioma, detector_placas)
    values ('zz', 'Ley de prueba', 'https://x.example', '[{"numero":"1"}]', '{"nombre":"A","patron":"x"}',
      'America/Lima', 'es', '{"id":"a","version":"1","sha256":"x"}')$$,
  '42501', null, 'anon no inserta países');
select throws_ok(
  $$update public.paises set ley_datos = 'otra'$$, '42501', null, 'anon no cambia países');
select throws_ok(
  $$insert into public.valores_pais (pais, clave, valor) values ('pe', 'difuminado.umbral_caras', '0.3')$$,
  '42501', null, 'anon no inserta valores de país');
reset role;

set local role authenticated;
select is((select count(*)::int from public.valores_pais), ${valores.length}, 'authenticated lee los valores de país');
select throws_ok(
  $$delete from public.paises$$, '42501', null, 'authenticated no borra países');
reset role;

select * from finish();
rollback;
`;
}

/** El registro de perfiles que importa el dominio: un objeto por código, ordenado. */
export function jsonPerfiles(perfiles: readonly PerfilPais[]): string {
  const ordenados = [...perfiles].sort((a, b) => a.codigo.localeCompare(b.codigo));
  return `${JSON.stringify(Object.fromEntries(ordenados.map((p) => [p.codigo, p])), null, 2)}\n`;
}

/** Archivos del disco que difieren de los generados desde `catalogo` (o que no existen). */
export function archivosDesactualizados(
  catalogo: readonly Parametro[],
  raiz: URL,
  perfiles: readonly PerfilPais[] = leerPerfiles(raiz),
): string[] {
  const esperado: Record<string, string> = {
    [ARCHIVOS.migracion]: sqlMigracion(catalogo),
    [ARCHIVOS.prueba]: sqlPrueba(catalogo),
    [ARCHIVOS.paises]: sqlPaises(perfiles),
    [ARCHIVOS.pruebaPaises]: sqlPruebaPaises(perfiles),
    [ARCHIVOS.perfiles]: jsonPerfiles(perfiles),
  };
  return Object.entries(esperado)
    .filter(([ruta, sql]) => {
      const url = new URL(ruta, raiz);
      return !existsSync(url) || readFileSync(url, 'utf8') !== sql;
    })
    .map(([ruta]) => ruta);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { catalogo } = await import('../../packages/domain/src/configuracion/catalogo.js');
  const raiz = new URL('../../', import.meta.url);
  // Antes de generar, cada perfil pasa por el validador (FR-016): un perfil roto no llega a SQL.
  const { validarDirectorio } = await import('../paises/validar.js');
  const rotos = validarDirectorio();
  if (rotos.length > 0) {
    for (const p of rotos) console.error(`${p.archivo}.json ${p.ruta}: ${p.detalle}`);
    process.exit(1);
  }
  const perfiles = leerPerfiles(raiz);
  if (process.argv.includes('--check')) {
    const distintos = archivosDesactualizados(catalogo, raiz, perfiles);
    if (distintos.length > 0) {
      console.error(`Desactualizados (ejecuta pnpm parametros:generar): ${distintos.join(', ')}`);
      process.exit(1);
    }
    console.log('Migraciones y pruebas al día con el catálogo y los perfiles de país.');
  } else {
    writeFileSync(new URL(ARCHIVOS.migracion, raiz), sqlMigracion(catalogo));
    writeFileSync(new URL(ARCHIVOS.prueba, raiz), sqlPrueba(catalogo));
    writeFileSync(new URL(ARCHIVOS.paises, raiz), sqlPaises(perfiles));
    writeFileSync(new URL(ARCHIVOS.pruebaPaises, raiz), sqlPruebaPaises(perfiles));
    writeFileSync(new URL(ARCHIVOS.perfiles, raiz), jsonPerfiles(perfiles));
    console.log(
      `Generados ${ARCHIVOS.migracion}, ${ARCHIVOS.prueba}, ${ARCHIVOS.paises}, ${ARCHIVOS.pruebaPaises} y ${ARCHIVOS.perfiles}`,
    );
  }
}
