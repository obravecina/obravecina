/**
 * Respuestas «nos dijeron, hicimos» (004 FR-012, FR-029, FR-030, FR-036; research.md D-53).
 * Reglas puras: estados, transiciones, cuándo se escribe `respuesta.publicada` y qué texto se
 * muestra en cada idioma. Sin dependencias de nube.
 */

export const ESTADOS_RESPUESTA = ['borrador', 'publicada', 'retirada'] as const;
export type EstadoRespuesta = (typeof ESTADOS_RESPUESTA)[number];

export type EstadoTextoEn = 'ausente' | 'propuesta' | 'aprobada';

export type AccionRespuesta = 'editar' | 'publicar' | 'retirar';

/** Largo máximo del motivo de retiro (data-model.md `respuestas.motivo_retiro`). */
export const MOTIVO_RETIRO_MAX = 280;

/** Solo una respuesta publicada sale a la página pública (FR-012). */
export function esVisibleEnPaginaPublica(estado: EstadoRespuesta): boolean {
  return estado === 'publicada';
}

/**
 * Estado que deja la acción, o `null` si no se permite. `retirada` no vuelve atrás: una
 * respuesta nueva es otra fila (D-53).
 */
export function transicionRespuesta(
  estado: EstadoRespuesta,
  accion: AccionRespuesta,
): EstadoRespuesta | null {
  switch (accion) {
    case 'editar':
      return estado === 'borrador' || estado === 'publicada' ? estado : null;
    case 'publicar':
      return estado === 'borrador' ? 'publicada' : null;
    case 'retirar':
      return estado === 'publicada' ? 'retirada' : null;
  }
}

/** FR-036: solo el paso `borrador → publicada` escribe `respuesta.publicada`. */
export function emiteEventoRespuestaPublicada(
  estado: EstadoRespuesta,
  accion: AccionRespuesta,
): boolean {
  return estado === 'borrador' && accion === 'publicar';
}

/** Clave única por respuesta en `eventos_salida.clave_idempotencia` (data-model.md). */
export function claveIdempotenciaRespuesta(respuestaId: string): string {
  return `respuesta:${respuestaId}:publicada`;
}

export interface TextosRespuesta {
  readonly textoEs: string;
  readonly textoEn: string | null;
  readonly textoEnEstado: EstadoTextoEn;
}

export interface EdicionTexto {
  readonly textoEs?: string;
  readonly textoEn?: string | null;
}

export interface ResultadoEdicion extends TextosRespuesta {
  /** Verdadero tras editar el texto de una respuesta ya publicada (FR-013). */
  readonly editada: boolean;
}

/**
 * Aplica una edición. Si cambia el español, el inglés anterior deja de valer y vuelve a
 * `ausente`. Si cambia el inglés, pasa a `propuesta` y hace falta aprobarlo otra vez
 * (FR-029, FR-030). Solo una respuesta publicada se marca `editada`.
 */
export function aplicarEdicionTexto(
  estado: EstadoRespuesta,
  actual: TextosRespuesta,
  edicion: EdicionTexto,
): ResultadoEdicion {
  let { textoEs, textoEn, textoEnEstado } = actual;
  let cambio = false;
  if (edicion.textoEs !== undefined && edicion.textoEs !== actual.textoEs) {
    textoEs = edicion.textoEs;
    textoEn = null;
    textoEnEstado = 'ausente';
    cambio = true;
  }
  if (edicion.textoEn !== undefined && edicion.textoEn !== textoEn) {
    textoEn = edicion.textoEn;
    textoEnEstado = textoEn === null ? 'ausente' : 'propuesta';
    cambio = true;
  }
  return { textoEs, textoEn, textoEnEstado, editada: cambio && estado === 'publicada' };
}

export function validarTextoRespuesta(texto: string, max: number): boolean {
  const largo = texto.trim().length;
  return largo >= 1 && largo <= max;
}

export function validarMotivoRetiro(motivo: string): boolean {
  const largo = motivo.trim().length;
  return largo >= 1 && largo <= MOTIVO_RETIRO_MAX;
}

export type EtiquetaRespuesta = 'traduccion_aprobada' | 'publicado_en_espanol';

export interface TextoPublico {
  readonly texto: string;
  readonly idioma: 'es' | 'en';
  readonly etiqueta: EtiquetaRespuesta | null;
}

/**
 * Qué texto ve cada idioma en la página pública (FR-030). El inglés solo sale si la opción de
 * la municipalidad está activa y la versión está aprobada. En otro caso, el español con la
 * nota «Published in Spanish». Un borrador o una retirada no tienen texto público.
 */
export function textoPublicoRespuesta(
  respuesta: TextosRespuesta & { readonly estado: EstadoRespuesta },
  idioma: 'es' | 'en',
  inglesActivo: boolean,
): TextoPublico | null {
  if (!esVisibleEnPaginaPublica(respuesta.estado)) return null;
  if (idioma === 'es') return { texto: respuesta.textoEs, idioma: 'es', etiqueta: null };
  if (inglesActivo && respuesta.textoEnEstado === 'aprobada' && respuesta.textoEn) {
    return { texto: respuesta.textoEn, idioma: 'en', etiqueta: 'traduccion_aprobada' };
  }
  return { texto: respuesta.textoEs, idioma: 'es', etiqueta: 'publicado_en_espanol' };
}

export interface DatosEventoRespuesta {
  readonly respuestaId: string;
  readonly obraCui: string;
  readonly publicadaEn: Date;
  readonly textoEs: string;
  readonly textoEn: string | null;
  readonly textoEnEstado: EstadoTextoEn;
}

export interface CuerpoEventoRespuestaPublicada {
  readonly schema_version: 1;
  readonly respuesta_id: string;
  readonly obra_cui: string;
  readonly publicada_en: string;
  readonly texto_es: string;
  readonly texto_en?: string;
}

/**
 * Cuerpo de `eventos_salida` (FR-036; D-53): solo datos que ya son públicos. Sin el nombre de
 * quien publicó. La versión en inglés solo va si estaba aprobada.
 */
export function cuerpoEventoRespuestaPublicada(
  datos: DatosEventoRespuesta,
): CuerpoEventoRespuestaPublicada {
  return {
    schema_version: 1,
    respuesta_id: datos.respuestaId,
    obra_cui: datos.obraCui,
    publicada_en: datos.publicadaEn.toISOString(),
    texto_es: datos.textoEs,
    ...(datos.textoEnEstado === 'aprobada' && datos.textoEn ? { texto_en: datos.textoEn } : {}),
  };
}
