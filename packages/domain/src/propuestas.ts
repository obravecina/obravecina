import {
  dentroDelArea,
  diferenciaAngulo,
  distanciaAlBordeM,
  distanciaM,
  type AreaGeoJson,
  type Coordenada,
} from './geo.js';
import { identificadorRotativo } from './identificador-rotativo.js';
import { finDeRetencionClaveSemana } from './opiniones.js';
import { lunesSemanaLima } from './semana-lima.js';

/**
 * Reglas puras de los puntos propuestos por vecinos (005): lugar, duplicado, semana y cupo,
 * transiciones de estado. Sin nube ni UI. Los números llegan por parámetro; quien llama los lee de
 * `numeroVigente` (principio XIII).
 */

// ---------------------------------------------------------------------------------------------
// Estados (data-model.md `propuestas_punto.estado`)

export type EstadoPropuestaDominio =
  'reservada' | 'en_revision' | 'aprobada' | 'ajustada' | 'fusionada' | 'rechazada' | 'vencida';

const SIGUIENTES: Readonly<Record<EstadoPropuestaDominio, readonly EstadoPropuestaDominio[]>> = {
  reservada: ['en_revision', 'vencida'],
  en_revision: ['aprobada', 'ajustada', 'fusionada', 'rechazada'],
  aprobada: [],
  ajustada: [],
  fusionada: [],
  rechazada: [],
  vencida: [],
};

/** Ningún estado final vuelve atrás. */
export function transicionValida(de: EstadoPropuestaDominio, a: EstadoPropuestaDominio): boolean {
  return SIGUIENTES[de].includes(a);
}

// ---------------------------------------------------------------------------------------------
// Lugar (D-60, FR-003)

export type VeredictoLugar =
  'aceptable' | 'dentro_de_la_obra' | 'demasiado_lejos' | 'ubicacion_imprecisa';

export interface EntradaLugar {
  readonly ubicacion: Coordenada;
  /** Radio de error que informa el GPS, en metros. */
  readonly precisionM: number;
  readonly area: AreaGeoJson;
  /** `propuesta.distancia_max_m`. */
  readonly distanciaMaxM: number;
}

/**
 * Combina geometría y precisión del lado conservador (D-60):
 * - `fuera_seguro`: fuera del área aun restando la precisión;
 * - `cerca_seguro`: borde + precisión ≤ distancia máxima.
 * Aceptable solo con las dos. Si no se puede asegurar ni lo uno ni lo otro, `ubicacion_imprecisa`.
 */
export function evaluarLugar(e: EntradaLugar): VeredictoLugar {
  const borde = distanciaAlBordeM(e.ubicacion, e.area);
  if (!Number.isFinite(borde) || !Number.isFinite(e.precisionM)) return 'ubicacion_imprecisa';
  const precision = Math.max(0, e.precisionM);
  if (dentroDelArea(e.ubicacion, e.area)) {
    return borde > precision ? 'dentro_de_la_obra' : 'ubicacion_imprecisa';
  }
  if (borde <= precision) return 'ubicacion_imprecisa';
  if (borde + precision <= e.distanciaMaxM) return 'aceptable';
  if (borde - precision > e.distanciaMaxM) return 'demasiado_lejos';
  return 'ubicacion_imprecisa';
}

/**
 * La regla de la distancia y el área sin el margen de la GPS, para recalcular una propuesta que
 * ya está en revisión cuando cambió el área de la obra (FR-024, D-68). `dentro` si la ubicación
 * cae en el área o en su borde, `lejos` si quedó a más de `distanciaMaxM`, `null` si cumple.
 */
export function areaNoCumple(
  ubicacion: Coordenada,
  area: AreaGeoJson,
  distanciaMaxM: number,
): 'dentro' | 'lejos' | null {
  const veredicto = evaluarLugar({ ubicacion, precisionM: 0, area, distanciaMaxM });
  if (veredicto === 'aceptable') return null;
  return veredicto === 'demasiado_lejos' ? 'lejos' : 'dentro';
}

// ---------------------------------------------------------------------------------------------
// Posible duplicado (D-63, FR-004, FR-023)

