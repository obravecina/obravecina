import { abrirBd, ALMACEN_MIS_PROPUESTAS } from '../dispositivo/token.js';

/**
 * «Mis propuestas» del teléfono (005 data-model.md, teléfono; FR-005, FR-021). Guarda el código, la
 * obra y el último estado conocido; o, si el servidor no aceptó la propuesta, la clave del motivo
 * y ningún código. Nunca guarda el token del dispositivo, la foto, el motivo de la vecina ni la
 * ubicación: viven en la cola hasta que se envían.
 */

export type EstadoConocido =
  'en_revision' | 'aprobada' | 'ajustada' | 'fusionada' | 'rechazada' | 'archivada';

export interface MiPropuesta {
  readonly id: string;
  /** CUI público de la obra. */
  readonly cui: string;
  /** ISO 8601 de la hora de captura. */
  readonly enviadaEn: string;
  /** `XXXX-XXXX-XXXX`; ausente si el servidor no la aceptó. */
  readonly codigo?: string;
  readonly estado?: EstadoConocido;
  readonly motivoRechazo?: string;
  /** Código de `errores.propuestas.<codigo>` cuando no fue aceptada al llegar (FR-021). */
  readonly noAceptada?: string;
}

async function conAlmacen<T>(
  fabrica: IDBFactory,
  modo: IDBTransactionMode,
  trabajo: (almacen: IDBObjectStore, fijar: (valor: T) => void) => void,
): Promise<T> {
  const bd = await abrirBd(fabrica);
  try {
    return await new Promise<T>((resolver, rechazar) => {
      const tx = bd.transaction(ALMACEN_MIS_PROPUESTAS, modo);
      let resultado: T | undefined;
      trabajo(tx.objectStore(ALMACEN_MIS_PROPUESTAS), (valor) => (resultado = valor));
      tx.oncomplete = () => resolver(resultado as T);
      tx.onerror = () => rechazar(tx.error);
      tx.onabort = () => rechazar(tx.error);
    });
  } finally {
    bd.close();
  }
}

export async function guardarMiPropuesta(
  propuesta: Omit<MiPropuesta, 'id'>,
  fabrica: IDBFactory = indexedDB,
): Promise<string> {
  const id = crypto.randomUUID();
  await conAlmacen<undefined>(fabrica, 'readwrite', (a) => a.add({ ...propuesta, id }));
  return id;
}

/** De la más nueva a la más vieja. */
export async function listarMisPropuestas(
  fabrica: IDBFactory = indexedDB,
): Promise<readonly MiPropuesta[]> {
  const todas = await conAlmacen<MiPropuesta[]>(fabrica, 'readonly', (a, fijar) => {
    const pedido = a.getAll();
    pedido.onsuccess = () => fijar(pedido.result as MiPropuesta[]);
  });
  return todas.sort((x, y) => y.enviadaEn.localeCompare(x.enviadaEn));
}

export async function actualizarMiPropuesta(
  id: string,
  cambio: Partial<Omit<MiPropuesta, 'id'>>,
  fabrica: IDBFactory = indexedDB,
): Promise<void> {
  await conAlmacen<undefined>(fabrica, 'readwrite', (a) => {
    const pedido = a.get(id);
    pedido.onsuccess = () => {
      const actual = pedido.result as MiPropuesta | undefined;
      if (actual) a.put({ ...actual, ...cambio });
    };
  });
}
