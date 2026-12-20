/**
 * Busca números de comportamiento sin su clave en las especificaciones 001 a 008 (009 FR-018,
 * SC-001; research.md D-142). Un número de comportamiento es el valor por defecto de un parámetro
 * del catálogo con su unidad («24 horas», «25 m», «280 caracteres»). Debe aparecer junto a la
 * clave del catálogo (entre comillas invertidas, en el mismo párrafo o viñeta).
 *
 * Los números sueltos («3», «10») no se buscan: sin unidad no se distinguen de un conteo.
 * Las ocurrencias que no son el parámetro (otra cosa con el mismo número y unidad) van en
 * `PERMITIDAS`, cada una con su motivo.
 *
 * Uso: `pnpm parametros:buscar-numeros` (sale con código 1 si hay números sin clave).
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { catalogo, type Parametro } from '../../packages/domain/src/configuracion/catalogo.js';

export interface Permitida {
  /** Carpeta de la especificación, por ejemplo `001-captura-guiada`. */
  readonly spec: string;
  /** Texto exacto que se encontró, por ejemplo `24 horas`. */
  readonly texto: string;
  /** Fragmento de la línea donde está, para no permitir las demás apariciones. */
  readonly linea: string;
  readonly motivo: string;
}

/** Ocurrencias que son otra cosa que el parámetro. Cada una lleva su motivo. */
export const PERMITIDAS: readonly Permitida[] = [
  {
    spec: '003-opinion-rapida',
    texto: '10 segundos',
    linea: '',
    motivo: 'Meta de experiencia («opinar en 10 segundos»): se mide, no se configura.',
  },
  {
    spec: '003-opinion-rapida',
    texto: '7 días',
    linea: 'correo de adopción',
    motivo: 'Plazo del correo de adopción del piloto; no es `propuesta.atrasada_dias`.',
  },
  {
    spec: '003-opinion-rapida',
    texto: '14 días',
    linea: 'recordatorio',
    motivo: 'Recordatorio de un punto adoptado, fuera del MVP; no es un parámetro del inventario.',
  },
  {
    spec: '004-panel-municipal',
    texto: '7 días',
    linea: 'sesión',
    motivo: 'Duración antigua de la sesión (la 004 la reemplaza por `panel.sesion_max_horas`).',
  },
  {
    spec: '004-panel-municipal',
    texto: '20 segundos',
    linea: 'modera una foto',
    motivo: 'Meta de SC-004 (tiempo de moderar una foto): se mide, no se configura.',
  },
  {
    spec: '008-api-webhooks',
    texto: '30 minutos',
    linea: 'primer evento',
    motivo: 'Meta de SC-005 (tiempo de un integrador nuevo): se mide, no se configura.',
  },
];

export interface Hallazgo {
  readonly spec: string;
  readonly numeroLinea: number;
  readonly texto: string;
  readonly claves: readonly string[];
  readonly linea: string;
}

/** Cómo se escribe cada unidad en prosa. Las que faltan («cantidad», «fraccion») no se buscan. */
const UNIDADES: Readonly<Record<string, string>> = {
  metros: 'm|metros',
  segundos: 's|seg|segundos',
  grados: '°|grados',
  horas: 'h|horas|hora',
  minutos: 'min|minutos',
  dias: 'días|día|dias|dia',
  semanas: 'semanas|semana',
  anios: 'años|año|anios',
  porcentaje: '%',
  pixeles: 'px',
  kilobytes: 'KB',
  caracteres: 'caracteres',
  usd: 'USD',
  km2: 'km²',
};

function formatos(valor: number): string[] {
  const texto = String(valor);
  return texto.includes('.') ? [texto, texto.replace('.', ',')] : [texto];
}

