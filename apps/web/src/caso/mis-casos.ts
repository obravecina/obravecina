import { abrirBd, ALMACEN_DISPOSITIVO, ALMACEN_MIS_CASOS } from '../dispositivo/token.js';

/**
 * «Mis casos» del teléfono (006 data-model.md, teléfono; FR-002, FR-003). Guarda el código, la obra
 * y el último estado conocido, solo en IndexedDB. Nunca guarda el token del dispositivo ni el texto
 * de la pregunta, y el código nunca va en una URL: se consulta por el cuerpo de un solo `POST`.
 */

export type EstadoCasoVecino =
  'en_revision' | 'atencion_personal' | 'respondido' | 'cerrado' | 'archivado' | 'no_encontrado';

export interface MiCaso {
  readonly id: string;
  /** `XXXX-XXXX-XXXX`. */
  readonly codigo: string;
  /** CUI público de la obra. */
  readonly cui: string;
  /** ISO 8601 del envío. */
  readonly enviadoEn: string;
  readonly estado?: EstadoCasoVecino;
  /** ISO 8601 de la última actualización conocida. */
  readonly ultimaActualizacionEn?: string;
  /** `true` si el servidor lo da por vencido: «Tu caso sigue en revisión» (FR-029). */
  readonly vencido?: boolean;
}

export interface RespuestaVista {
  readonly id: string;
  readonly texto: string;
  readonly idioma: 'es' | 'en';
  readonly aprobadaEn: string;
  readonly puedeReaccionar: boolean;
}

/** Lo que devuelve `POST /v1/casos/estado` por cada código. */
export interface CasoConsultado {
  readonly estado: EstadoCasoVecino;
  readonly pregunta?: string;
  readonly obraCui?: string;
  readonly respuesta?: RespuestaVista;
  readonly vencido?: boolean;
  readonly ultimaActualizacionEn?: string;
  readonly canalGeneral?: {
    readonly nombreEs: string;
    readonly nombreEn: string;
    readonly telefono: string | null;
    readonly enlace: string | null;
  };
}

export interface FichaGuardada {
  readonly queSeConstruye: string;
  readonly ejecutor: string;
  readonly monto: number;
  readonly moneda: string;
  readonly plazoInicio: string;
  readonly plazoFin: string;
  readonly avancePct: number;
  readonly fuente: string;
  readonly datosAl: string;
}

async function conAlmacen<T>(
  fabrica: IDBFactory,
  nombre: string,
  modo: IDBTransactionMode,
  trabajo: (almacen: IDBObjectStore, fijar: (valor: T) => void) => void,
): Promise<T> {
  const bd = await abrirBd(fabrica);
  try {
    return await new Promise<T>((resolver, rechazar) => {
      const tx = bd.transaction(nombre, modo);
      let resultado: T | undefined;
      trabajo(tx.objectStore(nombre), (valor) => (resultado = valor));
      tx.oncomplete = () => resolver(resultado as T);
      tx.onerror = () => rechazar(tx.error);
      tx.onabort = () => rechazar(tx.error);
    });
  } finally {
    bd.close();
  }
}

export async function guardarMiCaso(
  caso: Omit<MiCaso, 'id'>,
  fabrica: IDBFactory = indexedDB,
): Promise<string> {
  const id = crypto.randomUUID();
  await conAlmacen<undefined>(fabrica, ALMACEN_MIS_CASOS, 'readwrite', (a) =>
    a.add({ ...caso, id }),
  );
  return id;
}

/** Del más nuevo al más viejo. */
export async function listarMisCasos(fabrica: IDBFactory = indexedDB): Promise<readonly MiCaso[]> {
  const todos = await conAlmacen<MiCaso[]>(fabrica, ALMACEN_MIS_CASOS, 'readonly', (a, fijar) => {
    const pedido = a.getAll();
    pedido.onsuccess = () => fijar(pedido.result as MiCaso[]);
  });
  return todos.sort((x, y) => y.enviadoEn.localeCompare(x.enviadoEn));
}