export interface Ubicada {
  readonly lat: number;
  readonly lng: number;
  /** Grados desde el norte, 0 a 359. */
  readonly rumbo: number;
}

export interface MarcaDuplicado {
  readonly tipo: 'punto' | 'propuesta';
  readonly id: string;
}

export interface ParametrosDuplicado {
  /** `propuesta.duplicado_distancia_m`. */
  readonly distanciaM: number;
  /** `propuesta.duplicado_rumbo_grados`. */
  readonly rumboGrados: number;
}

/** Dos distancias a menos de un centímetro cuentan como iguales (ruido de coma flotante). */
const EMPATE_M = 0.01;

type ConId = Ubicada & { readonly id: string };

/**
 * El parecido más cercano de `propuesta` entre los puntos activos y las otras propuestas en
 * revisión. A igual distancia gana el punto sobre la propuesta (D-63).
 */
export function marcaDuplicado(
  propuesta: ConId,
  puntos: readonly ConId[],
  otras: readonly ConId[],
  params: ParametrosDuplicado,
): MarcaDuplicado | undefined {
  let mejor: { marca: MarcaDuplicado; distancia: number } | undefined;
  const considerar = (candidatos: readonly ConId[], tipo: MarcaDuplicado['tipo']) => {
    for (const c of candidatos) {
      if (c.id === propuesta.id) continue;
      const d = distanciaM(propuesta, c);
      if (d > params.distanciaM) continue;
      if (diferenciaAngulo(propuesta.rumbo, c.rumbo) > params.rumboGrados) continue;
      if (
        !mejor ||
        d < mejor.distancia - EMPATE_M ||
        // Empate: el punto gana, y entre iguales el id menor, para ser determinista.
        (Math.abs(d - mejor.distancia) <= EMPATE_M &&
          mejor.marca.tipo === 'propuesta' &&
          tipo === 'punto')
      ) {
        mejor = { marca: { tipo, id: c.id }, distancia: d };
      }
    }
  };
  considerar(puntos, 'punto');
  considerar(otras, 'propuesta');
  return mejor?.marca;
}

/**
 * Las marcas de todas las propuestas pendientes contra los puntos activos y entre ellas, en las
 * dos direcciones. Al aprobar una, se vuelve a llamar con el punto nuevo y sin la aprobada: la
 * marca de la otra pasa al punto. Al rechazar, se vuelve a llamar sin la rechazada.
 */
export function calcularMarcas(
  pendientes: readonly ConId[],
  puntos: readonly ConId[],
  params: ParametrosDuplicado,
): ReadonlyMap<string, MarcaDuplicado | undefined> {
  return new Map(pendientes.map((p) => [p.id, marcaDuplicado(p, puntos, pendientes, params)]));
}

// ---------------------------------------------------------------------------------------------
// Semana y cupo (D-61, FR-011, FR-019)

/** La semana la fija la hora de captura, no la del envío (FR-021). */
export function semanaDeCupo(capturadaEn: Date): string {
  return lunesSemanaLima(capturadaEn);
}

/**
 * `HMAC(clave propuesta_semana, token ‖ obra ‖ semana)` (D-07, D-61). Nunca contiene el token ni
 * la obra.
 */
export function idAnonimoCupo(
  claveSemana: Uint8Array,
  tokenDispositivo: string,
  obraId: string,
  semana: string,
): Promise<string> {
  return identificadorRotativo(
    claveSemana,
    tokenDispositivo,
    'propuesta_semana',
    `${obraId}:${semana}`,
  );
}

/** Hasta cuándo se guarda la clave semanal: lo mismo que la de la opinión (D-41). */
export function finDeRetencionClaveCupo(semana: string): Date {
  return finDeRetencionClaveSemana(semana);
}

/**
 * Los cupos con `semana` anterior a esta fecha (`AAAA-MM-DD`) se borran: el lunes actual menos las
 * semanas de `propuesta.cupo_retencion_semanas`.
 */
export function semanaLimiteCupos(ahora: Date, retencionSemanas: number): string {
  const lunes = new Date(`${lunesSemanaLima(ahora)}T00:00:00.000Z`);
  lunes.setUTCDate(lunes.getUTCDate() - 7 * retencionSemanas);
  return lunes.toISOString().slice(0, 10);
}
