/**
 * Catálogo de parámetros (principio XIII; 001/research.md D-17; inventario de la especificación
 * 009). Ningún número de comportamiento queda fijo fuera de aquí. Sin dependencias de nube.
 *
 * Por ahora tiene las claves de 001 a 003, las de IA y las del cron. Las demás entran con su especificación.
 * Los textos que explican cada parámetro viven en el catálogo de mensajes es/en de la web, bajo
 * `parametros.<clave>` (principio IX).
 */
import { resolverParametro } from './resolver.js';

/** Niveles de herencia, de arriba abajo: código → país → instalación → municipalidad → obra → punto. */
export const NIVELES = ['codigo', 'pais', 'instalacion', 'municipalidad', 'obra', 'punto'] as const;
export type Nivel = (typeof NIVELES)[number];
/** Niveles que pueden fijar un valor (todos menos el código). */
export type NivelConfigurable = Exclude<Nivel, 'codigo'>;

/**
 * Nivel más bajo que puede cambiar el parámetro, o "solo código" (se cambia por pull request).
 * `obra` admite también el punto, que hereda de la obra (D-139).
 */
export type CambiaDesde = Exclude<NivelConfigurable, 'punto'> | 'solo_codigo';

/** Único sentido permitido para los parámetros que protegen los principios I a V. */
export type SentidoPrivacidad = 'solo_bajar' | 'solo_subir';

export type Unidad =
  | 'metros'
  | 'segundos'
  | 'grados'
  | 'minutos'
  | 'anios'
  | 'horas'
  | 'dias'
  | 'semanas'
  | 'porcentaje'
  | 'pixeles'
  | 'kilobytes'
  | 'fraccion'
  | 'cantidad'
  | 'caracteres'
  | 'modelo'
  | 'usd'
  | 'km2';

interface Base {
  readonly clave: string;
  readonly unidad: Unidad;
  readonly cambiaDesde: CambiaDesde;
  readonly privacidad?: SentidoPrivacidad;
}

export interface ParametroNumerico extends Base {
  readonly tipo: 'entero' | 'decimal';
  readonly defecto: number;
  readonly min: number;
  readonly max: number;
}

export interface ParametroTexto extends Base {
  readonly tipo: 'texto';
  readonly defecto: string;
  /** Valores permitidos. Para los modelos de IA: los que tienen precio en el núcleo (D-10). */
  readonly permitidos: readonly string[];
}

export type Parametro = ParametroNumerico | ParametroTexto;
export type ValorParametro = number | string;

function entero(
  clave: string,
  unidad: Unidad,
  defecto: number,
  min: number,
  max: number,
  cambiaDesde: CambiaDesde,
  privacidad?: SentidoPrivacidad,
): ParametroNumerico {
  return {
    clave,
    tipo: 'entero',
    unidad,
    defecto,
    min,
    max,
    cambiaDesde,
    ...(privacidad && { privacidad }),
  };
}

function decimal(
  clave: string,
  unidad: Unidad,
  defecto: number,
  min: number,
  max: number,
  cambiaDesde: CambiaDesde,
  privacidad?: SentidoPrivacidad,
): ParametroNumerico {
  return {
    clave,
    tipo: 'decimal',
    unidad,
    defecto,
    min,
    max,
    cambiaDesde,
    ...(privacidad && { privacidad }),
  };
}

