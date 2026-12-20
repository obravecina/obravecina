/**
 * Página pública y time-lapse (007; research.md D-93 a D-108, data-model.md). Lógica pura: sin SDK
 * de nube, `fetch`, Node ni React. `armarInstantanea` convierte lo que leen los repositorios en el
 * JSON que se guarda en `instantaneas_publicas` y que es lo único que lee la ruta pública.
 *
 * Privacidad (FR-008): ni la entrada ni la instantánea tienen campos de comentarios, códigos de
 * caso, motivos de propuesta, `creada_por`, citas, ids anónimos ni datos de funcionarios; una
 * prueba de tipo (`pagina-publica.tipos.test.ts`) lo vigila.
 */
import { calcularMetas, type MetaBarrio } from './metas-barrio.js';
import { puedePublicarResultado, ventanaContrato, type CifrasResultado } from './resultados.js';
import { textoPublicoRespuesta, type EtiquetaRespuesta } from './respuestas.js';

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
    /** `municipalidades.es_demostracion` (010 FR-017). Ausente = `false`. */
    readonly demostracion?: boolean;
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
  /** Fotos borradas por plazo (009 D-143, `borrados_por_plazo`): solo cantidad y fecha. */
  readonly borrados?: readonly { readonly cantidad: number; readonly ejecutadoEn: Date }[];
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

export interface InstantaneaPublica {
  readonly obra: {
    readonly cui: string;
    readonly nombre: string;
    readonly estado: EstadoObraPublica;
    readonly municipalidad: string;
    /** Falta en las instantáneas guardadas antes de la 010: se lee como `false` (FR-017). */
    readonly demostracion?: boolean;
  };
  readonly ficha: FichaPublica | null;
  readonly resultado: ResultadoPublico;
  readonly temas: readonly TemaEntrada[];
  readonly puntos: readonly PuntoPublico[];
  readonly respuestas: readonly RespuestaPublica[];
  readonly preguntasFrecuentes: readonly PreguntaFrecuentePublica[];
  readonly metas: readonly MetaBarrio[];
  /** Cuántas fotos se borraron por plazo y cuándo fue la última vez (US7-2). Ausente si ninguna. */
  readonly borrados?: { readonly cantidad: number; readonly ultimoEn: string };
  readonly generadaEn: string;
}

/** Resultado sin cifras: lo que queda con menos de `opinion.minimo_publicar` opiniones. */
const SIN_RESULTADO: ResultadoPublico = {
  base: 0,
  pocasOpiniones: true,
  promedio: null,
  distribucion: null,
  temasTop: null,
};

/**
 * Vuelve a aplicar la regla de 10 (FR-004, SC-006, principio V): aunque la entrada traiga cifras,
 * con una base menor al mínimo no sale ninguna cifra ni ningún tema.
 */
function conRegla(r: ResultadoPublico | undefined, minimo: number): ResultadoPublico {
  if (!r) return SIN_RESULTADO;
  if (!puedePublicarResultado(r.base, minimo) || r.pocasOpiniones) {
    return { ...SIN_RESULTADO, base: r.base };
  }
  return r;
}

/** Más reciente primero; a igual fecha, por clave para que el orden no dependa de la entrada. */
function masRecienteDespues(a: CuadroPublico, b: CuadroPublico): number {
  const dif = Date.parse(b.capturadaEn) - Date.parse(a.capturadaEn);
  if (dif !== 0) return dif;
  return a.clave < b.clave ? -1 : a.clave > b.clave ? 1 : 0;
}

