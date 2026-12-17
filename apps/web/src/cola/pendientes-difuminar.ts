import type { ModoGuia, PosicionMedida } from '@obravecina/domain';
import { abrirBd, ALMACEN_PENDIENTES_DIFUMINAR } from '../dispositivo/token.js';

/**
 * Fotos que no se pudieron difuminar (T026; FR-007; data-model.md, teléfono).
 * El original vive en OPFS `pendientes/<id>`, nunca en la galería ni en `cola_envio`.
 * Se reintenta cuando los modelos vuelven y se borra al cumplir
 * `difuminado.pendiente_max_horas`.
 */

export const ALMACEN_PENDIENTES = ALMACEN_PENDIENTES_DIFUMINAR;

const HORA_MS = 3_600_000;

export interface ArchivoOpfs {
  getFile(): Promise<File>;
  createWritable(): Promise<{
    write(dato: BufferSource | Blob): Promise<void>;
    close(): Promise<void>;
  }>;
}

export interface AlmacenOpfs {
  getDirectoryHandle(nombre: string, opciones?: { create?: boolean }): Promise<AlmacenOpfs>;
  getFileHandle(nombre: string, opciones?: { create?: boolean }): Promise<ArchivoOpfs>;
  removeEntry(nombre: string): Promise<void>;
}

export interface NuevaPendiente {
  readonly puntoCodigo: string;
  readonly capturadaEn: Date;
  readonly foto: Blob;
  readonly ultimoError?: string;
  readonly modoGuia?: ModoGuia;
  readonly capturaManual?: boolean;
  readonly ubicacion?: PosicionMedida;
}

export interface RegistroPendiente {
  readonly id: string;
  readonly punto_codigo: string;
  readonly capturada_en: string;
  readonly intentos: number;
  readonly ultimo_error?: string;
  readonly modo_guia?: ModoGuia;
  readonly captura_manual?: boolean;
  readonly ubicacion?: PosicionMedida;
}

export interface OpcionesPendientes {
  readonly fabrica?: IDBFactory;
  readonly opfs?: AlmacenOpfs;
  readonly ahora?: Date;
}

export interface FotoDifuminada {
  readonly id: string;
  readonly foto: Blob;
  readonly original: Blob;
  readonly puntoCodigo: string;
  readonly capturadaEn: string;
  readonly modoGuia?: ModoGuia;
  readonly capturaManual?: boolean;
  readonly ubicacion?: PosicionMedida;
  readonly zonasAuto: number;
  readonly zonasVecino: number;
  readonly versionDetectoresTel: string;
}

export interface ResultadoReintento {
  readonly difuminadas: FotoDifuminada[];
  readonly siguen: number;
}

export interface ResultadoVencimiento {
  readonly borradas: number;
  readonly aviso: boolean;
}

export type ProcesarPendiente = (foto: Blob) => Promise<{
  readonly foto: Blob;
  readonly zonasAuto: number;
  readonly zonasVecino: number;
  readonly versionDetectoresTel: string;
}>;

async function raizOpfs(opfs?: AlmacenOpfs): Promise<AlmacenOpfs> {
  if (opfs) return opfs;
  return (await navigator.storage.getDirectory()) as unknown as AlmacenOpfs;
}

async function carpetaPendientes(opfs: AlmacenOpfs): Promise<AlmacenOpfs> {
  return opfs.getDirectoryHandle('pendientes', { create: true });
}

async function conAlmacen<T>(
  fabrica: IDBFactory,
  modo: IDBTransactionMode,
  trabajo: (almacen: IDBObjectStore, fijar: (valor: T) => void) => void,
): Promise<T> {
  const bd = await abrirBd(fabrica);
  try {
    return await new Promise<T>((resolver, rechazar) => {
      const tx = bd.transaction(ALMACEN_PENDIENTES, modo);
      let resultado: T | undefined;
      trabajo(tx.objectStore(ALMACEN_PENDIENTES), (valor) => (resultado = valor));
      tx.oncomplete = () => resolver(resultado as T);
      tx.onerror = () => rechazar(tx.error);
      tx.onabort = () => rechazar(tx.error);
    });
  } finally {
    bd.close();
  }
}

function todas(fabrica: IDBFactory): Promise<RegistroPendiente[]> {
  return conAlmacen<RegistroPendiente[]>(fabrica, 'readonly', (almacen, fijar) => {
    const pedido = almacen.getAll();
    pedido.onsuccess = () => fijar(pedido.result as RegistroPendiente[]);
  });
}

async function escribirFoto(carpeta: AlmacenOpfs, id: string, foto: Blob): Promise<void> {
  const archivo = await carpeta.getFileHandle(id, { create: true });
  const escritura = await archivo.createWritable();
  await escritura.write(foto);
  await escritura.close();
}

async function leerFoto(carpeta: AlmacenOpfs, id: string): Promise<Blob> {
  const archivo = await carpeta.getFileHandle(id);
  return archivo.getFile();
}