function escapar(texto: string): string {
  return texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function patron(p: Parametro): RegExp | undefined {
  if (p.tipo === 'texto') return undefined;
  const unidades = UNIDADES[p.unidad];
  if (!unidades) return undefined;
  const numeros = formatos(p.defecto).map(escapar).join('|');
  // El número no puede ser parte de otro (`125 m`, `2,5 m`) ni de un rango (`20–30 m`).
  return new RegExp(`(?<![\\d.,–-])(?:${numeros})\\s?(?:${unidades})(?![\\p{L}\\d])`, 'gu');
}

/** Partes de un documento: cada viñeta y cada párrafo, con su primera línea. */
function bloques(lineas: readonly string[]): { texto: string; desde: number }[] {
  const salida: { texto: string; desde: number }[] = [];
  let actual: string[] = [];
  let desde = 0;
  const cerrar = (): void => {
    if (actual.length > 0) salida.push({ texto: actual.join('\n'), desde });
    actual = [];
  };
  lineas.forEach((linea, i) => {
    if (linea.trim() === '' || /^\s*(?:[-*]|\d+\.)\s/.test(linea) || linea.startsWith('|')) {
      cerrar();
      if (linea.trim() === '') return;
    }
    if (actual.length === 0) desde = i;
    actual.push(linea);
  });
  cerrar();
  return salida;
}

export function buscar(
  spec: string,
  contenido: string,
  parametros: readonly Parametro[] = catalogo,
  permitidas: readonly Permitida[] = PERMITIDAS,
): Hallazgo[] {
  const patrones = parametros.flatMap((p) => {
    const re = patron(p);
    return re ? [{ clave: p.clave, re }] : [];
  });
  const lineas = contenido.split('\n');
  const hallazgos: Hallazgo[] = [];
  let enCodigo = false;
  const fuera = new Set<number>();
  lineas.forEach((linea, i) => {
    if (linea.trimStart().startsWith('```')) {
      enCodigo = !enCodigo;
      fuera.add(i);
    } else if (enCodigo) fuera.add(i);
  });
  for (const bloque of bloques(lineas)) {
    const claves = new Set(
      [...bloque.texto.matchAll(/`([a-z_]+\.[a-z_0-9]+)`/g)].map((m) => m[1] ?? ''),
    );
    const lineasBloque = bloque.texto.split('\n');
    lineasBloque.forEach((linea, j) => {
      const numeroLinea = bloque.desde + j;
      if (fuera.has(numeroLinea)) return;
      // Las claves y el código no cuentan: `captura.radio_validacion_m` no es «25 m».
      const prosa = linea.replace(/`[^`]*`/g, ' ');
      const vistos = new Set<string>();
      for (const { clave, re } of patrones) {
        re.lastIndex = 0;
        for (const m of prosa.matchAll(re)) {
          const texto = m[0];
          const candidatas = patrones
            .filter((q) => {
              q.re.lastIndex = 0;
              return q.re.test(texto);
            })
            .map((q) => q.clave);
          if (candidatas.some((c) => claves.has(c))) continue;
          if (
            permitidas.some((a) => a.spec === spec && a.texto === texto && linea.includes(a.linea))
          )
            continue;
          const id = `${numeroLinea}:${texto}`;
          if (vistos.has(id)) continue;
          vistos.add(id);
          hallazgos.push({
            spec,
            numeroLinea: numeroLinea + 1,
            texto,
            claves: candidatas.length > 0 ? candidatas : [clave],
            linea: linea.trim(),
          });
        }
      }
    });
  }
  return hallazgos;
}

export const DIRECTORIO_SPECS = fileURLToPath(new URL('../../specs/', import.meta.url));

export function buscarEnRepositorio(directorio: string = DIRECTORIO_SPECS): Hallazgo[] {
  const specs = readdirSync(directorio)
    .filter((nombre) => /^00[1-8]/.test(nombre))
    .sort();
  return specs.flatMap((spec) =>
    buscar(spec, readFileSync(join(directorio, spec, 'spec.md'), 'utf8')),
  );
}

function principal(): void {
  const hallazgos = buscarEnRepositorio();
  if (hallazgos.length === 0) {
    console.log('Cada número de comportamiento del inventario cita su clave del catálogo.');
    return;
  }
  for (const h of hallazgos) {
    console.error(
      `${h.spec}/spec.md:${h.numeroLinea}: «${h.texto}» sin su clave (${h.claves.join(', ')})\n  ${h.linea}`,
    );
  }
  console.error(`\n${hallazgos.length} número(s) sin clave (FR-018).`);
  process.exitCode = 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) principal();
