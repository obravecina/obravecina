/**
 * Cuerpo de cada evento de webhook, `schema_version` 1 (D-117, FR-014, FR-026, FR-027, SC-007).
 *
 * Las entradas solo tienen campos públicos: no existe un campo para comentarios de vecinos, códigos
 * de caso, contactos, datos de funcionarios, capturas sin aprobar ni IP, así que no pueden llegar
 * al cuerpo. Además, el constructor copia campo por campo (nunca esparce la entrada), de modo que
 * un objeto con campos de más tampoco los filtra. Contrato: `contracts/eventos.md` y
 * `contracts/eventos.schema.json`.
 */

export const TIPOS_EVENTO = [
  'captura.aprobada',
  'punto.actualizado',
  'resumen.semanal',
  'respuesta.publicada',
  'punto.sin_fotos',
] as const;
export type TipoEvento = (typeof TIPOS_EVENTO)[number];

export const SCHEMA_VERSION_EVENTOS = 1;

export interface PuntoEvento {
  /** Código público de 8 caracteres del punto. */
  readonly codigo: string;
  readonly nombre_publico: string;
}

interface EntradaBase {
  /** UUID del evento (`eventos_salida.id`). */
  readonly id: string;
  /** Instante ISO 8601 en que se creó el evento. */
  readonly creadoEn: string;
  readonly cui: string;
  /** Lectura completa en `/v1`. */
  readonly enlace: string;
}

export interface FotoPublica {
  readonly fecha: string;
  readonly reducida: string;
  readonly completa: string;
}

export interface AnimoEntrada {
  /** Opiniones válidas de la ventana. */
  readonly base: number;
  readonly promedio: number | null;
  readonly distribucion: readonly number[] | null;
}

export interface EntradasPorTipo {
  'captura.aprobada': EntradaBase & { readonly punto: PuntoEvento; readonly foto: FotoPublica };
  'punto.actualizado': EntradaBase & {
    readonly punto: PuntoEvento;
    readonly cambio: 'creado' | 'cambiado' | 'desactivado' | 'reactivado';
    readonly estado: 'activo' | 'inactivo';
  };
  'resumen.semanal': EntradaBase & {
    readonly semana: string;
    readonly desde: string;
    readonly hasta: string;
    readonly animo: AnimoEntrada;
    /** `opinion.minimo_publicar`: con menos opiniones no se publica ninguna cifra (principio V). */
    readonly minimoPublicar: number;
    readonly fotos_aprobadas: number;
    readonly respuestas_publicadas: number;
  };
  'respuesta.publicada': EntradaBase & {
    /** `null` si la respuesta no es de un punto. */
    readonly punto: PuntoEvento | null;
    readonly respuesta: {
      readonly texto: string;
      readonly idioma: 'es' | 'en';
      readonly publicada_en: string;
    };
  };
  'punto.sin_fotos': EntradaBase & {
    readonly punto: PuntoEvento;
    readonly dias_sin_fotos: number;
    readonly ultima_foto_en: string | null;
  };
}

export type EntradaEvento<T extends TipoEvento> = EntradasPorTipo[T];

export interface CuerpoEvento {
  readonly id: string;
  readonly schema_version: 1;
  readonly tipo: TipoEvento;
  readonly creado_en: string;
  readonly cui: string;
  readonly punto: PuntoEvento | null;
  readonly datos: Readonly<Record<string, unknown>>;
  readonly enlace: string;
}

const punto = (p: PuntoEvento): PuntoEvento => ({
  codigo: p.codigo,
  nombre_publico: p.nombre_publico,
});

function datosYPunto(
  tipo: TipoEvento,
  e: EntradasPorTipo[TipoEvento],
): { punto: PuntoEvento | null; datos: Record<string, unknown> } {
  switch (tipo) {
    case 'captura.aprobada': {
      const x = e as EntradasPorTipo['captura.aprobada'];
      return {
        punto: punto(x.punto),
        datos: {
          foto: { fecha: x.foto.fecha, reducida: x.foto.reducida, completa: x.foto.completa },
        },
      };
    }
    case 'punto.actualizado': {
      const x = e as EntradasPorTipo['punto.actualizado'];
      return { punto: punto(x.punto), datos: { cambio: x.cambio, estado: x.estado } };
    }
    case 'resumen.semanal': {
      const x = e as EntradasPorTipo['resumen.semanal'];
      const pocas = x.animo.base < x.minimoPublicar;
      return {
        punto: null,
        datos: {
          semana: x.semana,
          desde: x.desde,
          hasta: x.hasta,
          animo: {
            base: x.animo.base,
            pocas_opiniones: pocas,
            promedio: pocas ? null : x.animo.promedio,
            distribucion: pocas || x.animo.distribucion === null ? null : [...x.animo.distribucion],
          },
          fotos_aprobadas: x.fotos_aprobadas,
          respuestas_publicadas: x.respuestas_publicadas,
        },
      };
    }
    case 'respuesta.publicada': {
      const x = e as EntradasPorTipo['respuesta.publicada'];
      return {
        punto: x.punto ? punto(x.punto) : null,
        datos: {
          respuesta: {
            texto: x.respuesta.texto,
            idioma: x.respuesta.idioma,
            publicada_en: x.respuesta.publicada_en,
          },
        },
      };
    }
    case 'punto.sin_fotos': {
      const x = e as EntradasPorTipo['punto.sin_fotos'];
      return {
        punto: punto(x.punto),
        datos: { dias_sin_fotos: x.dias_sin_fotos, ultima_foto_en: x.ultima_foto_en },
      };
    }
    default:
      throw new Error(`Tipo de evento desconocido: ${String(tipo)}`);
  }
}

export function cuerpoEvento<T extends TipoEvento>(
  tipo: T,
  entrada: EntradaEvento<T>,
): CuerpoEvento {
  const { punto: p, datos } = datosYPunto(tipo, entrada);
  return {
    id: entrada.id,
    schema_version: SCHEMA_VERSION_EVENTOS,
    tipo,
    creado_en: entrada.creadoEn,
    cui: entrada.cui,
    punto: p,
    datos,
    enlace: entrada.enlace,
  };
}