/** «Quitar de la lista»: solo borra el recuerdo del teléfono, no el caso. */
export async function quitarMiCaso(id: string, fabrica: IDBFactory = indexedDB): Promise<void> {
  await conAlmacen<undefined>(fabrica, ALMACEN_MIS_CASOS, 'readwrite', (a) => {
    a.delete(id);
  });
}

async function actualizarMiCaso(
  id: string,
  cambio: Partial<Omit<MiCaso, 'id'>>,
  fabrica: IDBFactory,
): Promise<void> {
  await conAlmacen<undefined>(fabrica, ALMACEN_MIS_CASOS, 'readwrite', (a) => {
    const pedido = a.get(id);
    pedido.onsuccess = () => {
      const actual = pedido.result as MiCaso | undefined;
      if (actual) a.put({ ...actual, ...cambio });
    };
  });
}

/**
 * Consulta hasta 20 códigos en un solo pedido; el código va en el cuerpo, no en la URL (FR-003).
 * `undefined` si no hay conexión o el servidor no respondió bien.
 */
export async function consultarCasos(
  codigos: readonly string[],
  ejecutar: typeof fetch = fetch,
): Promise<readonly CasoConsultado[] | undefined> {
  if (codigos.length === 0) return [];
  try {
    const r = await ejecutar('/api/v1/casos/estado', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ codigos: codigos.slice(0, 20) }),
    });
    if (!r.ok) return undefined;
    const cuerpo = (await r.json()) as CasoConsultado[];
    return Array.isArray(cuerpo) && cuerpo.length === Math.min(codigos.length, 20)
      ? cuerpo
      : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Pide el estado de todos los casos en un solo pedido y guarda el último estado conocido. Sin
 * conexión devuelve lo que ya había, y `actualizado: false`.
 */
export async function refrescarMisCasos(
  fabrica: IDBFactory = indexedDB,
  ejecutar: typeof fetch = fetch,
): Promise<{ readonly lista: readonly MiCaso[]; readonly actualizado: boolean }> {
  const lista = await listarMisCasos(fabrica);
  const consultables = lista.slice(0, 20);
  if (consultables.length === 0) return { lista, actualizado: true };
  const estados = await consultarCasos(
    consultables.map((c) => c.codigo),
    ejecutar,
  );
  if (!estados) return { lista, actualizado: false };
  for (const [i, c] of consultables.entries()) {
    const e = estados[i];
    if (!e) continue;
    await actualizarMiCaso(
      c.id,
      {
        estado: e.estado,
        ...(e.vencido !== undefined && { vencido: e.vencido }),
        ...(e.ultimaActualizacionEn && { ultimaActualizacionEn: e.ultimaActualizacionEn }),
      },
      fabrica,
    );
  }
  return { lista: await listarMisCasos(fabrica), actualizado: true };
}

const claveFicha = (cui: string) => `ficha-caso:${cui}`;

/** La última ficha oficial vista de una obra, para mostrarla sin conexión (FR-004, M4). */
export async function guardarFichaCaso(
  cui: string,
  ficha: FichaGuardada,
  fabrica: IDBFactory = indexedDB,
): Promise<void> {
  await conAlmacen<undefined>(fabrica, ALMACEN_DISPOSITIVO, 'readwrite', (a) => {
    a.put(ficha, claveFicha(cui));
  });
}

export async function leerFichaCaso(
  cui: string,
  fabrica: IDBFactory = indexedDB,
): Promise<FichaGuardada | undefined> {
  return conAlmacen<FichaGuardada | undefined>(
    fabrica,
    ALMACEN_DISPOSITIVO,
    'readonly',
    (a, fijar) => {
      const pedido = a.get(claveFicha(cui));
      pedido.onsuccess = () => fijar(pedido.result as FichaGuardada | undefined);
    },
  );
}
