import type { RolPanel } from '@obravecina/domain';

export interface SesionWeb {
  readonly funcionarioId?: string;
  readonly municipalidadId?: string;
  readonly rol: RolPanel;
  readonly demostracion?: boolean;
  readonly funcionarioPrueba?: boolean;
  readonly venceEn: string;
  readonly inactivaEn?: string;
  readonly codigos?: string[] | undefined;
}

export interface ObraResumen {
  readonly id: string;
  readonly nombre: string;
}

export interface TemaConteo {
  readonly temaId: string;
  readonly textoEs?: string;
  readonly textoEn?: string;
  readonly cantidad: number;
}

export interface SemanaTendencia {
  readonly semana: string;
  readonly base: number;
  readonly pocasOpiniones: boolean;
  readonly promedio: number | null;
}

export interface PuntoSinFotosWeb {
  readonly puntoId: string;
  readonly nombre?: string;
  readonly ultimaFoto: string | null;
}

export interface VistaObraWeb {
  readonly obra: ObraResumen;
  readonly base?: number;
  readonly pocasOpiniones?: boolean;
  readonly promedio?: number | null;
  readonly distribucion?: readonly number[] | null;
  readonly temasTop?: readonly TemaConteo[] | null;
  readonly tendencia?: readonly SemanaTendencia[];
  readonly contadores: {
    readonly fotos: number;
    readonly comentarios: number;
    readonly preguntas: number;
    readonly propuestas: number;
  };
  readonly puntosSinFotos: readonly PuntoSinFotosWeb[];
  readonly grupoAdvertencia?: {
    readonly id?: string;
    readonly cantidad: number;
    readonly dia: string;
  } | null;
  /** CUI de la página pública de la obra, si la tiene (007). */
  readonly cuiPublico?: string;
}

export interface FotoColaWeb {
  readonly id: string;
  readonly puntoId: string;
  readonly puntoNombre?: string;
  readonly capturadaEn: string;
  readonly capturaManual: boolean;
  readonly ubicacionImprecisa: boolean;
  readonly corregidaEnServidor: boolean;
  readonly porVencer: boolean;
  readonly borrarDespuesDe: string;
}

export interface ComentarioPendienteWeb {
  readonly id: string;
  readonly puntoId: string;
  readonly puntoNombre?: string;
  readonly semana: string;
  readonly calificacion: number;
  readonly comentario: string;
  readonly comentarioTuvoOcultamiento: boolean;
  readonly creadaEn: string;
}

export interface EntradaAuditoriaWeb {
  readonly id: string;
  readonly personaId: string | null;
  readonly personaNombre: string | null;
  readonly accion: string;
  readonly elementoTipo: string;
  readonly elementoId: string | null;
  readonly motivo: string | null;
  readonly notaInterna: string | null;
  readonly creadaEn: string;
}

export interface FuncionarioWeb {
  readonly id: string;
  readonly correo: string;
  readonly nombre: string;
  readonly estado: 'invitado' | 'activo' | 'de_baja';
  readonly rol: RolPanel;
  readonly cuentaDemo: boolean;
  readonly funcionarioPrueba: boolean;
  readonly creadoEn: string;
  readonly asignadoEn: string | null;
}

export interface RespuestaWeb {
  readonly id: string;
  readonly obraId: string;
  readonly estado: 'borrador' | 'publicada' | 'retirada';
  readonly textoEs: string;
  readonly textoEn: string | null;
  readonly textoEnEstado: 'ausente' | 'propuesta' | 'aprobada';
  readonly editada: boolean;
  readonly publicadaEn: string | null;
  readonly retiradaEn: string | null;
  readonly motivoRetiro: string | null;
  readonly citaOpinionId: string | null;
  readonly citaFragmento: string | null;
  readonly capturaId: string | null;
  readonly creadaEn: string;
}

export interface ComentarioAprobadoWeb {
  readonly id: string;
  readonly comentario: string;
}

export interface CapturaAprobadaWeb {
  readonly id: string;
  readonly puntoNombre?: string;
}

