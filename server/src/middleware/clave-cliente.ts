import { createMiddleware } from 'hono/factory';
import type { Context } from 'hono';
import { claveEnUrl, hashClave, leerBearer, tieneAlcance, type Alcance } from '@obravecina/domain';
import type { AlcanceClaveApi, Reloj, RepositorioClavesApi } from '@obravecina/ports';
import { problemaApi } from '../problema.js';

/**
 * Autenticación por clave de cliente de la API (008 FR-023, FR-024, FR-025, SC-008; D-113). La
 * clave viaja solo en `Authorization: Bearer`. Aquí se calcula `sha256(clave)` y se busca por
 * hash; la clave no se guarda en ningún registro ni en ninguna respuesta de error.
 */

export interface ContextoClave {
  readonly claveId: string;
  /** `sha256(clave)` en hexadecimal. */
  readonly claveHash: string;
  /** La clave en claro, solo para que el adaptador llame a `guardar_obra_api` (D-113). */
  readonly clave: string;
  readonly municipalidadId: string;
  readonly alcances: readonly AlcanceClaveApi[];
}

export interface VariablesClave {
  claveApi?: ContextoClave;
}

export interface DependenciasClave {
  readonly claves: RepositorioClavesApi;
  readonly reloj: Reloj;
}

const HORA_MS = 3_600_000;
const DESAFIO = { 'WWW-Authenticate': 'Bearer' } as const;

const aHex = (bytes: Uint8Array): string => Buffer.from(bytes).toString('hex');

type Resultado =
  | { readonly ok: true; readonly contexto: ContextoClave }
  | { readonly ok: false; readonly respuesta: Response };

/** Valida la clave del pedido. `null` si no trae `Authorization` y no hay nada que validar. */
async function autenticar(c: Context, d: DependenciasClave): Promise<Resultado | null> {
  if (claveEnUrl(c.req.url)) return { ok: false, respuesta: problemaApi(c, 400, 'clave_en_url') };

  const encabezado = c.req.header('Authorization');
  if (encabezado === undefined) return null;
  const clave = leerBearer(encabezado);
  if (clave === null) {
    return { ok: false, respuesta: problemaApi(c, 401, 'clave_invalida', DESAFIO) };
  }

  const claveHash = aHex(await hashClave(clave));
  const datos = await d.claves.buscarPorHash(claveHash);
  // Inexistente y revocada responden igual: no se confirma qué claves existieron.
  if (!datos || datos.estado !== 'activa') {
    return { ok: false, respuesta: problemaApi(c, 401, 'clave_revocada', DESAFIO) };
  }

  const ahora = d.reloj.ahora();
  if (datos.ultimoUsoEn === null || ahora.getTime() - datos.ultimoUsoEn.getTime() >= HORA_MS) {
    // Anotar el uso es secundario: un fallo no tumba el pedido.
    await d.claves.marcarUso(datos.id, ahora).catch(() => undefined);
  }
  return {
    ok: true,
    contexto: {
      claveId: datos.id,
      claveHash,
      clave,
      municipalidadId: datos.municipalidadId,
      alcances: datos.alcances,
    },
  };
}

/** Exige una clave activa con el alcance pedido. */
export function exigirClave(d: DependenciasClave, alcance: Alcance) {
  return createMiddleware<{ Variables: VariablesClave }>(async (c, siguiente) => {
    const r = await autenticar(c, d);
    if (r === null) return problemaApi(c, 401, 'sin_credencial', DESAFIO);
    if (!r.ok) return r.respuesta;
    if (!tieneAlcance(r.contexto.alcances, alcance)) return problemaApi(c, 403, 'sin_alcance');
    c.set('claveApi', r.contexto);
    await siguiente();
  });
}

/** Para lecturas: sin `Authorization` sigue sin contexto; con una clave, la valida igual. */
export function claveOpcional(d: DependenciasClave) {
  return createMiddleware<{ Variables: VariablesClave }>(async (c, siguiente) => {
    const r = await autenticar(c, d);
    if (r !== null) {
      if (!r.ok) return r.respuesta;
      c.set('claveApi', r.contexto);
    }
    await siguiente();
  });
}
