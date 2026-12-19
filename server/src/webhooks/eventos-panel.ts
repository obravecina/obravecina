import { randomUUID } from 'node:crypto';
import { cuerpoEvento } from '@obravecina/domain';
import type {
  ColaDeEnvios,
  EventoHecho,
  RepositorioEventosHechos,
  RepositorioPaginaPublica,
  VersionReducida,
} from '@obravecina/ports';

/**
 * Los eventos que deja el panel (008 FR-009, FR-014; D-110): arma el cuerpo de cada uno con el
 * dominio (`cuerpoEvento`, solo datos públicos) y avisa a la cola cuando el hecho ya está
 * confirmado. Un fallo de la cola nunca cambia la respuesta del panel: el envío queda pendiente
 * y el cron lo reintenta.
 */

const sinBarra = (origen: string) => origen.replace(/\/+$/, '');

/** `23514`: el disparador del máximo de puntos activos de la obra (`obra_en_maximo`). */
export const CHECK_VIOLATION = '23514';

export const esErrorDeCodigo = (error: unknown, codigo: string): boolean =>
  typeof error === 'object' &&
  error !== null &&
  'codigo' in error &&
  (error as { codigo?: unknown }).codigo === codigo;

/** El CUI de una obra, de la instantánea pública; `undefined` si no hay o falla. */
export async function cuiDeObra(
  paginaPublica: Pick<RepositorioPaginaPublica, 'entradaInstantanea'> | undefined,
  obraId: string,
): Promise<string | undefined> {
  if (!paginaPublica) return undefined;
  try {
    return (await paginaPublica.entradaInstantanea(obraId))?.obra.cui;
  } catch {
    return undefined;
  }
}

export function eventoCapturaAprobada(datos: {
  readonly municipalidadId: string;
  readonly capturaId: string;
  readonly cui: string;
  readonly origen: string;
  readonly punto: { readonly codigo: string; readonly nombrePublico: string };
  readonly capturadaEn: Date;
  readonly version: VersionReducida;
  readonly ahora: Date;
}): EventoHecho {
  const base = sinBarra(datos.origen);
  const imagen = (ancho: number | undefined) =>
    `${base}/api/v1/publica/imagenes/${datos.version.clave}-${ancho ?? 0}.webp`;
  const [reducida, completa] = datos.version.anchos;
  const cuerpo = cuerpoEvento('captura.aprobada', {
    id: randomUUID(),
    creadoEn: datos.ahora.toISOString(),
    cui: datos.cui,
    enlace: `${base}/api/v1/obras/${encodeURIComponent(datos.cui)}/puntos/${datos.punto.codigo}/time-lapse`,
    punto: { codigo: datos.punto.codigo, nombre_publico: datos.punto.nombrePublico },
    foto: {
      fecha: datos.capturadaEn.toISOString(),
      reducida: imagen(reducida),
      completa: imagen(completa),
    },
  });
  return {
    municipalidadId: datos.municipalidadId,
    clave: `captura:${datos.capturaId}:aprobada`,
    cuerpo: { ...cuerpo },
  };
}

export function eventoPuntoActualizado(datos: {
  readonly municipalidadId: string;
  readonly puntoId: string;
  readonly cui: string;
  readonly origen: string;
  readonly punto: { readonly codigo: string; readonly nombrePublico: string };
  readonly cambio: 'creado' | 'cambiado' | 'desactivado' | 'reactivado';
  readonly estado: 'activo' | 'inactivo';
  readonly ahora: Date;
}): EventoHecho {
  const base = sinBarra(datos.origen);
  const cuerpo = cuerpoEvento('punto.actualizado', {
    id: randomUUID(),
    creadoEn: datos.ahora.toISOString(),
    cui: datos.cui,
    enlace: `${base}/api/v1/obras/${encodeURIComponent(datos.cui)}/puntos/${datos.punto.codigo}/time-lapse`,
    punto: { codigo: datos.punto.codigo, nombre_publico: datos.punto.nombrePublico },
    cambio: datos.cambio,
    estado: datos.estado,
  });
  return {
    municipalidadId: datos.municipalidadId,
    // La base exige `punto:<id>:v<número>`: la hora del cambio da un número que solo crece.
    clave: `punto:${datos.puntoId}:v${datos.ahora.getTime()}`,
    cuerpo: { ...cuerpo },
  };
}

/** Avisa a la cola de los eventos de esas claves. Nunca lanza ni deja rastro de datos personales. */
export async function avisarEventos(
  hechos: Pick<RepositorioEventosHechos, 'idsDeEventos'> | undefined,
  cola: Pick<ColaDeEnvios, 'avisar'> | undefined,
  claves: readonly string[],
): Promise<void> {
  if (!hechos || !cola || claves.length === 0) return;
  try {
    const ids = await hechos.idsDeEventos(claves);
    if (ids.length > 0) await cola.avisar(ids);
  } catch (error) {
    console.error(
      `No se pudo avisar a la cola de webhooks (${error instanceof Error ? error.name : 'desconocido'}).`,
    );
  }
}