export const catalogo: readonly Parametro[] = [
  // 001, captura guiada
  entero('captura.radio_validacion_m', 'metros', 25, 20, 30, 'obra'),
  entero('captura.espera_gps_s', 'segundos', 30, 10, 60, 'municipalidad'),
  entero('captura.disparo_manual_tras_s', 'segundos', 20, 10, 60, 'municipalidad'),
  entero('captura.tolerancia_rumbo_grados', 'grados', 10, 5, 20, 'obra'),
  entero('captura.tolerancia_inclinacion_grados', 'grados', 5, 2, 10, 'obra'),
  // Solo código: la unicidad de `capturas` (punto, id anónimo y día) depende de este 1 (FR-017).
  entero('captura.fotos_por_telefono_punto_dia', 'cantidad', 1, 1, 1, 'solo_codigo'),
  entero('captura.envio_pendiente_max_horas', 'horas', 24, 1, 24, 'instalacion', 'solo_bajar'),
  // 002, difuminado en el teléfono
  entero('difuminado.pendiente_max_horas', 'horas', 24, 1, 24, 'instalacion', 'solo_bajar'),
  entero('difuminado.margen_pct', 'porcentaje', 25, 25, 50, 'instalacion', 'solo_subir'),
  entero('difuminado.lado_max_px', 'pixeles', 2048, 1024, 2048, 'instalacion', 'solo_bajar'),
  entero('difuminado.peso_objetivo_kb', 'kilobytes', 500, 200, 700, 'instalacion'),
  decimal('difuminado.umbral_caras', 'fraccion', 0.35, 0.2, 0.5, 'pais', 'solo_bajar'),
  decimal('difuminado.umbral_placas', 'fraccion', 0.3, 0.2, 0.5, 'pais', 'solo_bajar'),
  // 003, opinión rápida
  entero('opinion.por_telefono_punto_semana', 'cantidad', 1, 1, 1, 'solo_codigo'),
  entero('opinion.minimo_publicar', 'cantidad', 10, 10, 50, 'municipalidad', 'solo_subir'),
  entero('opinion.ventana_semanas', 'semanas', 4, 2, 12, 'municipalidad'),
  entero('opinion.temas_max_activos', 'cantidad', 8, 3, 12, 'municipalidad'),
  entero('opinion.temas_max_por_opinion', 'cantidad', 3, 1, 5, 'municipalidad'),
  entero(
    'opinion.comentario_max_caracteres',
    'caracteres',
    280,
    140,
    500,
    'municipalidad',
    'solo_bajar',
  ),
  entero('opinion.huella_red_horas', 'horas', 48, 24, 48, 'instalacion', 'solo_bajar'),
  entero('opinion.coordinadas_min_iguales', 'cantidad', 20, 10, 100, 'municipalidad'),
  entero('opinion.coordinadas_max_redes', 'cantidad', 3, 1, 10, 'municipalidad'),
  entero('opinion.coordinadas_max_telefonos', 'cantidad', 5, 1, 20, 'municipalidad'),
  entero('panel.sesion_inactividad_min', 'minutos', 30, 5, 30, 'municipalidad', 'solo_bajar'),
  entero('panel.sesion_max_horas', 'horas', 12, 1, 12, 'municipalidad', 'solo_bajar'),
  entero('auditoria.conservacion_anios', 'anios', 5, 2, 10, 'municipalidad'),
  // 004, panel municipal (research.md D-58). Solo hacia abajo: un texto más corto no debilita I a V.
  entero(
    'panel.nota_rechazo_max_caracteres',
    'caracteres',
    280,
    0,
    500,
    'municipalidad',
    'solo_bajar',
  ),
  entero(
    'panel.respuesta_max_caracteres',
    'caracteres',
    1000,
    280,
    2000,
    'municipalidad',
    'solo_bajar',
  ),
  entero('panel.punto_sin_fotos_dias', 'dias', 14, 7, 60, 'municipalidad'),
  // Plazos de cola de moderación de fotos (009 FR-019; 004 FR-007).
  entero('fotos.cuarentena_max_dias', 'dias', 14, 7, 14, 'municipalidad', 'solo_bajar'),
  entero('fotos.aviso_por_vencer_dias', 'dias', 3, 1, 7, 'municipalidad'),
  // 009 D-142, D-143: plazo de las fotos aprobadas de una obra terminada (5 años, solo hacia abajo).
  entero(
    'fotos.aprobadas_tras_cierre_dias',
    'dias',
    1825,
    365,
    1825,
    'municipalidad',
    'solo_bajar',
  ),
  // 005, puntos propuestos por vecinos (research.md D-66, D-70, D-71; inventario de la 009).
  entero('propuesta.distancia_max_m', 'metros', 300, 100, 1000, 'obra'),
  entero('propuesta.duplicado_distancia_m', 'metros', 15, 5, 50, 'municipalidad'),
  entero('propuesta.duplicado_rumbo_grados', 'grados', 30, 10, 90, 'municipalidad'),
  entero('propuesta.por_telefono_obra_semana', 'cantidad', 1, 1, 3, 'municipalidad'),
  entero(
    'propuesta.motivo_max_caracteres',
    'caracteres',
    200,
    100,
    500,
    'municipalidad',
    'solo_bajar',
  ),
  entero('propuesta.atrasada_dias', 'dias', 7, 3, 14, 'municipalidad'),
  entero('obra.puntos_max_activos', 'cantidad', 12, 3, 30, 'obra'),
  // Solo código: el `check` de `puntos_foto.nombre_publico` sigue en 60 (009 D-142).
  entero('punto.nombre_max_caracteres', 'caracteres', 60, 30, 80, 'solo_codigo'),
  entero('propuesta.cupo_retencion_semanas', 'semanas', 2, 1, 2, 'instalacion', 'solo_bajar'),
  entero('propuesta.codigo_consulta_dias', 'dias', 90, 30, 180, 'municipalidad', 'solo_bajar'),
  // 006, preguntas con código de caso (research.md D-92, D-79; inventario de la 009).
  entero(
    'caso.pregunta_max_caracteres',
    'caracteres',
    500,
    200,
    1000,
    'municipalidad',
    'solo_bajar',
  ),
  entero('caso.preguntas_por_telefono_dia', 'cantidad', 3, 1, 10, 'municipalidad'),
  entero('caso.cierre_sin_reaccion_dias', 'dias', 14, 7, 30, 'municipalidad'),
  entero('caso.retencion_dias', 'dias', 90, 30, 180, 'municipalidad', 'solo_bajar'),
  entero('caso.respuesta_objetivo_dias', 'dias', 3, 1, 10, 'municipalidad'),
  entero('ia.tope_mensual_usd', 'usd', 10, 0, 100, 'municipalidad'),
  // 007, página pública y time-lapse (research.md D-96, D-98, D-108). Las de "solo código" fijan
  // el tamaño de las versiones livianas de las fotos; ninguna lleva sentido de privacidad.
  entero('publica.actualizacion_max_min', 'minutos', 5, 1, 15, 'instalacion'),
  entero('publica.racha_min_semanas', 'semanas', 2, 2, 12, 'municipalidad'),
  entero('publica.reducida_ancho_px', 'pixeles', 480, 480, 480, 'solo_codigo'),
  entero('publica.ampliada_ancho_px', 'pixeles', 1280, 1280, 1280, 'solo_codigo'),
  entero('publica.webp_calidad', 'cantidad', 70, 70, 70, 'solo_codigo'),
  entero('publica.reducidas_por_corrida', 'cantidad', 200, 50, 500, 'instalacion'),
  // 008, API de obras y webhooks (research.md D-127). Las tres primeras son nuevas; las cinco
  // últimas ya estaban en el inventario de la 009.
  entero('webhook.timeout_envio_seg', 'segundos', 10, 2, 10, 'instalacion'),
  entero('obra.area_max_vertices', 'cantidad', 500, 4, 2000, 'instalacion'),
  decimal('obra.area_max_km2', 'km2', 25, 0.01, 500, 'instalacion'),
  entero('webhook.reintentos_max_horas', 'horas', 24, 1, 72, 'municipalidad'),
  entero('webhook.rotacion_secreto_horas', 'horas', 24, 1, 72, 'municipalidad'),
  entero('webhook.tolerancia_marca_tiempo_min', 'minutos', 5, 1, 10, 'instalacion', 'solo_bajar'),
  entero('api.limite_sin_clave_por_min', 'cantidad', 60, 10, 300, 'instalacion'),
  entero('api.limite_con_clave_por_min', 'cantidad', 600, 60, 3000, 'municipalidad'),
  // Municipalidad de demostración (principio II; 004 FR-026). Solo código: sigue el cron de 6 h.
  entero('demo.reinicio_horas', 'horas', 6, 6, 6, 'solo_codigo'),
  // Tareas programadas (ADR 0009). Solo código: el horario del workflow sigue al intervalo, y el
  // límite de llamadas por ventana acota lo que puede hacer quien obtenga CRON_SECRET.
  entero('cron.intervalo_horas', 'horas', 6, 6, 6, 'solo_codigo'),
  entero('cron.llamadas_max_ventana', 'cantidad', 3, 3, 3, 'solo_codigo'),
  // IA (D-10). Los modelos permitidos crecen con la tabla de precios del núcleo.
  entero('ia.tiempo_max_s', 'segundos', 30, 10, 50, 'instalacion'),
  {
    clave: 'ia.modelo_bedrock',
    tipo: 'texto',
    unidad: 'modelo',
    defecto: 'us.amazon.nova-2-lite-v1:0',
    permitidos: ['us.amazon.nova-2-lite-v1:0'],
    cambiaDesde: 'instalacion',
  },
  {
    clave: 'ia.modelo_vertex',
    tipo: 'texto',
    unidad: 'modelo',
    defecto: 'gemini-3.1-flash-lite',
    permitidos: ['gemini-3.1-flash-lite'],
    cambiaDesde: 'instalacion',
  },
];

