import {
  dentroDelArea,
  diferenciaAngulo,
  distanciaAlBordeM,
  distanciaM,
  type AreaGeoJson,
  type Coordenada,
} from './geo.js';
import { validarValor } from './configuracion/catalogo.js';
import { generarCodigoPropuesta } from './codigo-propuesta.js';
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

// ---------------------------------------------------------------------------------------------
// Decisión de la municipalidad (005 US3; D-59, D-64, D-68, D-70)

/** Largo máximo del nombre público de un punto: el `CHECK` de `puntos_foto.nombre_publico`. */
export const NOMBRE_PUNTO_MAX_CARACTERES = 60;

export type MotivoAreaNoCumple = 'lugar_no_seguro' | 'no_muestra_la_obra';

/** Motivo de rechazo que sugiere la regla del área nueva (FR-024). Solo sugiere; decide una persona. */
export function motivoSugeridoPorArea(
  marca: 'dentro' | 'lejos' | null,
): MotivoAreaNoCumple | undefined {
  if (marca === 'dentro') return 'lugar_no_seguro';
  if (marca === 'lejos') return 'no_muestra_la_obra';
  return undefined;
}

export interface AjusteSolicitado {
  readonly lat?: number;
  readonly lng?: number;
  readonly rumbo?: number;
}

export type ResultadoAjuste =
  | { readonly ok: true; readonly lat: number; readonly lng: number; readonly rumbo: number }
  | { readonly ok: false; readonly codigo: 'dentro_de_la_obra' | 'demasiado_lejos' };

/**
 * Aplica el ajuste de la municipalidad sobre la ubicación de la propuesta y lo somete a las mismas
 * reglas de área y distancia que la propuesta (D-60, D-64): no puede quedar dentro de la obra ni
 * más lejos de `distanciaMaxM`. Sin margen de GPS: la municipalidad escoge el punto exacto.
 */
export function aplicarAjuste(
  actual: Ubicada,
  ajuste: AjusteSolicitado,
  area: AreaGeoJson,
  distanciaMaxM: number,
): ResultadoAjuste {
  const lat = ajuste.lat ?? actual.lat;
  const lng = ajuste.lng ?? actual.lng;
  const rumboFinal = ajuste.rumbo ?? actual.rumbo;
  const marca = areaNoCumple({ lat, lng }, area, distanciaMaxM);
  if (marca === 'dentro') return { ok: false, codigo: 'dentro_de_la_obra' };
  if (marca === 'lejos') return { ok: false, codigo: 'demasiado_lejos' };
  return { ok: true, lat, lng, rumbo: rumboFinal };
}

/**
 * Nombre público ya filtrado (D-42) o `null` si no sirve: vacío, o más largo que
 * `NOMBRE_PUNTO_MAX_CARACTERES`. El filtro lo inyecta quien llama para no acoplar este módulo.
 */
export function nombrePublicoValido(
  texto: string,
  filtrar: (texto: string) => string | null,
): string | null {
  const filtrado = filtrar(texto.trim());
  if (filtrado === null) return null;
  const limpio = filtrado.trim();
  if (limpio.length === 0 || limpio.length > NOMBRE_PUNTO_MAX_CARACTERES) return null;
  return limpio;
}

/** Código de QR de un punto nuevo: 8 caracteres del alfabeto de D-25. */
export function generarCodigoPunto(): string {
  return generarCodigoPropuesta().slice(0, 8);
}

const DIA_MS_PROPUESTA = 86_400_000;

export interface PlazoFoto {
  /** Cuándo se borra la foto si sigue sin decidirse. */
  readonly borrarEn: Date;
  /** La foto está a `avisoDias` días o menos de borrarse. */
  readonly porVencer: boolean;
}

/** Plazo de la foto pendiente (D-70): cuenta desde la hora de captura de la propuesta. */
export function plazoFoto(
  capturadaEn: Date,
  cuarentenaDias: number,
  avisoDias: number,
  ahora: Date,
): PlazoFoto {
  const borrarEn = new Date(capturadaEn.getTime() + cuarentenaDias * DIA_MS_PROPUESTA);
  return {
    borrarEn,
    porVencer: borrarEn.getTime() - ahora.getTime() <= avisoDias * DIA_MS_PROPUESTA,
  };
}

/** Sin decisión desde hace `atrasadaDias` días o más. */
export function propuestaAtrasada(creadaEn: Date, atrasadaDias: number, ahora: Date): boolean {
  return ahora.getTime() - creadaEn.getTime() >= atrasadaDias * DIA_MS_PROPUESTA;
}

export interface ElementoDeCola {
  readonly id: string;
  readonly porVencer: boolean;
  readonly atrasada: boolean;
  readonly creadaEn: Date;
}

/** Por vencer primero, luego atrasadas, luego por antigüedad (contracts/pantallas.md). */
export function compararCola(a: ElementoDeCola, b: ElementoDeCola): number {
  if (a.porVencer !== b.porVencer) return a.porVencer ? -1 : 1;
  if (a.atrasada !== b.atrasada) return a.atrasada ? -1 : 1;
  const dt = a.creadaEn.getTime() - b.creadaEn.getTime();
  return dt !== 0 ? dt : a.id.localeCompare(b.id);
}

/** Lo que el servidor devuelve de una propuesta por su código (FR-010, FR-025). */
export type EstadoPublicoPropuesta =
  'en_revision' | 'aprobada' | 'ajustada' | 'fusionada' | 'rechazada' | 'archivada';

/**
 * Estado público de una fila: una propuesta archivada, sin confirmar o vencida se ve igual que un
 * código desconocido (`archivada`), así que nadie distingue "no existe" de "ya cerró".
 */
export function estadoPublico(
  estado: EstadoPropuestaDominio,
  archivada: boolean,
): EstadoPublicoPropuesta {
  if (archivada || estado === 'reservada' || estado === 'vencida') return 'archivada';
  return estado;
}

// ---------------------------------------------------------------------------------------------
// Máximo de puntos activos (005 US5; FR-012, FR-026, SC-006; data-model.md `valores_parametro.valor`)

export type ResultadoMaximo = 'ok' | 'fuera_de_rango' | 'maximo_bajo_activos';

/** Un punto más solo cabe si los activos no alcanzan el máximo. */
export function hayCupoDePuntos(activos: number, maximo: number): boolean {
  return activos + 1 <= maximo;
}

/**
 * Valida el nuevo `obra.puntos_max_activos`: entero dentro del rango del catálogo y nunca menor
 * que los puntos activos de la obra. La base lo vuelve a hacer cumplir con un disparador.
 */
export function validarMaximoPuntos(valor: unknown, activos: number): ResultadoMaximo {
  if (typeof valor !== 'number') return 'fuera_de_rango';
  if (!validarValor('obra.puntos_max_activos', valor, 'obra').ok) return 'fuera_de_rango';
  return valor < activos ? 'maximo_bajo_activos' : 'ok';
}