async function borrarFoto(carpeta: AlmacenOpfs, id: string): Promise<void> {
  try {
    await carpeta.removeEntry(id);
  } catch {
    // Ya no estaba: el registro y el archivo se borran juntos, y un segundo borrado es inocuo.
  }
}

/** Guarda el original en OPFS y el registro en IndexedDB. No toca `cola_envio`. */
export async function guardarPendiente(
  nueva: NuevaPendiente,
  { fabrica = indexedDB, opfs }: OpcionesPendientes = {},
): Promise<string> {
  const id = crypto.randomUUID();
  const carpeta = await carpetaPendientes(await raizOpfs(opfs));
  await escribirFoto(carpeta, id, nueva.foto);
  const registro: RegistroPendiente = {
    id,
    punto_codigo: nueva.puntoCodigo,
    capturada_en: nueva.capturadaEn.toISOString(),
    intentos: 0,
    ...(nueva.ultimoError !== undefined && { ultimo_error: nueva.ultimoError }),
    ...(nueva.modoGuia !== undefined && { modo_guia: nueva.modoGuia }),
    ...(nueva.capturaManual !== undefined && { captura_manual: nueva.capturaManual }),
    ...(nueva.ubicacion !== undefined && { ubicacion: nueva.ubicacion }),
  };
  await conAlmacen<undefined>(fabrica, 'readwrite', (almacen) => almacen.add(registro));
  return id;
}

export async function listarPendientes({ fabrica = indexedDB }: OpcionesPendientes = {}): Promise<
  RegistroPendiente[]
> {
  const registros = await todas(fabrica);
  return registros.sort((a, b) => a.capturada_en.localeCompare(b.capturada_en));
}

async function sumarIntento(id: string, fabrica: IDBFactory, error: string): Promise<void> {
  await conAlmacen<undefined>(fabrica, 'readwrite', (almacen) => {
    const pedido = almacen.get(id);
    pedido.onsuccess = () => {
      const actual = pedido.result as RegistroPendiente | undefined;
      if (!actual) return;
      almacen.put({ ...actual, intentos: actual.intentos + 1, ultimo_error: error });
    };
  });
}

async function quitar(id: string, fabrica: IDBFactory, carpeta: AlmacenOpfs): Promise<void> {
  await borrarFoto(carpeta, id);
  await conAlmacen<undefined>(fabrica, 'readwrite', (almacen) => almacen.delete(id));
}

/**
 * Vuelve a difuminar cada foto pendiente. Si el proceso falla, suma un intento y deja
 * el original en OPFS. Si sale bien, borra el original: ya no hace falta sin difuminar.
 */
export async function reintentarPendientes(
  procesar: ProcesarPendiente,
  { fabrica = indexedDB, opfs }: OpcionesPendientes = {},
): Promise<ResultadoReintento> {
  const registros = await todas(fabrica);
  if (registros.length === 0) return { difuminadas: [], siguen: 0 };
  const carpeta = await carpetaPendientes(await raizOpfs(opfs));
  const difuminadas: FotoDifuminada[] = [];
  let siguen = 0;
  for (const registro of registros) {
    let original: Blob;
    try {
      original = await leerFoto(carpeta, registro.id);
    } catch {
      await quitar(registro.id, fabrica, carpeta);
      continue;
    }
    try {
      const resultado = await procesar(original);
      await quitar(registro.id, fabrica, carpeta);
      difuminadas.push({
        id: registro.id,
        foto: resultado.foto,
        original,
        puntoCodigo: registro.punto_codigo,
        capturadaEn: registro.capturada_en,
        zonasAuto: resultado.zonasAuto,
        zonasVecino: resultado.zonasVecino,
        versionDetectoresTel: resultado.versionDetectoresTel,
        ...(registro.modo_guia !== undefined && { modoGuia: registro.modo_guia }),
        ...(registro.captura_manual !== undefined && { capturaManual: registro.captura_manual }),
        ...(registro.ubicacion !== undefined && { ubicacion: registro.ubicacion }),
      });
    } catch (error) {
      const motivo = error instanceof Error ? error.message : 'fallo_deteccion';
      await sumarIntento(registro.id, fabrica, motivo);
      siguen++;
    }
  }
  return { difuminadas, siguen };
}

/** Borra las fotos que cumplieron `difuminado.pendiente_max_horas` y dice si hay que avisar. */
export async function vencerPendientes(
  ahora: Date,
  pendienteMaxHoras: number,
  { fabrica = indexedDB, opfs }: OpcionesPendientes = {},
): Promise<ResultadoVencimiento> {
  const registros = await todas(fabrica);
  if (registros.length === 0) return { borradas: 0, aviso: false };
  const carpeta = await carpetaPendientes(await raizOpfs(opfs));
  const limite = pendienteMaxHoras * HORA_MS;
  let borradas = 0;
  for (const registro of registros) {
    const capturada = new Date(registro.capturada_en).getTime();
    if (ahora.getTime() - capturada >= limite) {
      await quitar(registro.id, fabrica, carpeta);
      borradas++;
    }
  }
  return { borradas, aviso: borradas > 0 };
}
