/**
 * CSV de obras (008, D-125, FR-016, `contracts/csv-obras.md`): lector RFC 4180, validación de la
 * cabecera y paso de cada fila a la misma `ObraEntrada` que recibe la API. Puro: sin red ni disco.
 */
import { validarObraEntrada, type ObraEntrada, type OpcionesObra } from './obras-api.js';
import {
  problemaValidacion,
  type ErrorCampo,
  type IdiomaProblema,
  type ProblemaValidacion,
} from './problema.js';

/** Las columnas, en este orden exacto (`contracts/csv-obras.md`). */
export const COLUMNAS_CSV = [
  'cui',
  'nombre',
  'descripcion',
  'ejecutor',
  'monto',
  'moneda',
  'plazo_inicio',
  'plazo_fin',
  'avance_pct',
  'estado',
  'area_geojson',
] as const;
export type ColumnaCsv = (typeof COLUMNAS_CSV)[number];

/**
 * Filas que procesa cada tramo. Constante de protocolo entre el panel y el servidor, aprobada en
 * D-125: no es un parámetro del catálogo de configuración.
 */
export const TAMANO_TRAMO_CSV = 100;

/** RFC 4180: `,` separa, `"` encierra, `""` es una comilla; LF o CRLF terminan la fila. */
export function parsearCsv(texto: string): string[][] {
  const t = texto.startsWith('﻿') ? texto.slice(1) : texto;
  const filas: string[][] = [];
  let fila: string[] = [];
  let campo = '';
  let entreComillas = false;
  // Hay algo en la fila actual (aunque sea un campo vacío entre comillas o una coma).
  let abierta = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i] as string;
    if (entreComillas) {
      if (c === '"') {
        if (t[i + 1] === '"') {
          campo += '"';
          i++;
        } else entreComillas = false;
      } else campo += c;
      continue;
    }
    if (c === '"' && campo === '') {
      entreComillas = true;
      abierta = true;
    } else if (c === ',') {
      fila.push(campo);
      campo = '';
      abierta = true;
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && t[i + 1] === '\n') i++;
      fila.push(campo);
      filas.push(fila);
      fila = [];
      campo = '';
      abierta = false;
    } else {
      campo += c;
      abierta = true;
    }
  }
  if (entreComillas) throw new Error('csv_comillas_sin_cerrar');
  if (abierta) {
    fila.push(campo);
    filas.push(fila);
  }
  return filas;
}

export interface FilaCsv {
  /** Posición entre las filas de datos desde 1 (la cabecera es la 0); las vacías también cuentan. */
  readonly fila: number;
  readonly valores: Readonly<Record<ColumnaCsv, string>>;
  /** El CUI ya salió antes en el archivo: se aplica la primera y esta se rechaza. */
  readonly repetida: boolean;
  /** La fila no tiene tantas columnas como la cabecera. */
  readonly columnasDistintas: boolean;
}

export type LecturaCsv =
  | { readonly ok: true; readonly filas: readonly FilaCsv[] }
  | { readonly ok: false; readonly codigo: 'cabecera_invalida' };

/** Valida la cabecera y devuelve las filas con datos (las vacías se ignoran). */
export function leerCsvObras(texto: string): LecturaCsv {
  let crudas: string[][];
  try {
    crudas = parsearCsv(texto);
  } catch {
    return { ok: false, codigo: 'cabecera_invalida' };
  }
  const cabecera = crudas[0];
  if (
    !cabecera ||
    cabecera.length !== COLUMNAS_CSV.length ||
    !COLUMNAS_CSV.every((c, i) => cabecera[i]?.trim() === c)
  )
    return { ok: false, codigo: 'cabecera_invalida' };

  const vistos = new Set<string>();
  const filas: FilaCsv[] = [];
  crudas.slice(1).forEach((celdas, i) => {
    if (celdas.every((c) => c.trim() === '')) return;
    const valores = Object.fromEntries(
      COLUMNAS_CSV.map((c, j) => [c, (celdas[j] ?? '').trim()]),
    ) as Record<ColumnaCsv, string>;
    const repetida = vistos.has(valores.cui);
    vistos.add(valores.cui);
    filas.push({
      fila: i + 1,
      valores,
      repetida,
      columnasDistintas: celdas.length !== COLUMNAS_CSV.length,
    });
  });
  return { ok: true, filas };
}