export type ErrorPanelWeb =
  | 'credenciales_invalidas'
  | 'sin_sesion'
  | 'conexion'
  | 'demo_no_disponible'
  | 'prohibido'
  | 'no_encontrado'
  | 'pedido_invalido'
  | 'rol_invalido'
  | 'ya_existe'
  | 'dado_de_baja'
  | 'ya_moderado'
  | 'motivo_invalido'
  | 'nota_muy_larga'
  | 'error_borrado'
  | 'error_difuminado'
  | 'decision_invalida'
  | 'archivo_no_encontrado'
  | 'texto_muy_largo'
  | 'cita_invalida'
  | 'captura_invalida'
  | 'ingles_desactivado'
  | 'ingles_sin_aprobacion'
  | 'traduccion_no_disponible'
  | 'traduccion_fallida'
  | 'ya_publicada';

/** Una propuesta de la cola del panel (005; contracts/propuestas.openapi.yaml `ColaPropuestas`). */
export interface PropuestaColaWeb {
  readonly id: string;
  readonly lat: number;
  readonly lng: number;
  readonly rumbo: number;
  readonly rumboOrigen: 'brujula' | 'mapa';
  readonly motivo: string;
  readonly fotoUrl?: string;
  readonly creadaEn: string;
  readonly duplicadoDe?: { readonly tipo: 'punto' | 'propuesta'; readonly id: string };
  readonly areaNoCumple?: 'dentro' | 'lejos';
  readonly motivoSugerido?: string;
  readonly atrasada: boolean;
  readonly porVencer?: string;
  readonly fotoVencida: boolean;
  readonly distanciaBordeM?: number;
  readonly dentroDeLaObra?: boolean;
}

export interface PuntoActivoWeb {
  readonly id: string;
  readonly codigo: string;
  readonly nombrePublico: string;
  readonly lat: number;
  readonly lng: number;
  readonly rumbo: number;
}

export interface ColaPropuestasWeb {
  readonly maximo: number;
  readonly puntosActivos: readonly PuntoActivoWeb[];
  readonly puntosInactivos?: readonly {
    readonly id: string;
    readonly codigo: string;
    readonly nombrePublico: string;
  }[];
  readonly propuestas: readonly PropuestaColaWeb[];
}

/** Un caso en la cola del panel (006 US2; contracts/casos.openapi.yaml `CasoEnCola`). */
export interface CasoColaWeb {
  readonly id: string;
  readonly via: 'emergencia' | 'denuncia' | 'consulta';
  readonly marca: 'peligro' | 'sensible' | null;
  readonly barrera: 'boton' | 'lista' | 'indeterminado' | null;
  readonly estado: string;
  readonly idioma: string;
  readonly idiomaNoSoportado: boolean;
  readonly requierePersona: boolean;
  readonly vencido: boolean;
  readonly venceEn: string | null;
  readonly borrador: 'listo' | 'ficha_disponible' | 'sin';
  readonly prioridad: number;
  readonly pregunta: string;
  readonly creadoEn: string;
}

export interface BorradorCasoWeb {
  readonly id: string;
  readonly texto: string;
  readonly idioma: 'es' | 'en';
  readonly fueraDeTema: boolean;
  readonly idiomaNoSoportado: boolean;
  /** Solo si la respuesta del panel los trae (FR-026); nunca fuentes, citas ni verificación. */
  readonly modelo?: string;
  readonly creadoEn?: string;
}

export interface DetalleCasoWeb extends Omit<CasoColaWeb, 'borrador'> {
  readonly borrador: BorradorCasoWeb | null;
  readonly respuestas: readonly { id: string; texto: string; aprobadaEn: string }[];
  readonly ficha: { readonly queSeConstruye: string; readonly datosAl: string } | null;
  readonly puedeBorrador: boolean;
  readonly puedePublicarFrecuente?: boolean;
}

export interface TotalesCasosWeb {
  readonly porEstado: Readonly<Record<string, number>>;
  readonly porVia: Readonly<Record<string, number>>;
  readonly derivadosPorBarrera: {
    readonly boton: number;
    readonly lista: number;
    readonly indeterminado: number;
  };
  readonly vencidos: number;
}

