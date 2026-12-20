/**
 * Validación de la obra que llega por la API o el CSV (008, D-122, FR-002, FR-003), forma canónica
 * y hash para la idempotencia, y mapeo a columnas. Puro: sin red, disco ni entorno.
 */
import { validarAreaGeoJson, type LimitesArea, type PoligonoGeoJson } from './geo.js';
import { aHex, sha256 } from './cripto-web.js';
import { punteroJson, type ErrorCampo } from './problema.js';

export const ESTADOS_OBRA = ['activa', 'terminada', 'inactiva'] as const;
export type EstadoObra = (typeof ESTADOS_OBRA)[number];

/** `ObraEntrada` ya validada y normalizada (valores por defecto aplicados, textos recortados). */
export interface ObraEntrada {
  readonly nombre: string;
  readonly descripcion: string;
  readonly ejecutor: string;
  readonly monto: { readonly valor: number; readonly moneda: string };
  readonly plazo: { readonly inicio: string; readonly fin: string };
  readonly avance_pct: number;
  readonly area: PoligonoGeoJson;
  readonly estado: EstadoObra;
}

export interface OpcionesObra {
  /** Patrón del CUI del perfil de país (`CUI_PATRON_PE` o `CUI_PATRON_DEMO`). */
  readonly cuiPatron: string;
  /** `obra.area_max_vertices` y `obra.area_max_km2`, del catálogo. */
  readonly limitesArea: LimitesArea;
}

export type ResultadoObra =
  | { readonly ok: true; readonly obra: ObraEntrada }
  | { readonly ok: false; readonly errores: readonly ErrorCampo[] };

const CAMPOS = [
  'nombre',
  'descripcion',
  'ejecutor',
  'monto',
  'plazo',
  'avance_pct',
  'area',
  'estado',
];
const MONTO_MAX = 999_999_999_999.99;

const esObjeto = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

function fechaReal(texto: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(texto);
  if (!m) return false;
  const [anio, mes, dia] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const f = new Date(Date.UTC(anio, mes - 1, dia));
  return f.getUTCFullYear() === anio && f.getUTCMonth() === mes - 1 && f.getUTCDate() === dia;
}

