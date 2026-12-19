import type { ModoGuia } from '@obravecina/domain';
import { abrirBd, ALMACEN_COLA_ENVIO } from '../dispositivo/token.js';

/**
 * Cola de envío del teléfono (T053; 001/data-model.md `cola_envio`; FR-012 y FR-018).
 *
 * Guarda la foto ya difuminada con los datos del pedido y la **ubicación de la captura**, que el
 * servidor necesita para validar el radio cuando la foto se envía más tarde. Por el principio I
 * (constitución 3.3.2) esa ubicación no se guarda en ningún otro lugar, y la entrada entera se
 * borra al enviarse (o ser rechazada), al vencer o cuando el vecino la borra. `listar` nunca la
 * devuelve: la pantalla de pendientes no la necesita.
 */

export const ALMACEN_COLA = ALMACEN_COLA_ENVIO;

const HORA_MS = 3_600_000;

export interface UbicacionCaptura {
  readonly lat: number;
  readonly lng: number;
  readonly precisionM: number;
}

/** Opinión guardada en el teléfono hasta que la captura se envía (003/data-model.md). */
export interface OpinionPendiente {
  readonly calificacion: 1 | 2 | 3 | 4 | 5;
  readonly temas: readonly string[];
  readonly comentario?: string;
}

/**
 * Lo que una propuesta de punto lleva además de la foto y la ubicación (005 D-67). La obra va en
 * `puntoCodigo` de la entrada, como CUI.
 */
export interface DatosPropuesta {
  readonly rumbo: number;
  readonly rumboOrigen: 'brujula' | 'mapa';
  readonly inclinacion?: number;
  readonly motivo: string;
}

export interface NuevaEntradaCola {
  readonly puntoCodigo: string;
  readonly capturadaEn: Date;
  readonly modoGuia: ModoGuia;
  readonly capturaManual: boolean;
  readonly foto: Blob;
  /** La marca de 002: sin ella la foto no entra (FR-012). */
  readonly difuminada: boolean;
  readonly ubicacion: UbicacionCaptura;
  readonly zonasAuto?: number;
  readonly zonasVecino?: number;
  readonly versionDetectoresTel?: string;
  readonly placasBajoMeta?: boolean;
  readonly opinion?: OpinionPendiente;
  /** Si la foto ya se confirmó y solo falta enviar la opinión. */
  readonly capturaId?: string;
  /** Solo en una propuesta de punto: `puntoCodigo` es el CUI de la obra. */
  readonly propuesta?: DatosPropuesta;
}

export interface EntradaCola {
  readonly id: string;
  readonly puntoCodigo: string;
  /** ISO 8601. */
  readonly capturadaEn: string;
  /** `capturadaEn` + `captura.envio_pendiente_max_horas` (ISO 8601). */
  readonly venceEn: string;
  readonly modoGuia: ModoGuia;
  readonly capturaManual: boolean;
  readonly difuminada: true;
  readonly foto: Blob;
  readonly ubicacion: UbicacionCaptura;
  readonly intentos: number;
  readonly zonasAuto?: number;
  readonly zonasVecino?: number;
  readonly versionDetectoresTel?: string;
  readonly placasBajoMeta?: boolean;
  readonly opinion?: OpinionPendiente;
  readonly capturaId?: string;
  readonly propuesta?: DatosPropuesta;
}

/** Lo que muestra `/pendientes`: todo menos la ubicación y los datos de la propuesta. */
export type PendienteVisible = Omit<EntradaCola, 'ubicacion' | 'propuesta'> & {
  readonly tipo: 'captura' | 'propuesta';
};

/** Resultado de intentar enviar una entrada: las dos primeras la borran. */
export type ResultadoEnvio = 'enviada' | 'rechazada' | 'reintentar';

export interface ResumenEnvio {
  readonly enviadas: number;
  readonly rechazadas: number;
  readonly pendientes: number;
  readonly vencidas: number;
}