function respuestaMasRecienteDespues(a: RespuestaPublica, b: RespuestaPublica): number {
  const dif = Date.parse(b.publicadaEn) - Date.parse(a.publicadaEn);
  if (dif !== 0) return dif;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * Arma la instantánea de la página pública: obra, ficha con `datosAl`, resultados con la regla de
 * 10, temas, puntos con sus cuadros, respuestas, preguntas frecuentes y metas.
 */
export function armarInstantanea(
  entrada: EntradaInstantanea,
  ahora: Date,
  parametros: ParametrosInstantanea,
): InstantaneaPublica {
  const ficha = entrada.ficha;
  const minimo = parametros.minimoPublicar;
  const cuadrosPorPunto = new Map<string, CuadroPublico[]>();
  for (const f of entrada.fotos) {
    const lista = cuadrosPorPunto.get(f.puntoId) ?? [];
    lista.push({ clave: f.clave, capturadaEn: f.capturadaEn.toISOString() });
    cuadrosPorPunto.set(f.puntoId, lista);
  }
  const resultado = conRegla(entrada.resultados.obra, minimo);
  const puntos: PuntoPublico[] = entrada.puntos.map((p) => ({
    codigo: p.codigo,
    nombre: p.nombre,
    estado: p.estado,
    resultado: conRegla(entrada.resultados.puntos[p.codigo], minimo),
    cuadros: [...(cuadrosPorPunto.get(p.id) ?? [])].sort(masRecienteDespues),
  }));
  const idsEnTop = new Set<string>();
  for (const r of [resultado, ...puntos.map((p) => p.resultado)]) {
    for (const t of r.temasTop ?? []) idsEnTop.add(t.temaId);
  }
  const respuestas: RespuestaPublica[] = entrada.respuestas
    .map((r) => ({
      id: r.id,
      publicadaEn: r.publicadaEn.toISOString(),
      es: r.textoEs,
      en: r.textoEn,
      enAprobado: r.enAprobado,
    }))
    .sort(respuestaMasRecienteDespues);
  return {
    obra: {
      cui: entrada.obra.cui,
      nombre: entrada.obra.nombre,
      estado: entrada.obra.estado,
      municipalidad: entrada.obra.municipalidad,
      demostracion: entrada.obra.demostracion === true,
    },
    ficha: ficha ? { ...ficha, datosAl: ficha.datosAl.toISOString() } : null,
    resultado,
    temas: entrada.temas
      .filter((t) => idsEnTop.has(t.id))
      .map((t) => ({ id: t.id, es: t.es, en: t.en })),
    puntos,
    respuestas,
    preguntasFrecuentes: entrada.preguntasFrecuentes.map((q) => ({ ...q })),
    metas: calcularMetas(
      entrada.fotos,
      entrada.puntos,
      respuestas.map(() => ({ estado: 'publicada' as const })),
      ahora,
      parametros.rachaMinSemanas,
    ),
    ...resumenBorrados(entrada.borrados),
    generadaEn: ahora.toISOString(),
  };
}

function resumenBorrados(
  borrados: EntradaInstantanea['borrados'],
): { borrados: NonNullable<InstantaneaPublica['borrados']> } | Record<string, never> {
  if (!borrados || borrados.length === 0) return {};
  const cantidad = borrados.reduce((n, b) => n + b.cantidad, 0);
  const ultimo = Math.max(...borrados.map((b) => b.ejecutadoEn.getTime()));
  return { borrados: { cantidad, ultimoEn: new Date(ultimo).toISOString() } };
}

/** Cuadros de un punto de la instantánea, o `undefined` si el código no es de la obra. */
export function cuadrosDePunto(
  inst: InstantaneaPublica,
  codigo: string,
): readonly CuadroPublico[] | undefined {
  return inst.puntos.find((p) => p.codigo === codigo)?.cuadros;
}

/**
 * Punto con el que abre el marco insertable (FR-012, Q5): el pedido si es de la obra; si no, el de
 * la foto más reciente (o el primero si ninguno tiene fotos). `undefined` si la obra no tiene puntos.
 */
export function puntoPorDefecto(
  inst: InstantaneaPublica,
  codigo?: string,
): PuntoPublico | undefined {
  const pedido = codigo === undefined ? undefined : inst.puntos.find((p) => p.codigo === codigo);
  if (pedido) return pedido;
  let mejor: PuntoPublico | undefined;
  let fechaMejor = -Infinity;
  for (const p of inst.puntos) {
    const f = p.cuadros[0] ? Date.parse(p.cuadros[0].capturadaEn) : -Infinity;
    if (mejor === undefined || f > fechaMejor) {
      mejor = p;
      fechaMejor = f;
    }
  }
  return mejor;
}

export type IdiomaPublico = 'es' | 'en';

/** Texto en un idioma, con la nota de si es una traducción aprobada o el original (FR-005). */
export interface TextoVista {
  readonly texto: string;
  readonly idioma: IdiomaPublico;
  readonly etiqueta: EtiquetaRespuesta | null;
}

/** Igual que el `Resultado` del contrato: los temas ya traen el nombre en el idioma pedido. */
export interface ResultadoVista {
  readonly ventana: string;
  readonly base: number;
  readonly pocasOpiniones: boolean;
  readonly promedio: number | null;
  readonly distribucion: readonly number[] | null;
  readonly temasTop: readonly { readonly tema: string; readonly cantidad: number }[] | null;
}

export interface PuntoVistaPublica {
  readonly codigo: string;
  readonly nombre: string;
  readonly estado: EstadoPuntoPublico;
  readonly resultado: ResultadoVista;
  /** Cuántos cuadros tiene el punto en total (los pide aparte al abrirlo, D-99). */
  readonly total: number;
  /** El cuadro más reciente, o `null` si el punto no tiene fotos. */
  readonly ultimo: CuadroPublico | null;
}

export interface VistaPublica {
  readonly obra: Omit<InstantaneaPublica['obra'], 'demostracion'> & {
    readonly demostracion: boolean;
  };
  readonly ficha: FichaPublica | null;
  readonly resultado: ResultadoVista;
  readonly puntos: readonly PuntoVistaPublica[];
  /** Más reciente primero; la firma es siempre `obra.municipalidad`. */
  readonly respuestas: readonly {
    readonly id: string;
    readonly publicadaEn: string;
    readonly texto: TextoVista;
  }[];
  readonly preguntasFrecuentes: readonly {
    readonly id: string;
    readonly pregunta: TextoVista;
    readonly respuesta: TextoVista;
  }[];
  readonly metas: readonly MetaBarrio[];
  readonly generadaEn: string;
}

function textoVista(
  es: string,
  en: string | null,
  enAprobado: boolean,
  lang: IdiomaPublico,
): TextoVista {
  // La instantánea solo guarda el inglés aprobado; `textoPublicoRespuesta` decide el idioma (FR-030).
  const t = textoPublicoRespuesta(
    {
      estado: 'publicada',
      textoEs: es,
      textoEn: en,
      textoEnEstado: enAprobado && en ? 'aprobada' : en ? 'propuesta' : 'ausente',
    },
    lang,
    true,
  );
  // `estado: 'publicada'` siempre da texto.
  return t ?? { texto: es, idioma: 'es', etiqueta: null };
}

/**
 * Lo que devuelve `GET /publica/obras/{cui}` (D-99, D-106): la instantánea en el idioma pedido y
 * sin los cuadros salvo el último de cada punto.
 */
export function vistaPublica(inst: InstantaneaPublica, lang: IdiomaPublico): VistaPublica {
  const ventana = ventanaContrato();
  const nombres = new Map(inst.temas.map((t) => [t.id, lang === 'en' ? t.en : t.es]));
  const resultado = (r: ResultadoPublico): ResultadoVista => ({
    ventana,
    base: r.base,
    pocasOpiniones: r.pocasOpiniones,
    promedio: r.promedio,
    distribucion: r.distribucion,
    temasTop: r.temasTop
      ? r.temasTop.flatMap((t) => {
          const tema = nombres.get(t.temaId);
          return tema === undefined ? [] : [{ tema, cantidad: t.cantidad }];
        })
      : null,
  });
  return {
    obra: { ...inst.obra, demostracion: inst.obra.demostracion ?? false },
    ficha: inst.ficha,
    resultado: resultado(inst.resultado),
    puntos: inst.puntos.map((p) => ({
      codigo: p.codigo,
      nombre: p.nombre,
      estado: p.estado,
      resultado: resultado(p.resultado),
      total: p.cuadros.length,
      ultimo: p.cuadros[0] ?? null,
    })),
    respuestas: inst.respuestas.map((r) => ({
      id: r.id,
      publicadaEn: r.publicadaEn,
      texto: textoVista(r.es, r.en, r.enAprobado, lang),
    })),
    preguntasFrecuentes: inst.preguntasFrecuentes.map((q) => {
      const completo = q.preguntaEn !== null && q.respuestaEn !== null;
      return {
        id: q.id,
        pregunta: textoVista(q.preguntaEs, completo ? q.preguntaEn : null, completo, lang),
        respuesta: textoVista(q.respuestaEs, completo ? q.respuestaEn : null, completo, lang),
      };
    }),
    metas: inst.metas,
    generadaEn: inst.generadaEn,
  };
}

/**
 * Cabeceras de caché de las respuestas públicas (D-100, principio XIII): toda cifra sale de
 * `maxMin` (`publica.actualizacion_max_min`). Con 5: 60 s, 240 s y 24 h. `max-age + s-maxage`
 * nunca pasa de una hora (`maxMin·60`).
 */
export function cabecerasCachePublica(maxMin: number): string {
  return `public, max-age=${maxMin * 12}, s-maxage=${maxMin * 48}, stale-if-error=${maxMin * 17280}`;
}

/**
 * D-94, camino 2: una lectura regenera solo si la instantánea está `sucia` y esa marca tiene más
 * de `maxMin` minutos.
 */
export function debeRegenerarAlLeer(
  fila: { readonly sucia: boolean; readonly suciaDesde: Date | null },
  ahora: Date,
  maxMin: number,
): boolean {
  if (!fila.sucia || !fila.suciaDesde) return false;
  return ahora.getTime() - fila.suciaDesde.getTime() > maxMin * 60_000;
}

/** Una obra en la lista pública de la portada (010 FR-015, FR-016): nada más que esto sale. */
export interface ObraEnLista {
  readonly cui: string;
  readonly nombre: string;
  readonly estado: EstadoObraPublica;
  readonly municipalidad: string;
  readonly demostracion: boolean;
  /** Puntos de foto `activo` de la instantánea. */
  readonly puntos: number;
  /** `capturadaEn` más reciente entre los cuadros de la instantánea; `null` si no hay. */
  readonly ultimaFotoEn: string | null;
  readonly generadaEn: string;
}

/** Los campos públicos de una instantánea para la lista: se arman uno a uno, sin esparcir. */
export function obraEnLista(inst: InstantaneaPublica): ObraEnLista {
  let ultima = -Infinity;
  for (const p of inst.puntos) {
    for (const c of p.cuadros) ultima = Math.max(ultima, Date.parse(c.capturadaEn));
  }
  return {
    cui: inst.obra.cui,
    nombre: inst.obra.nombre,
    estado: inst.obra.estado,
    municipalidad: inst.obra.municipalidad,
    demostracion: inst.obra.demostracion ?? false,
    puntos: inst.puntos.filter((p) => p.estado === 'activo').length,
    ultimaFotoEn: Number.isFinite(ultima) ? new Date(ultima).toISOString() : null,
    generadaEn: inst.generadaEn,
  };
}
