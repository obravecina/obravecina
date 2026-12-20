import { emergenciasDe } from '@obravecina/domain/paises';
import { en } from '../i18n/en.js';
import { es } from '../i18n/es.js';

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

/** El texto de una clave `a.b.c` de un catálogo de mensajes, o la propia clave si no existe. */
function textoDe(catalogo: object, clave: string): string {
  const valor = clave
    .split('.')
    .reduce<unknown>(
      (nodo, parte) => (nodo as Record<string, unknown> | undefined)?.[parte],
      catalogo,
    );
  return typeof valor === 'string' ? valor : clave;
}

/**
 * Los teléfonos de emergencia del perfil del país (`config/paises/<país>.json`), ya en memoria: la
 * pantalla de Emergencia los usa sin red. El nombre de cada servicio sale de `paises.<país>.emergencias`.
 */
export const TELEFONOS_EMERGENCIA: readonly CanalVecino[] = emergenciasDe().map((e) => ({
  tipo: 'emergencia',
  nombreEs: textoDe(es, e.servicio),
  nombreEn: textoDe(en, e.servicio),
  telefono: e.numero,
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
