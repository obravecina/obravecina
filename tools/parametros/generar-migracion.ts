/**
 * Genera, desde el catálogo de parámetros (principio XIII; 001/research.md D-17):
 * - la migración que crea `parametros_defecto` y deja la tabla igual al catálogo (la función
 *   `parametro_vigente` ya existe y no se vuelve a crear: una versión nueva pisaría la actual);
 * - la prueba pgTAP que verifica que la base tiene los mismos valores que el catálogo.
 *
 * Uso: `pnpm parametros:generar` (con `--check` no escribe: sale con error si los archivos del disco
 * difieren de los generados). Una migración aplicada no se edita: cuando el catálogo cambie,
 * se crea una migración nueva (`aws amplifygen3 local migration create`) y se cambia
 * `ARCHIVOS.migracion` por ella; su `insert ... on conflict` deja la tabla igual al catálogo.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Parametro } from '../../packages/domain/src/configuracion/catalogo.js';

export const ARCHIVOS = {
  migracion: 'migrations/20261219006000_parametros_api_webhooks.sql',
  prueba: 'tests/db/parametros_defecto.test.sql',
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

/** Archivos del disco que difieren de los generados desde `catalogo` (o que no existen). */
export function archivosDesactualizados(catalogo: readonly Parametro[], raiz: URL): string[] {
  const esperado: Record<string, string> = {
    [ARCHIVOS.migracion]: sqlMigracion(catalogo),
    [ARCHIVOS.prueba]: sqlPrueba(catalogo),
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
  if (process.argv.includes('--check')) {
    const distintos = archivosDesactualizados(catalogo, raiz);
    if (distintos.length > 0) {
      console.error(`Desactualizados (ejecuta pnpm parametros:generar): ${distintos.join(', ')}`);
      process.exit(1);
    }
    console.log('Migración y prueba al día con el catálogo.');
  } else {
    writeFileSync(new URL(ARCHIVOS.migracion, raiz), sqlMigracion(catalogo));
    writeFileSync(new URL(ARCHIVOS.prueba, raiz), sqlPrueba(catalogo));
    console.log(`Generados ${ARCHIVOS.migracion} y ${ARCHIVOS.prueba}`);
  }
}
