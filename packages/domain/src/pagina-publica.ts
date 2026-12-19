/**
 * Página pública y time-lapse (007; research.md D-93 a D-108, data-model.md). Lógica pura: sin SDK
 * de nube, `fetch`, Node ni React. `armarInstantanea` convierte lo que leen los repositorios en el
 * JSON que se guarda en `instantaneas_publicas` y que es lo único que lee la ruta pública.
 *
 * Privacidad (FR-008): ni la entrada ni la instantánea tienen campos de comentarios, códigos de
 * caso, motivos de propuesta, `creada_por`, citas, ids anónimos ni datos de funcionarios; una
 * prueba de tipo (`pagina-publica.tipos.test.ts`) lo vigila.
 */
import type { CifrasResultado } from './resultados.js';

export const ESQUEMA_INSTANTANEA = 1;

/** Estados de obra con página pública (D-105): una obra `inactiva` no tiene página. */
export type EstadoObraPublica = 'activa' | 'terminada';
export type EstadoPuntoPublico = 'activo' | 'inactivo';

/** Cifras de una obra o de un punto, ya con la regla de 10 (FR-004, SC-006). */
export type ResultadoPublico = CifrasResultado;

export interface ParametrosInstantanea {
  /** `opinion.minimo_publicar`: con menos opiniones no se publica ninguna cifra (principio V). */
  readonly minimoPublicar: number;
  /** `publica.racha_min_semanas` (D-98). */
  readonly rachaMinSemanas: number;
}

// --- Entrada (lo que leen los repositorios) ---

export interface FichaOficialEntrada {
  readonly queSeConstruye: string;
  readonly ejecutor: string;
  readonly monto: number;
  readonly moneda: string;
  readonly plazoInicio: string;
  readonly plazoFin: string;
  readonly avancePct: number;
  readonly fuente: string;
  readonly datosAl: Date;
}

export interface PuntoEntrada {
  readonly id: string;
  readonly codigo: string;
  readonly nombre: string;
  readonly estado: EstadoPuntoPublico;
}

export interface FotoEntrada {
  readonly puntoId: string;
  /** Clave de 22 caracteres de la versión liviana (D-96). */
  readonly clave: string;
  readonly capturadaEn: Date;
}

export interface TemaEntrada {
  readonly id: string;
  readonly es: string;
  readonly en: string;
}

export interface RespuestaEntrada {
  readonly id: string;
  readonly publicadaEn: Date;
  readonly textoEs: string;
  readonly textoEn: string | null;
  readonly enAprobado: boolean;
}

export interface PreguntaFrecuenteEntrada {
  readonly id: string;
  readonly preguntaEs: string;
  readonly respuestaEs: string;
  readonly preguntaEn: string | null;
  readonly respuestaEn: string | null;
}

export interface EntradaInstantanea {
  readonly obra: {
    readonly cui: string;
    readonly nombre: string;
    readonly estado: EstadoObraPublica;
    readonly municipalidad: string;
  };
  readonly ficha: FichaOficialEntrada | null;
  readonly resultados: {
    readonly obra: ResultadoPublico;
    /** Por código de punto. */
    readonly puntos: Readonly<Record<string, ResultadoPublico>>;
  };
  readonly temas: readonly TemaEntrada[];
  readonly puntos: readonly PuntoEntrada[];
  /** Solo fotos aprobadas que ya tienen su versión liviana. */
  readonly fotos: readonly FotoEntrada[];
  readonly respuestas: readonly RespuestaEntrada[];
  readonly preguntasFrecuentes: readonly PreguntaFrecuenteEntrada[];
}

// --- Salida (`instantaneas_publicas.datos`, esquema 1) ---

export interface FichaPublica {
  readonly queSeConstruye: string;
  readonly ejecutor: string;
  readonly monto: number;
  readonly moneda: string;
  readonly plazoInicio: string;
  readonly plazoFin: string;
  readonly avancePct: number;
  readonly fuente: string;
  /** Fecha de los datos oficiales, en ISO 8601 UTC (FR-006, FR-011). */
  readonly datosAl: string;
}

export interface CuadroPublico {
  readonly clave: string;
  readonly capturadaEn: string;
}

export interface PuntoPublico {
  readonly codigo: string;
  readonly nombre: string;
  readonly estado: EstadoPuntoPublico;
  readonly resultado: ResultadoPublico;
  /** Más reciente primero (FR-002, FR-017). */
  readonly cuadros: readonly CuadroPublico[];
}

export interface RespuestaPublica {
  readonly id: string;
  readonly publicadaEn: string;
  readonly es: string;
  readonly en: string | null;
  readonly enAprobado: boolean;
}

export interface PreguntaFrecuentePublica {
  readonly id: string;
  readonly preguntaEs: string;
  readonly respuestaEs: string;
  readonly preguntaEn: string | null;
  readonly respuestaEn: string | null;
}

/** D-98. El texto sale del catálogo (`publica.metas.<tipo>`). */
export interface MetaBarrio {
  readonly tipo: 'racha_semanas' | 'puntos_con_foto_semana' | 'respuestas_publicadas';
  readonly valor: number;
  readonly total?: number;
}

export interface InstantaneaPublica {
  readonly obra: {
    readonly cui: string;
    readonly nombre: string;
    readonly estado: EstadoObraPublica;
    readonly municipalidad: string;
  };
  readonly ficha: FichaPublica | null;
  readonly resultado: ResultadoPublico;
  readonly temas: readonly TemaEntrada[];
  readonly puntos: readonly PuntoPublico[];
  readonly respuestas: readonly RespuestaPublica[];
  readonly preguntasFrecuentes: readonly PreguntaFrecuentePublica[];
  readonly metas: readonly MetaBarrio[];
  readonly generadaEn: string;
}

/** Resultado sin cifras: lo que queda cuando todavía no se arma el bloque de ánimo. */
const SIN_RESULTADO: ResultadoPublico = {
  base: 0,
  pocasOpiniones: true,
  promedio: null,
  distribucion: null,
  temasTop: null,
};

/**
 * Arma la instantánea de la página pública. Base de la fase 2: obra, ficha con `datosAl` y puntos
 * con su estado. Los cuadros, resultados, respuestas y metas se suman en las historias (T030, T050).
 */
export function armarInstantanea(
  entrada: EntradaInstantanea,
  ahora: Date,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- lo usan T030 y T050 (regla de 10, racha)
  _parametros: ParametrosInstantanea,
): InstantaneaPublica {
  const ficha = entrada.ficha;
  return {
    obra: {
      cui: entrada.obra.cui,
      nombre: entrada.obra.nombre,
      estado: entrada.obra.estado,
      municipalidad: entrada.obra.municipalidad,
    },
    ficha: ficha ? { ...ficha, datosAl: ficha.datosAl.toISOString() } : null,
    resultado: SIN_RESULTADO,
    temas: [],
    puntos: entrada.puntos.map((p) => ({
      codigo: p.codigo,
      nombre: p.nombre,
      estado: p.estado,
      resultado: SIN_RESULTADO,
      cuadros: [],
    })),
    respuestas: [],
    preguntasFrecuentes: [],
    metas: [],
    generadaEn: ahora.toISOString(),
  };
}
