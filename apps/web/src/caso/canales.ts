import { PERFIL_PAIS_PE } from '@obravecina/domain';

/**
 * Canales oficiales que ve el vecino (006 FR-009, FR-019, D-81). Los teléfonos nacionales de
 * emergencia van empaquetados en la app (no necesitan red); los de la municipalidad llegan de
 * `GET /v1/obras/{cui}/canales`, que el service worker guarda en caché.
 */

export interface CanalVecino {
  readonly tipo: 'emergencia' | 'denuncia' | 'tema_sensible' | 'general';
  readonly nombreEs: string;
  readonly nombreEn: string;
  readonly telefono?: string;
  readonly enlace?: string;
}

/** Los teléfonos de emergencia del país, ya en memoria: la pantalla de Emergencia los usa sin red. */
export const TELEFONOS_EMERGENCIA: readonly CanalVecino[] = PERFIL_PAIS_PE.canales.map((c) => ({
  tipo: 'emergencia',
  nombreEs: c.nombre_es,
  nombreEn: c.nombre_en,
  telefono: c.telefono,
}));

/**
 * Los canales de la municipalidad (sin repetir los del país). Si no hay red ni caché, una lista
 * vacía: la pantalla sigue mostrando los teléfonos empaquetados.
 */
export async function leerCanalesMunicipalidad(
  cui: string,
  ejecutar: typeof fetch = fetch,
): Promise<readonly CanalVecino[]> {
  try {
    const r = await ejecutar(`/api/v1/obras/${encodeURIComponent(cui)}/canales`);
    if (!r.ok) return [];
    const todos = (await r.json()) as CanalVecino[];
    const delPais = new Set(TELEFONOS_EMERGENCIA.map((c) => c.telefono));
    return todos.filter((c) => !(c.tipo === 'emergencia' && c.telefono && delPais.has(c.telefono)));
  } catch {
    return [];
  }
}