export class ErrorCola extends Error {
  override readonly name = 'ErrorCola';
}

/** Corre `trabajo` sobre el almacén en una transacción y espera a que termine. */
async function conAlmacen<T>(
  fabrica: IDBFactory,
  modo: IDBTransactionMode,
  trabajo: (almacen: IDBObjectStore, fijar: (valor: T) => void) => void,
): Promise<T> {
  const bd = await abrirBd(fabrica);
  try {
    return await new Promise<T>((resolver, rechazar) => {
      const tx = bd.transaction(ALMACEN_COLA, modo);
      let resultado: T | undefined;
      trabajo(tx.objectStore(ALMACEN_COLA), (valor) => (resultado = valor));
      tx.oncomplete = () => resolver(resultado as T);
      tx.onerror = () => rechazar(tx.error);
      tx.onabort = () => rechazar(tx.error);
    });
  } finally {
    bd.close();
  }
}

function todas(fabrica: IDBFactory): Promise<EntradaCola[]> {
  return conAlmacen<EntradaCola[]>(fabrica, 'readonly', (almacen, fijar) => {
    const pedido = almacen.getAll();
    pedido.onsuccess = () => fijar(pedido.result as EntradaCola[]);
  });
}

/** Guarda una foto difuminada para enviarla después. Devuelve su id local. */
export async function encolar(
  nueva: NuevaEntradaCola,
  envioPendienteMaxHoras: number,
  fabrica: IDBFactory = indexedDB,
): Promise<string> {
  if (nueva.difuminada !== true) throw new ErrorCola('La foto no está difuminada (FR-012)');
  const entrada: EntradaCola = {
    id: crypto.randomUUID(),
    puntoCodigo: nueva.puntoCodigo,
    capturadaEn: nueva.capturadaEn.toISOString(),
    venceEn: new Date(nueva.capturadaEn.getTime() + envioPendienteMaxHoras * HORA_MS).toISOString(),
    modoGuia: nueva.modoGuia,
    capturaManual: nueva.capturaManual,
    difuminada: true,
    foto: nueva.foto,
    ubicacion: {
      lat: nueva.ubicacion.lat,
      lng: nueva.ubicacion.lng,
      precisionM: nueva.ubicacion.precisionM,
    },
    intentos: 0,
    ...(nueva.zonasAuto !== undefined && { zonasAuto: nueva.zonasAuto }),
    ...(nueva.zonasVecino !== undefined && { zonasVecino: nueva.zonasVecino }),
    ...(nueva.versionDetectoresTel !== undefined && {
      versionDetectoresTel: nueva.versionDetectoresTel,
    }),
    ...(nueva.placasBajoMeta !== undefined && { placasBajoMeta: nueva.placasBajoMeta }),
    ...(nueva.opinion !== undefined && { opinion: nueva.opinion }),
    ...(nueva.capturaId !== undefined && { capturaId: nueva.capturaId }),
    ...(nueva.propuesta !== undefined && { propuesta: nueva.propuesta }),
  };
  await conAlmacen<undefined>(fabrica, 'readwrite', (almacen) => almacen.add(entrada));
  return entrada.id;
}

/** Una propuesta de punto lista para la cola: foto ya difuminada, ubicación, rumbo y motivo. */
export interface NuevaPropuestaCola {
  readonly cui: string;
  readonly capturadaEn: Date;
  readonly foto: Blob;
  readonly difuminada: boolean;
  readonly ubicacion: UbicacionCaptura;
  readonly propuesta: DatosPropuesta;
}

/**
 * Guarda una propuesta de punto para enviarla cuando haya señal (005 D-67, FR-021). Igual que una
 * captura: la ubicación se va con la entrada, al enviarse, vencer o borrarse (principio I). No usa
 * guía de captura, así que va como `manual`.
 */