const porClave = new Map(catalogo.map((p) => [p.clave, p]));

/** Devuelve el parámetro de una clave; falla si la clave no está en el catálogo. */
export function parametro(clave: string): Parametro {
  const p = porClave.get(clave);
  if (!p) throw new Error(`Parámetro desconocido: ${clave}`);
  return p;
}

export type Validacion = { readonly ok: true } | { readonly ok: false; readonly motivo: string };

/** Rango que un nivel de arriba deja a los de abajo (D-139). */
export interface RangoParametro {
  readonly min: number;
  readonly max: number;
}

/** Índice (en `NIVELES`) del nivel más bajo que puede fijar el parámetro; el obra admite el punto. */
function indiceMasBajo(cambiaDesde: Exclude<CambiaDesde, 'solo_codigo'>): number {
  return NIVELES.indexOf(cambiaDesde === 'obra' ? 'punto' : cambiaDesde);
}

/**
 * Valida un valor que quiere fijar un nivel, frente al valor vigente del nivel de arriba
 * (`referencia`, por defecto el del código) y al rango que llega de arriba (`rangoArriba`, por
 * defecto el del catálogo): tipo, rango o lista permitida, nivel autorizado y sentido de
 * privacidad (principio XIII). Es la misma regla que el disparador `validar_valor_parametro`.
 */
