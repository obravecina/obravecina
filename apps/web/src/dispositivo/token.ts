import { aBase64Url, esTokenDispositivo } from '@obravecina/domain';

/**
 * Token del dispositivo (001/data-model.md, teléfono, almacén `dispositivo`; research.md D-07;
 * T030). Son 256 bits al azar en base64url, generados una sola vez y guardados en IndexedDB. El
 * teléfono lo manda solo para derivar el id anónimo del día (FR-017); el servidor no lo guarda.
 * Se pierde si el vecino borra los datos de la app, y entonces el teléfono recibe uno nuevo.
 */

export const NOMBRE_BD = 'obravecina';
/**
 * Sube cuando otra tarea agregue almacenes. 2: `cola_envio`. 3: `pendientes_difuminar`.
 * 4: `mis_propuestas` (005).
 */
const VERSION_BD = 5;
export const ALMACEN_DISPOSITIVO = 'dispositivo';
/** 001/data-model.md, teléfono: la cola de envío (T053), con la clave en `id`. */
export const ALMACEN_COLA_ENVIO = 'cola_envio';
/** 002/data-model.md, teléfono: fotos que todavía no se pudieron difuminar (T026). */
export const ALMACEN_PENDIENTES_DIFUMINAR = 'pendientes_difuminar';
/** 005/data-model.md, teléfono: las propuestas de punto que envió la vecina (sin el token). */
export const ALMACEN_MIS_PROPUESTAS = 'mis_propuestas';
/** 006/data-model.md, teléfono: los códigos de caso de este teléfono (nunca el token). */
export const ALMACEN_MIS_CASOS = 'mis_casos';
export const CLAVE_TOKEN = 'tokenDispositivo';
const BYTES_TOKEN = 32;

/** Abre la base de la app y crea los almacenes que falten. */
export function abrirBd(fabrica: IDBFactory = indexedDB): Promise<IDBDatabase> {
  return new Promise((resolver, rechazar) => {
    const pedido = fabrica.open(NOMBRE_BD, VERSION_BD);
    pedido.onupgradeneeded = () => {
      const bd = pedido.result;
      if (!bd.objectStoreNames.contains(ALMACEN_DISPOSITIVO)) {
        bd.createObjectStore(ALMACEN_DISPOSITIVO);
      }
      if (!bd.objectStoreNames.contains(ALMACEN_COLA_ENVIO)) {
        bd.createObjectStore(ALMACEN_COLA_ENVIO, { keyPath: 'id' });
      }
      if (!bd.objectStoreNames.contains(ALMACEN_PENDIENTES_DIFUMINAR)) {
        bd.createObjectStore(ALMACEN_PENDIENTES_DIFUMINAR, { keyPath: 'id' });
      }
      if (!bd.objectStoreNames.contains(ALMACEN_MIS_PROPUESTAS)) {
        bd.createObjectStore(ALMACEN_MIS_PROPUESTAS, { keyPath: 'id' });
      }
      if (!bd.objectStoreNames.contains(ALMACEN_MIS_CASOS)) {
        bd.createObjectStore(ALMACEN_MIS_CASOS, { keyPath: 'id' });
      }
    };
    pedido.onsuccess = () => resolver(pedido.result);
    pedido.onerror = () => rechazar(pedido.error);
  });
}

function nuevoToken(): string {
  return aBase64Url(crypto.getRandomValues(new Uint8Array(BYTES_TOKEN)));
}

/**
 * Devuelve el token del teléfono y lo crea si no existe. Lee y escribe en una sola transacción
 * `readwrite`: dos pestañas que piden a la vez reciben el mismo.
 */
export async function tokenDispositivo(fabrica: IDBFactory = indexedDB): Promise<string> {
  const bd = await abrirBd(fabrica);
  try {
    return await new Promise<string>((resolver, rechazar) => {
      const tx = bd.transaction(ALMACEN_DISPOSITIVO, 'readwrite');
      const almacen = tx.objectStore(ALMACEN_DISPOSITIVO);
      let token = '';
      const lectura = almacen.get(CLAVE_TOKEN);
      lectura.onsuccess = () => {
        const guardado: unknown = lectura.result;
        if (typeof guardado === 'string' && esTokenDispositivo(guardado)) {
          token = guardado;
          return;
        }
        token = nuevoToken();
        almacen.put(token, CLAVE_TOKEN);
      };
      tx.oncomplete = () => resolver(token);
      tx.onerror = () => rechazar(tx.error);
      tx.onabort = () => rechazar(tx.error);
    });
  } finally {
    bd.close();
  }
}
