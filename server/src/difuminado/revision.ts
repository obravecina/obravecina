import { numeroVigente } from '@obravecina/domain';
import { placasBajoMeta, procesarFoto, type ParametrosDifuminado } from '@obravecina/edge-blur';
import type {
  AlmacenFotos,
  Reloj,
  RepositorioCapturas,
  RepositorioDetectores,
  RepositorioPropuestas,
} from '@obravecina/ports';
import { LienzoSharp, rgbaDesdeBytes } from './lienzo-sharp.js';

/**
 * Revisión de una captura en cuarentena (T035; D-38; FR-009 a FR-011 y FR-016).
 * Guarda solo la versión revisada, borra el objeto recibido y marca si el servidor corrigió.
 * Si algo falla, la captura sigue en cuarentena sin `revisadaEn` para que el cron reintente.
 */

export interface DepsRevision {
  readonly capturas: RepositorioCapturas;
  readonly almacen: AlmacenFotos;
  readonly reloj: Reloj;
  readonly detectores?: RepositorioDetectores;
}

function parametrosDifuminado(): ParametrosDifuminado {
  return {
    margenPct: numeroVigente('difuminado.margen_pct'),
    ladoMaxPx: numeroVigente('difuminado.lado_max_px'),
    pesoObjetivoKb: numeroVigente('difuminado.peso_objetivo_kb'),
    umbralCaras: numeroVigente('difuminado.umbral_caras'),
    umbralPlacas: numeroVigente('difuminado.umbral_placas'),
  };
}

function extensionDe(tipo: 'image/webp' | 'image/jpeg'): string {
  return tipo === 'image/jpeg' ? 'jpg' : 'webp';
}

/** Lo que deja la revisión de un objeto recibido: el archivo ya guardado en `revisadas/`. */
interface ObjetoRevisado {
  readonly objeto: string;
  readonly zonasAuto: number;
  readonly versionDetectores: string;
  readonly bajoMeta: boolean;
}

/**
 * Lee el objeto recibido, lo vuelve a difuminar con los detectores del servidor y guarda el
 * resultado en `revisadas/{id}`. Es la misma tubería para las capturas y para las propuestas
 * (005 FR-002). No borra el objeto recibido: quien llama lo hace cuando la base ya guardó.
 */
async function revisarObjeto(
  recibidoEn: string,
  id: string,
  d: Pick<DepsRevision, 'almacen' | 'detectores'>,
): Promise<ObjetoRevisado | undefined> {
  const recibido = await d.almacen.leer(recibidoEn);
  if (!recibido || recibido.byteLength === 0) return undefined;

  let imagen;
  try {
    imagen = await rgbaDesdeBytes(recibido);
  } catch {
    return undefined;
  }

  let detector;
  try {
    // Carga perezosa: el arranque de la API y las e2e no pagan onnxruntime-node.
    const { crearDetectorNode } = await import('./detector-node.js');
    detector = await crearDetectorNode();
  } catch {
    return undefined;
  }

  const vigentes = d.detectores ? await d.detectores.vigentes() : [];
  const bajoMeta = d.detectores
    ? vigentes.some(
        (detectorVigente) => detectorVigente.nombre === 'placas' && detectorVigente.bajoMeta,
      )
    : placasBajoMeta();

  const resultado = await procesarFoto(imagen, {
    detector,
    lienzo: new LienzoSharp(),
    parametros: parametrosDifuminado(),
    placasBajoMeta: bajoMeta,
  });
  if (resultado.estado !== 'ok') return undefined;

  const objeto = `revisadas/${id}.${extensionDe(resultado.tipoMime)}`;
  await d.almacen.guardar(objeto, resultado.archivo, resultado.tipoMime);
  return {
    objeto,
    zonasAuto: resultado.zonasAuto,
    versionDetectores: resultado.versionDetectores,
    bajoMeta,
  };
}

export async function revisarCaptura(id: string, d: DepsRevision): Promise<boolean> {
  const captura = await d.capturas.obtener(id);
  if (!captura || captura.estado !== 'en_cuarentena' || captura.revisadaEn !== undefined) {
    return captura?.estado === 'revisada';
  }

  const revisado = await revisarObjeto(captura.objeto, captura.id, d);
  if (!revisado) return false;
  const { objeto } = revisado;

  const guardada = await d.capturas.guardarRevision(captura.id, {
    objeto,
    zonasServidor: revisado.zonasAuto,
    corregidaEnServidor: revisado.zonasAuto > 0,
    versionDetectoresSrv: revisado.versionDetectores,
    revisadaEn: d.reloj.ahora(),
    placasBajoMeta: revisado.bajoMeta,
  });
  if (!guardada) {
    const ahora = await d.capturas.obtener(captura.id);
    if (ahora?.objeto !== objeto) await d.almacen.borrar(objeto);
    return ahora?.estado === 'revisada';
  }
  if (captura.objeto !== objeto) await d.almacen.borrar(captura.objeto);
  return true;
}

export interface DepsRevisionPropuesta {
  readonly propuestas: RepositorioPropuestas;
  readonly almacen: AlmacenFotos;
  readonly detectores?: RepositorioDetectores;
}

/**
 * Revisión de la foto de una propuesta confirmada (005 FR-002; D-59). Igual que la de una
 * captura: guarda solo la versión revisada y borra la recibida. Si algo falla, la foto sigue en
 * la cuarentena y el cron reintenta.
 */
export async function revisarPropuesta(
  id: string,
  objetoRecibido: string,
  d: DepsRevisionPropuesta,
): Promise<boolean> {
  const revisado = await revisarObjeto(objetoRecibido, id, d);
  if (!revisado) return false;
  const guardada = await d.propuestas.guardarRevision(id, revisado.objeto);
  if (!guardada) {
    await d.almacen.borrar(revisado.objeto);
    return false;
  }
  if (objetoRecibido !== revisado.objeto) await d.almacen.borrar(objetoRecibido);
  return true;
}