/** Un canal oficial en la configuración del panel (006 US4; `PUT /v1/panel/municipalidad/canales`). */
export interface CanalConfigWeb {
  readonly id?: string;
  readonly tipo: 'emergencia' | 'denuncia' | 'tema_sensible' | 'general';
  readonly tema: string | null;
  readonly nombreEs: string;
  readonly nombreEn: string;
  readonly telefono: string | null;
  readonly enlace: string | null;
  readonly orden: number;
  readonly activo: boolean;
}

export interface PalabrasClaveWeb {
  readonly porDefecto: readonly {
    readonly termino: string;
    readonly idioma: string;
    readonly tipo: 'sensible' | 'peligro';
  }[];
  readonly agregadas: readonly {
    readonly id: string;
    readonly termino: string;
    readonly idioma: string;
    readonly tipo: 'sensible' | 'peligro';
  }[];
}

/** Una pregunta frecuente en el panel (006 US3). */
export interface FrecuentePanelWeb {
  readonly id: string;
  readonly preguntaEs: string;
  readonly respuestaEs: string;
  readonly preguntaEn: string | null;
  readonly respuestaEn: string | null;
  readonly textoEnEstado: 'ausente' | 'propuesta' | 'aprobada';
  readonly estado: 'publicada' | 'retirada';
}

export type AlcanceClaveWeb = 'obras:escribir' | 'webhooks:suscribir';

/** Una clave de la API como la lista el panel (008): nunca trae la clave, solo su prefijo. */
export interface ClaveApiWeb {
  readonly id: string;
  readonly nombre: string;
  readonly prefijo: string;
  readonly alcances: readonly AlcanceClaveWeb[];
  readonly estado: 'activa' | 'revocada';
  readonly creadaEn: string;
  readonly revocadaEn: string | null;
  readonly ultimoUsoEn: string | null;
  /** Solo en la respuesta que crea o rota la clave, una vez. */
  readonly clave?: string;
}

export type TipoEventoWeb =
  | 'captura.aprobada'
  | 'punto.actualizado'
  | 'resumen.semanal'
  | 'respuesta.publicada'
  | 'punto.sin_fotos';

/** Una suscripción de webhooks como la lista el panel (008): nunca trae el secreto. */
export interface SuscripcionWebhookWeb {
  readonly id: string;
  readonly url: string;
  readonly tipos: readonly TipoEventoWeb[];
  readonly estado: 'activa' | 'desactivada';
  readonly creadaEn: string;
  readonly rotacionHasta: string | null;
}

/** Un envío que no se pudo entregar (008): fecha, tipo y motivo, sin el cuerpo del evento. */
export interface EnvioFallidoWeb {
  readonly id: string;
  readonly eventoId: string;
  readonly suscripcionId: string;
  readonly tipo: TipoEventoWeb;
  readonly intentos: number;
  readonly ultimoCodigo: number | null;
  readonly ultimoMotivo: string | null;
  readonly creadoEn: string;
}

/** Un error por campo de una fila rechazada del CSV (RFC 9457 con `errors`, 008). */
export interface ErrorCampoCsvWeb {
  readonly puntero: string;
  readonly codigo: string;
  readonly detalle: string;
}

/** Una fila rechazada del CSV: problema RFC 9457 con su `fila` desde 1 (008, D-124). */
export interface RechazoCsvWeb {
  readonly fila: number;
  readonly codigo: string;
  readonly title: string;
  readonly status: number;
  readonly errors?: readonly ErrorCampoCsvWeb[];
}

/** El informe de una carga de obras por CSV (008, `contracts/csv-obras.md`). */
export interface CargaCsvWeb {
  readonly id: string;
  readonly estado: 'procesando' | 'terminada' | 'fallida';
  readonly nombre_archivo: string;
  readonly filas_total: number;
  readonly filas_procesadas: number;
  readonly aceptadas: number;
  readonly sin_cambios: number;
  readonly rechazos: readonly RechazoCsvWeb[];
}
