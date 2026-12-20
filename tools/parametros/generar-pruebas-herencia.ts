/**
 * Genera `tests/db/parametros_herencia.test.sql` desde `contracts/vectores-herencia.json`
 * (009 research.md D-139; FR-008 a FR-010, FR-022, SC-002). Por cada vector, siembra los niveles
 * en `valores_pais` y `valores_parametro` y comprueba `parametro_vigente` y `parametro_resuelto`
 * (vigente, origen y ajustado). Vitest lee el mismo archivo: si el dominio y la base difieren, el
 * CI falla.
 *
 * Uso: `pnpm parametros:herencia` (con `--check` no escribe: sale con error si el archivo difiere).
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const ARCHIVO_VECTORES =
  'specs/009-configuracion-instalacion/contracts/vectores-herencia.json';
export const ARCHIVO_PRUEBA = 'tests/db/parametros_herencia.test.sql';

type Valor = number | string;
interface NivelVector {
  readonly valor: Valor;
  readonly rangoAbajo?: { readonly min: number; readonly max: number };
}
export interface Vector {
  readonly id: string;
  readonly clave: string;
  readonly niveles: Partial<
    Record<'pais' | 'instalacion' | 'municipalidad' | 'obra' | 'punto', NivelVector>
  >;
  readonly esperado: {
    readonly vigente: Valor;
    readonly origen: string;
    readonly ajustado: boolean;
  };
}

const ENCABEZADO =
  '-- Generado por tools/parametros/generar-pruebas-herencia.ts desde\n' +
  '-- specs/009-configuracion-instalacion/contracts/vectores-herencia.json.\n' +
  '-- No editar a mano (research.md D-139).\n';

const MUNI = "'00000000-0000-4000-8000-000000009101'";
const OBRA = "'00000000-0000-4000-8000-000000009111'";
const PUNTO = "'00000000-0000-4000-8000-000000009121'";

const lit = (t: string): string => `'${t.replaceAll("'", "''")}'`;
const jsonb = (v: Valor): string => `${lit(JSON.stringify(v))}::jsonb`;
const num = (n: number | undefined): string => (n === undefined ? 'null' : String(n));

export function leerVectores(raiz: URL): Vector[] {
  const doc = JSON.parse(readFileSync(new URL(ARCHIVO_VECTORES, raiz), 'utf8')) as {
    vectores: Vector[];
  };
  return doc.vectores;
}

function siembra(v: Vector): string[] {
  const filas: string[] = [];
  const { pais, instalacion, municipalidad, obra, punto } = v.niveles;
  const c = lit(v.clave);
  if (pais) {
    filas.push(
      `insert into public.valores_pais (pais, clave, valor, rango_min, rango_max) values ('pe', ${c}, ${jsonb(pais.valor)}, ${num(pais.rangoAbajo?.min)}, ${num(pais.rangoAbajo?.max)});`,
    );
  }
  const base =
    'insert into public.valores_parametro (nivel, municipalidad_id, obra_id, punto_id, clave, valor, rango_min, rango_max, cambiado_por) values';
  if (instalacion) {
    filas.push(
      `${base} ('instalacion', null, null, null, ${c}, ${jsonb(instalacion.valor)}, ${num(instalacion.rangoAbajo?.min)}, ${num(instalacion.rangoAbajo?.max)}, 'herencia');`,
    );
  }
  if (municipalidad) {
    filas.push(
      `${base} ('municipalidad', ${MUNI}, null, null, ${c}, ${jsonb(municipalidad.valor)}, ${num(municipalidad.rangoAbajo?.min)}, ${num(municipalidad.rangoAbajo?.max)}, 'herencia');`,
    );
  }
  if (obra) {
    filas.push(
      `${base} ('obra', ${MUNI}, ${OBRA}, null, ${c}, ${jsonb(obra.valor)}, ${num(obra.rangoAbajo?.min)}, ${num(obra.rangoAbajo?.max)}, 'herencia');`,
    );
  }
  if (punto) {
    filas.push(
      `${base} ('punto', ${MUNI}, null, ${PUNTO}, ${c}, ${jsonb(punto.valor)}, ${num(punto.rangoAbajo?.min)}, ${num(punto.rangoAbajo?.max)}, 'herencia');`,
    );
  }
  return filas;
}

export function sqlHerencia(vectores: readonly Vector[]): string {
  const bloques = vectores.map((v) => {
    const resuelto = `public.parametro_resuelto(${lit(v.clave)}, 'punto', ${MUNI}, ${OBRA}, ${PUNTO})`;
    return `-- ${v.id}
delete from public.valores_parametro where clave = ${lit(v.clave)};
delete from public.valores_pais where clave = ${lit(v.clave)};
${siembra(v).join('\n')}
select is(public.parametro_vigente(${lit(v.clave)}, ${MUNI}, ${OBRA}, ${PUNTO}), ${jsonb(v.esperado.vigente)}, ${lit(`${v.id}: parametro_vigente`)});
select is((select vigente from ${resuelto}), ${jsonb(v.esperado.vigente)}, ${lit(`${v.id}: vigente`)});
select is((select origen from ${resuelto}), ${lit(v.esperado.origen)}, ${lit(`${v.id}: origen`)});
select is((select ajustado from ${resuelto}), ${v.esperado.ajustado}, ${lit(`${v.id}: ajustado`)});
`;
  });
  return `${ENCABEZADO}
begin;
select plan(${vectores.length * 4});

-- Los niveles se siembran con las comprobaciones de la tabla apagadas (réplica): el vector debe
-- poder guardar también lo que el disparador rechazaría (un valor fuera de rango, un nivel no
-- autorizado), porque la resolución lo ajusta o lo ignora.
insert into public.municipalidades (id, nombre) values (${MUNI}, 'Municipalidad de herencia');
insert into public.obras (id, municipalidad_id, cui, nombre, estado)
  values (${OBRA}, ${MUNI}, 'HER-0001', 'Obra de herencia', 'activa');
insert into public.puntos_foto
  (id, obra_id, codigo, nombre_publico, lat, lng, radio_m, rumbo_ref, inclinacion_ref, estado)
  values (${PUNTO}, ${OBRA}, 'HER2345A', 'Punto de herencia', -12.05, -77.04, 25, 90, 0, 'activo');
set local session_replication_role = replica;

${bloques.join('\n')}
set local session_replication_role = origin;

select * from finish();
rollback;
`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const raiz = new URL('../../', import.meta.url);
  const sql = sqlHerencia(leerVectores(raiz));
  if (process.argv.includes('--check')) {
    if (
      !existsSync(new URL(ARCHIVO_PRUEBA, raiz)) ||
      readFileSync(new URL(ARCHIVO_PRUEBA, raiz), 'utf8') !== sql
    ) {
      console.error(`Desactualizado (ejecuta pnpm parametros:herencia): ${ARCHIVO_PRUEBA}`);
      process.exit(1);
    }
    console.log('Pruebas de herencia al día con los vectores.');
  } else {
    writeFileSync(new URL(ARCHIVO_PRUEBA, raiz), sql);
    console.log(`Generado ${ARCHIVO_PRUEBA}`);
  }
}