export function validarValor(
  clave: string,
  valor: ValorParametro,
  nivel: NivelConfigurable,
  referencia?: ValorParametro,
  rangoArriba?: RangoParametro,
): Validacion {
  const p = parametro(clave);
  if (p.cambiaDesde === 'solo_codigo') return { ok: false, motivo: 'solo_codigo' };
  if (NIVELES.indexOf(nivel) > indiceMasBajo(p.cambiaDesde)) {
    return { ok: false, motivo: 'nivel_no_autorizado' };
  }
  if (p.tipo === 'texto') {
    if (typeof valor !== 'string' || !p.permitidos.includes(valor)) {
      return { ok: false, motivo: 'valor_no_permitido' };
    }
    return { ok: true };
  }
  if (typeof valor !== 'number' || !Number.isFinite(valor)) return { ok: false, motivo: 'tipo' };
  if (p.tipo === 'entero' && !Number.isInteger(valor)) return { ok: false, motivo: 'tipo' };
  if (valor < p.min || valor > p.max) return { ok: false, motivo: 'fuera_de_rango' };
  if (rangoArriba && (valor < rangoArriba.min || valor > rangoArriba.max)) {
    return { ok: false, motivo: 'fuera_de_rango' };
  }
  const arriba = typeof referencia === 'number' ? referencia : p.defecto;
  if (p.privacidad === 'solo_bajar' && valor > arriba)
    return { ok: false, motivo: 'menos_privado' };
  if (p.privacidad === 'solo_subir' && valor < arriba)
    return { ok: false, motivo: 'menos_privado' };
  return { ok: true };
}

/**
 * Valida el rango que un nivel deja a los de abajo: contiene su propio valor, cabe dentro del
 * catálogo y del rango que llega de arriba, y no se aplica a un texto (D-140).
 */
export function validarRangoAbajo(
  clave: string,
  valor: ValorParametro,
  rangoAbajo: RangoParametro,
  rangoArriba?: RangoParametro,
): Validacion {
  const p = parametro(clave);
  if (p.tipo === 'texto' || typeof valor !== 'number')
    return { ok: false, motivo: 'fuera_de_rango' };
  const { min, max } = rangoAbajo;
  if (!Number.isFinite(min) || !Number.isFinite(max)) return { ok: false, motivo: 'tipo' };
  const lo = Math.max(p.min, rangoArriba?.min ?? p.min);
  const hi = Math.min(p.max, rangoArriba?.max ?? p.max);
  if (min > valor || max < valor || min < lo || max > hi) {
    return { ok: false, motivo: 'fuera_de_rango' };
  }
  return { ok: true };
}

/** Valores fijados por nivel, sin rango. Es lo que reciben `valorVigente` y `numeroVigente`. */
export type ValoresSimples = Partial<Record<NivelConfigurable, ValorParametro>>;

/**
 * Valor vigente: el del nivel más bajo que fijó uno autorizado, ajustado al rango que llega y,
 * en los de privacidad, al valor de arriba (D-139; antes se ignoraba el valor inválido).
 * Misma firma que desde 001.
 */
export function valorVigente(clave: string, niveles: ValoresSimples = {}): ValorParametro {
  const completos: Partial<Record<NivelConfigurable, { valor: ValorParametro }>> = {};
  for (const [nivel, valor] of Object.entries(niveles) as [NivelConfigurable, ValorParametro][]) {
    if (valor !== undefined) completos[nivel] = { valor };
  }
  return resolverParametro(clave, completos).vigente;
}

/** Valor vigente de un parámetro numérico. Falla si la clave es de texto. */
export function numeroVigente(clave: string, niveles: ValoresSimples = {}): number {
  const valor = valorVigente(clave, niveles);
  if (typeof valor !== 'number') throw new Error(`El parámetro ${clave} no es numérico`);
  return valor;
}