export function encolarPropuesta(
  nueva: NuevaPropuestaCola,
  envioPendienteMaxHoras: number,
  fabrica: IDBFactory = indexedDB,
): Promise<string> {
  return encolar(
    {
      puntoCodigo: nueva.cui,
      capturadaEn: nueva.capturadaEn,
      modoGuia: 'manual',
      capturaManual: true,
      foto: nueva.foto,
      difuminada: nueva.difuminada,
      ubicacion: nueva.ubicacion,
      propuesta: nueva.propuesta,
    },
    envioPendienteMaxHoras,
    fabrica,
  );
}

/** Las fotos pendientes, sin su ubicación, de la más antigua a la más nueva. */
export async function listar(fabrica: IDBFactory = indexedDB): Promise<PendienteVisible[]> {
  const entradas = await todas(fabrica);
  return (
    entradas
      // Lista explícita de campos: un campo nuevo con datos del vecino no sale por descuido.
      .map((e): PendienteVisible => ({
        id: e.id,
        puntoCodigo: e.puntoCodigo,
        capturadaEn: e.capturadaEn,
        venceEn: e.venceEn,
        modoGuia: e.modoGuia,
        capturaManual: e.capturaManual,
        difuminada: e.difuminada,
        foto: e.foto,
        intentos: e.intentos,
        tipo: e.propuesta ? 'propuesta' : 'captura',
        ...(e.zonasAuto !== undefined && { zonasAuto: e.zonasAuto }),
        ...(e.zonasVecino !== undefined && { zonasVecino: e.zonasVecino }),
        ...(e.versionDetectoresTel !== undefined && {
          versionDetectoresTel: e.versionDetectoresTel,
        }),
        ...(e.placasBajoMeta !== undefined && { placasBajoMeta: e.placasBajoMeta }),
      }))
      .sort((a, b) => a.capturadaEn.localeCompare(b.capturadaEn))
  );
}

/** El vecino borra una foto pendiente: se va entera, con su ubicación. */
export async function borrar(id: string, fabrica: IDBFactory = indexedDB): Promise<void> {
  await conAlmacen<undefined>(fabrica, 'readwrite', (almacen) => almacen.delete(id));
}

/** Borra las entradas vencidas y dice cuántas, para avisar al vecino (FR-018). */
export async function vencer(ahora: Date, fabrica: IDBFactory = indexedDB): Promise<number> {
  return conAlmacen<number>(fabrica, 'readwrite', (almacen, fijar) => {
    let borradas = 0;
    fijar(0);
    const cursor = almacen.openCursor();
    cursor.onsuccess = () => {
      const c = cursor.result;
      if (!c) return;
      const entrada = c.value as EntradaCola;
      if (new Date(entrada.venceEn).getTime() <= ahora.getTime()) {
        c.delete();
        fijar(++borradas);
      }
      c.continue();
    };
  });
}

async function actualizar(
  id: string,
  cambio: (entrada: EntradaCola) => EntradaCola,
  fabrica: IDBFactory,
): Promise<void> {
  await conAlmacen<undefined>(fabrica, 'readwrite', (almacen) => {
    const pedido = almacen.get(id);
    pedido.onsuccess = () => {
      const entrada = pedido.result as EntradaCola | undefined;
      if (entrada) almacen.put(cambio(entrada));
    };
  });
}

/** Guarda la opinión en la foto pendiente para enviarla cuando vuelva la conexión. */
export async function guardarOpinion(
  id: string,
  opinion: OpinionPendiente,
  fabrica: IDBFactory = indexedDB,
): Promise<void> {
  await actualizar(id, (entrada) => ({ ...entrada, opinion }), fabrica);
}

/** La foto ya quedó confirmada: un reintento solo envía la opinión. */
export async function anotarCaptura(
  id: string,
  capturaId: string,
  fabrica: IDBFactory = indexedDB,
): Promise<void> {
  await actualizar(id, (entrada) => ({ ...entrada, capturaId }), fabrica);
}