export function validarObraEntrada(
  cui: unknown,
  entrada: unknown,
  opciones: OpcionesObra,
): ResultadoObra {
  const errores: ErrorCampo[] = [];
  const err = (puntero: string, codigo: string, detalle: string) =>
    errores.push({ puntero, codigo, detalle });

  if (typeof cui !== 'string' || !new RegExp(opciones.cuiPatron).test(cui))
    err('/cui', 'cui_invalido', 'El CUI no tiene la forma que exige el país.');

  if (!esObjeto(entrada)) {
    err(punteroJson(), 'formato', 'El cuerpo debe ser un objeto JSON.');
    return { ok: false, errores };
  }
  for (const k of Object.keys(entrada))
    if (!CAMPOS.includes(k)) err(punteroJson(k), 'propiedad_desconocida', 'Propiedad no admitida.');

  const texto = (campo: string, max: number): string => {
    const v = entrada[campo];
    if (v === undefined) {
      err(punteroJson(campo), 'requerido', 'Falta este campo.');
      return '';
    }
    if (typeof v !== 'string') {
      err(punteroJson(campo), 'formato', 'Debe ser un texto.');
      return '';
    }
    const t = v.trim();
    if (t.length < 1 || t.length > max)
      err(punteroJson(campo), 'fuera_de_rango', `Debe tener entre 1 y ${max} caracteres.`);
    return t;
  };
  const nombre = texto('nombre', 200);
  const descripcion = texto('descripcion', 2000);
  const ejecutor = texto('ejecutor', 200);

  // monto
  let valor = 0;
  let moneda = 'PEN';
  const m = entrada.monto;
  if (m === undefined) err('/monto', 'requerido', 'Falta este campo.');
  else if (!esObjeto(m)) err('/monto', 'formato', 'Debe ser un objeto.');
  else {
    for (const k of Object.keys(m))
      if (k !== 'valor' && k !== 'moneda')
        err(punteroJson('monto', k), 'propiedad_desconocida', 'Propiedad no admitida.');
    if (m.valor === undefined) err('/monto/valor', 'requerido', 'Falta este campo.');
    else if (typeof m.valor !== 'number' || !Number.isFinite(m.valor))
      err('/monto/valor', 'formato', 'Debe ser un número.');
    else if (m.valor < 0 || m.valor > MONTO_MAX)
      err('/monto/valor', 'fuera_de_rango', `Debe estar entre 0 y ${MONTO_MAX}.`);
    else valor = m.valor;
    if (m.moneda !== undefined) {
      if (typeof m.moneda !== 'string' || !/^[A-Z]{3}$/.test(m.moneda))
        err(
          '/monto/moneda',
          'moneda_invalida',
          'Debe ser un código ISO 4217 de tres letras mayúsculas.',
        );
      else moneda = m.moneda;
    }
  }

  // plazo
  let inicio = '';
  let fin = '';
  const p = entrada.plazo;
  if (p === undefined) err('/plazo', 'requerido', 'Falta este campo.');
  else if (!esObjeto(p)) err('/plazo', 'formato', 'Debe ser un objeto.');
  else {
    for (const k of Object.keys(p))
      if (k !== 'inicio' && k !== 'fin')
        err(punteroJson('plazo', k), 'propiedad_desconocida', 'Propiedad no admitida.');
    const fecha = (k: 'inicio' | 'fin'): string => {
      const v = p[k];
      if (v === undefined) {
        err(punteroJson('plazo', k), 'requerido', 'Falta este campo.');
        return '';
      }
      if (typeof v !== 'string' || !fechaReal(v)) {
        err(punteroJson('plazo', k), 'formato', 'Debe ser una fecha AAAA-MM-DD.');
        return '';
      }
      return v;
    };
    inicio = fecha('inicio');
    fin = fecha('fin');
    if (inicio && fin && fin < inicio)
      err('/plazo/fin', 'plazo_incoherente', 'El fin del plazo no puede ser anterior al inicio.');
  }

  // avance
  let avance = 0;
  if (entrada.avance_pct === undefined) err('/avance_pct', 'requerido', 'Falta este campo.');
  else if (typeof entrada.avance_pct !== 'number' || !Number.isFinite(entrada.avance_pct))
    err('/avance_pct', 'formato', 'Debe ser un número.');
  else if (entrada.avance_pct < 0 || entrada.avance_pct > 100)
    err('/avance_pct', 'fuera_de_rango', 'Debe estar entre 0 y 100.');
  else avance = entrada.avance_pct;

  // estado
  let estado: EstadoObra = 'activa';
  if (entrada.estado !== undefined) {
    if (
      typeof entrada.estado !== 'string' ||
      !(ESTADOS_OBRA as readonly string[]).includes(entrada.estado)
    )
      err('/estado', 'valor_no_permitido', `Debe ser ${ESTADOS_OBRA.join(', ')}.`);
    else estado = entrada.estado as EstadoObra;
  }

  // área
  const a =
    entrada.area === undefined ? undefined : validarAreaGeoJson(entrada.area, opciones.limitesArea);
  if (a === undefined) err('/area', 'requerido', 'Falta este campo.');
  else if (!a.ok) errores.push(...a.errores);

  if (errores.length > 0 || !a?.ok) return { ok: false, errores };
  return {
    ok: true,
    obra: {
      nombre,
      descripcion,
      ejecutor,
      monto: { valor, moneda },
      plazo: { inicio, fin },
      avance_pct: avance,
      area: a.area,
      estado,
    },
  };
}

function ordenar(valor: unknown): unknown {
  if (Array.isArray(valor)) return valor.map(ordenar);
  if (esObjeto(valor))
    return Object.fromEntries(
      Object.keys(valor)
        .sort()
        .map((k) => [k, ordenar(valor[k])]),
    );
  return valor;
}

/** JSON con claves ordenadas y sin espacios: la misma obra da siempre el mismo texto. */
export function formaCanonica(obra: ObraEntrada): string {
  return JSON.stringify(ordenar(obra));
}

/** `sha256` hex de la forma canónica (`fichas_obra.hash_contenido`, idempotencia de `guardar_obra`). */
export async function hashContenido(obra: ObraEntrada): Promise<string> {
  return aHex(await sha256(formaCanonica(obra)));
}

/** Versión de un `If-Match` de ETag fuerte (`"3"` → 3); `null` si el formato no es válido. */
export function interpretarIfMatch(encabezado: string): number | null {
  const m = /^"([1-9][0-9]{0,14})"$/.exec(encabezado.trim());
  return m?.[1] ? Number(m[1]) : null;
}

export interface ColumnasObra {
  readonly obras: {
    readonly nombre: string;
    readonly estado: EstadoObra;
    readonly area: PoligonoGeoJson;
  };
  readonly fichas_obra: {
    readonly que_se_construye: string;
    readonly ejecutor: string;
    readonly monto: number;
    readonly moneda: string;
    readonly plazo_inicio: string;
    readonly plazo_fin: string;
    readonly avance_pct: number;
  };
}

/** Mapeo de la entrada de la API a columnas (data-model.md «Mapeo de la entrada de la API»). */
export function columnasObra(obra: ObraEntrada): ColumnasObra {
  return {
    obras: { nombre: obra.nombre, estado: obra.estado, area: obra.area },
    fichas_obra: {
      que_se_construye: obra.descripcion,
      ejecutor: obra.ejecutor,
      monto: obra.monto.valor,
      moneda: obra.monto.moneda,
      plazo_inicio: obra.plazo.inicio,
      plazo_fin: obra.plazo.fin,
      avance_pct: obra.avance_pct,
    },
  };
}
