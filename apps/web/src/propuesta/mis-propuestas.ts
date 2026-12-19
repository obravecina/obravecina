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
  /** Punto que salió de la propuesta, para el enlace `/p/:codigo` (público, FR-010). */
  readonly puntoCodigo?: string;
  readonly puntoNombre?: string;
}

/** Lo único que devuelve `POST /v1/propuestas/estado` (FR-010, FR-025). */
export interface EstadoConsultado {
  readonly estado: EstadoConocido;
  readonly motivoRechazo?: string;
  readonly punto?: { readonly codigo: string; readonly nombrePublico: string };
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

/**
 * Consulta el estado de hasta 20 códigos en un solo pedido; el código va en el cuerpo, no en la
 * URL (D-62). `undefined` si no hay conexión o el servidor no respondió bien.
 */
export async function consultarEstados(
  codigos: readonly string[],
  ejecutar: typeof fetch = fetch,
): Promise<readonly EstadoConsultado[] | undefined> {
  if (codigos.length === 0) return [];
  try {
    const r = await ejecutar('/api/v1/propuestas/estado', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ codigos: codigos.slice(0, 20) }),
    });
    if (!r.ok) return undefined;
    const cuerpo = (await r.json()) as EstadoConsultado[];
    return Array.isArray(cuerpo) && cuerpo.length === Math.min(codigos.length, 20)
      ? cuerpo
      : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Pide el estado de todas las propuestas con código en un solo pedido y guarda el último estado
 * conocido. Sin conexión devuelve lo que ya había, y `actualizado: false`.
 */
export async function refrescarMisPropuestas(
  fabrica: IDBFactory = indexedDB,
  ejecutar: typeof fetch = fetch,
): Promise<{ readonly lista: readonly MiPropuesta[]; readonly actualizado: boolean }> {
  const lista = await listarMisPropuestas(fabrica);
  const conCodigo = lista.filter((p) => p.codigo !== undefined).slice(0, 20);
  if (conCodigo.length === 0) return { lista, actualizado: true };
  const estados = await consultarEstados(
    conCodigo.map((p) => p.codigo as string),
    ejecutar,
  );
  if (!estados) return { lista, actualizado: false };
  for (const [i, p] of conCodigo.entries()) {
    const e = estados[i];
    if (!e) continue;
    await actualizarMiPropuesta(
      p.id,
      {
        estado: e.estado,
        ...(e.motivoRechazo && { motivoRechazo: e.motivoRechazo }),
        ...(e.punto && { puntoCodigo: e.punto.codigo, puntoNombre: e.punto.nombrePublico }),
      },
      fabrica,
    );
  }
  return { lista: await listarMisPropuestas(fabrica), actualizado: true };
}
