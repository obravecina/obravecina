import { zonaHorariaDe } from '@obravecina/domain/paises';

/** Lo que devuelve `GET /api/v1/publica/obras/{cui}` (contracts/publica.openapi.yaml). */

export interface ResultadoWeb {
  /** `ultimas_{n}_semanas`: el número de semanas sale del catálogo, nunca de un literal. */
  readonly ventana: string;
  readonly base: number;
  readonly pocasOpiniones: boolean;
  readonly promedio: number | null;
  readonly distribucion: readonly number[] | null;
  readonly temasTop: readonly { readonly tema: string; readonly cantidad: number }[] | null;
}

export interface TextoWeb {
  readonly texto: string;
  readonly idioma: 'es' | 'en';
  readonly etiqueta: 'traduccion_aprobada' | 'publicado_en_espanol' | null;
}

export interface RespuestaWeb {
  readonly id: string;
  readonly publicadaEn: string;
  readonly texto: TextoWeb;
}

export interface PreguntaFrecuenteWeb {
  readonly id: string;
  readonly pregunta: TextoWeb;
  readonly respuesta: TextoWeb;
}

export interface MetaWeb {
  readonly tipo: 'racha_semanas' | 'puntos_con_foto_semana' | 'respuestas_publicadas';
  readonly valor: number;
  readonly total?: number;
}

export const locale = (idioma: string) => (idioma.startsWith('es') ? 'es-PE' : 'en');

/** Fecha y hora en la zona horaria del perfil del país (`America/Lima` para Perú). */
export function fechaLima(
  iso: string,
  idioma: string,
  conHora = false,
  zonaHoraria: string = zonaHorariaDe(),
): string {
  const fecha = new Date(iso);
  if (Number.isNaN(fecha.getTime())) return iso;
  return new Intl.DateTimeFormat(locale(idioma), {
    dateStyle: 'long',
    ...(conHora && { timeStyle: 'short' }),
    timeZone: zonaHoraria,
  }).format(fecha);
}