async function sumarIntento(id: string, fabrica: IDBFactory): Promise<void> {
  await conAlmacen<undefined>(fabrica, 'readwrite', (almacen) => {
    const pedido = almacen.get(id);
    pedido.onsuccess = () => {
      const entrada = pedido.result as EntradaCola | undefined;
      if (entrada) almacen.put({ ...entrada, intentos: entrada.intentos + 1 });
    };
  });
}

let enCurso: Promise<ResumenEnvio> | undefined;

/**
 * Borra lo vencido y trata de enviar el resto, una por una. Si ya hay una corrida en curso,
 * devuelve esa: dos disparos a la vez (`online` y abrir la app) no envían dos veces.
 */
export function enviarPendientes(
  enviar: (entrada: EntradaCola) => Promise<ResultadoEnvio>,
  ahora: Date,
  fabrica: IDBFactory = indexedDB,
): Promise<ResumenEnvio> {
  enCurso ??= (async () => {
    const vencidas = await vencer(ahora, fabrica);
    let enviadas = 0;
    let rechazadas = 0;
    let pendientes = 0;
    for (const entrada of await todas(fabrica)) {
      let resultado: ResultadoEnvio;
      try {
        resultado = await enviar(entrada);
      } catch {
        resultado = 'reintentar';
      }
      if (resultado === 'reintentar') {
        await sumarIntento(entrada.id, fabrica);
        pendientes++;
        continue;
      }
      await borrar(entrada.id, fabrica);
      if (resultado === 'enviada') enviadas++;
      else rechazadas++;
    }
    return { enviadas, rechazadas, pendientes, vencidas };
  })().finally(() => {
    enCurso = undefined;
  });
  return enCurso;
}

export interface OpcionesReintento {
  readonly ventana?: EventTarget;
  readonly fabrica?: IDBFactory;
  readonly ahora?: () => Date;
}

/** Envía lo pendiente cada vez que vuelve la conexión. Devuelve la función que deja de escuchar. */
export function reintentarAlVolverLaConexion(
  enviar: (entrada: EntradaCola) => Promise<ResultadoEnvio>,
  { ventana = window, fabrica = indexedDB, ahora = () => new Date() }: OpcionesReintento = {},
): () => void {
  const alVolver = () => {
    void enviarPendientes(enviar, ahora(), fabrica);
  };
  ventana.addEventListener('online', alVolver);
  return () => ventana.removeEventListener('online', alVolver);
}

/** Etiqueta de Background Sync de la cola (research.md D-24). */
export const ETIQUETA_SYNC = 'cola-envio';

/** Pide al navegador que envíe la cola cuando vuelva la señal, aunque la app esté cerrada. */
export function pedirEnvioEnSegundoPlano(
  sw: ServiceWorkerContainer | undefined = globalThis.navigator?.serviceWorker,
): void {
  // Safari no tiene Background Sync (D-24): ahí bastan `online` y abrir la app.
  void sw?.ready
    .then((r) =>
      (r as { sync?: { register(etiqueta: string): Promise<void> } }).sync?.register(ETIQUETA_SYNC),
    )
    .catch(() => undefined);
}

/**
 * Lo que corre el service worker con Background Sync. Si algo venció, no hace nada: la app lo
 * borra al abrirse y avisa al vecino (FR-018), cosa que el service worker no puede. Lanza si queda
 * algo por enviar, para que el navegador vuelva a intentarlo.
 */
export async function enviarEnSegundoPlano(
  enviar: (entrada: EntradaCola) => Promise<ResultadoEnvio>,
  ahora: Date,
  fabrica: IDBFactory = indexedDB,
): Promise<void> {
  const entradas = await listar(fabrica);
  if (entradas.some((e) => new Date(e.venceEn).getTime() <= ahora.getTime())) return;
  const { pendientes } = await enviarPendientes(enviar, ahora, fabrica);
  if (pendientes > 0) throw new ErrorCola(`Quedan ${pendientes} fotos por enviar`);
}
