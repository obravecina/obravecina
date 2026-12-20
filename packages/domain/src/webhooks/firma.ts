/**
 * Firma HMAC-SHA256 de los envíos de webhook (D-116, FR-010, FR-015, FR-020, SC-003).
 *
 * `ObraVecina-Firma: t=<segundos unix>,v1=<hex>[,v1=<hex con el secreto anterior>]`, con
 * `v1 = hex(HMAC-SHA256(secreto, "<t>.<cuerpo en bytes>"))`. La clave HMAC son los bytes UTF-8 del
 * secreto completo (`whsec_…`), tal como lo recibió el integrador.
 */
import { aBytes, hmacSha256Hex, igualesEnTiempoConstante } from '../cripto-web.js';

function mensaje(t: number, cuerpo: string | Uint8Array): Uint8Array {
  const cabeza = aBytes(`${t}.`);
  const datos = typeof cuerpo === 'string' ? aBytes(cuerpo) : cuerpo;
  const todo = new Uint8Array(cabeza.length + datos.length);
  todo.set(cabeza, 0);
  todo.set(datos, cabeza.length);
  return todo;
}

/** El valor de `ObraVecina-Firma`. `secretos`: el nuevo primero y, en rotación, el anterior. */
export async function firmar(
  secretos: readonly string[],
  t: number,
  cuerpo: string | Uint8Array,
): Promise<string> {
  if (secretos.length === 0) throw new Error('Se necesita al menos un secreto para firmar');
  const datos = mensaje(t, cuerpo);
  const v1 = await Promise.all(secretos.map((s) => hmacSha256Hex(aBytes(s), datos)));
  return `t=${t},${v1.map((h) => `v1=${h}`).join(',')}`;
}

export type ResultadoFirma =
  | { readonly ok: true }
  | { readonly ok: false; readonly motivo: 'formato' | 'fuera_de_tolerancia' | 'no_coincide' };

export interface EntradaVerificacion {
  readonly encabezado: string;
  readonly secretos: readonly string[];
  readonly cuerpo: string | Uint8Array;
  /** Hora actual, en segundos unix. */
  readonly ahoraSeg: number;
  /** `webhook.tolerancia_marca_tiempo_min`. */
  readonly toleranciaMin: number;
}

/** Lo que hace el receptor (los pasos de `contracts/eventos.md`); lo usan las pruebas y el simulador. */
export async function verificarFirma(e: EntradaVerificacion): Promise<ResultadoFirma> {
  let t: number | null = null;
  const v1: string[] = [];
  for (const parte of e.encabezado.split(',')) {
    const i = parte.indexOf('=');
    const clave = i < 0 ? '' : parte.slice(0, i);
    const valor = i < 0 ? '' : parte.slice(i + 1);
    if (clave === 't') {
      if (t !== null || !/^[0-9]{1,15}$/.test(valor)) return { ok: false, motivo: 'formato' };
      t = Number(valor);
    } else if (clave === 'v1') {
      if (valor === '') return { ok: false, motivo: 'formato' };
      v1.push(valor);
    } else return { ok: false, motivo: 'formato' };
  }
  if (t === null || v1.length === 0) return { ok: false, motivo: 'formato' };
  if (Math.abs(e.ahoraSeg - t) > e.toleranciaMin * 60)
    return { ok: false, motivo: 'fuera_de_tolerancia' };

  const datos = mensaje(t, e.cuerpo);
  let coincide = false;
  for (const secreto of e.secretos) {
    const esperada = await hmacSha256Hex(aBytes(secreto), datos);
    // Se comparan todas, sin cortar al primer acierto.
    for (const recibida of v1) coincide = igualesEnTiempoConstante(esperada, recibida) || coincide;
  }
  return coincide ? { ok: true } : { ok: false, motivo: 'no_coincide' };
}