export type ResultadoFilaCsv =
  | { readonly ok: true; readonly cui: string; readonly obra: ObraEntrada }
  | { readonly ok: false; readonly errores: readonly ErrorCampo[] };

const NUMERO = /^-?\d+(\.\d+)?$/;

/** Pasa la fila a `ObraEntrada` y la valida con las mismas reglas que `PUT /v1/obras/{cui}`. */
export function filaAObra(fila: FilaCsv, opciones: OpcionesObra): ResultadoFilaCsv {
  const v = fila.valores;
  const errores: ErrorCampo[] = [];
  if (fila.columnasDistintas)
    errores.push({
      puntero: '',
      codigo: 'formato',
      detalle: 'La fila no tiene el número de columnas de la cabecera.',
    });
  if (fila.repetida)
    errores.push({
      puntero: '/cui',
      codigo: 'cui_repetido_en_archivo',
      detalle: 'El CUI ya aparece antes en el archivo; solo se aplica la primera fila.',
    });
  if (errores.length > 0) return { ok: false, errores };

  const numero = (texto: string, puntero: string): number | undefined => {
    if (texto === '') return undefined;
    if (!NUMERO.test(texto)) {
      errores.push({
        puntero,
        codigo: 'formato',
        detalle: 'Debe ser un número con punto decimal y sin separador de miles.',
      });
      return undefined;
    }
    return Number(texto);
  };

  const monto = numero(v.monto, '/monto/valor');
  const avance = numero(v.avance_pct, '/avance_pct');
  let area: unknown;
  if (v.area_geojson !== '') {
    try {
      area = JSON.parse(v.area_geojson);
    } catch {
      errores.push({ puntero: '/area', codigo: 'formato', detalle: 'Debe ser un GeoJSON válido.' });
    }
  }

  const entrada = {
    nombre: v.nombre,
    descripcion: v.descripcion,
    ejecutor: v.ejecutor,
    monto: {
      ...(monto !== undefined && { valor: monto }),
      ...(v.moneda !== '' && { moneda: v.moneda }),
    },
    plazo: {
      ...(v.plazo_inicio !== '' && { inicio: v.plazo_inicio }),
      ...(v.plazo_fin !== '' && { fin: v.plazo_fin }),
    },
    ...(avance !== undefined && { avance_pct: avance }),
    ...(v.estado !== '' && { estado: v.estado }),
    ...(area !== undefined && { area }),
  };
  const r = validarObraEntrada(v.cui, entrada, opciones);
  // Un número o un área con formato malo ya tiene su error; no repetirlo con «requerido».
  const propios = new Set(errores.map((e) => e.puntero));
  const todos = [...errores, ...(r.ok ? [] : r.errores.filter((e) => !propios.has(e.puntero)))];
  if (todos.length > 0 || !r.ok) return { ok: false, errores: todos };
  return { ok: true, cui: v.cui, obra: r.obra };
}

/** El problema RFC 9457 de una fila rechazada, con su `fila` desde 1 (D-124). */
export function rechazoDeFila(
  fila: number,
  errores: readonly ErrorCampo[],
  idioma: IdiomaProblema = 'es',
): ProblemaValidacion {
  return problemaValidacion(errores, idioma, fila);
}

/** El tramo `n` (desde 0) de `TAMANO_TRAMO_CSV` elementos. */
export function tramo<T>(filas: readonly T[], n: number): readonly T[] {
  return filas.slice(n * TAMANO_TRAMO_CSV, (n + 1) * TAMANO_TRAMO_CSV);
}
