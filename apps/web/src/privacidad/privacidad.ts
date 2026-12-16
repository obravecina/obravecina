import { ALMACEN_DISPOSITIVO, abrirBd } from '../dispositivo/token.js';
import { en } from '../i18n/en.js';
import { es } from '../i18n/es.js';

/**
 * Aviso de privacidad versionado (research.md D-26, FR-019): la versión es el SHA-256 de todas las
 * claves `privacidad` (título y puntos del aviso, y la página) en es y en, calculado en el teléfono; la aceptación se guarda solo en el teléfono. Si el texto cambia, cambia la
 * versión y el aviso vuelve a mostrarse.
 */
export const CLAVE_ACEPTACION = 'privacidadAceptada';

let version: Promise<string> | undefined;

export function versionAviso(): Promise<string> {
  version ??= crypto.subtle
    .digest('SHA-256', new TextEncoder().encode(JSON.stringify([es.privacidad, en.privacidad])))
    .then((h) => Array.from(new Uint8Array(h), (b) => b.toString(16).padStart(2, '0')).join(''));
  return version;
}

async function conDispositivo<T>(
  modo: IDBTransactionMode,
  operar: (almacen: IDBObjectStore) => IDBRequest,
  fabrica: IDBFactory,
): Promise<T> {
  const bd = await abrirBd(fabrica);
  try {
    return await new Promise<T>((resolver, rechazar) => {
      const pedido = operar(
        bd.transaction(ALMACEN_DISPOSITIVO, modo).objectStore(ALMACEN_DISPOSITIVO),
      );
      pedido.onsuccess = () => resolver(pedido.result as T);
      pedido.onerror = () => rechazar(pedido.error);
    });
  } finally {
    bd.close();
  }
}

export async function avisoAceptado(fabrica: IDBFactory = indexedDB): Promise<boolean> {
  const guardada = await conDispositivo<unknown>(
    'readonly',
    (a) => a.get(CLAVE_ACEPTACION),
    fabrica,
  );
  return guardada === (await versionAviso());
}

export async function aceptarAviso(fabrica: IDBFactory = indexedDB): Promise<void> {
  const v = await versionAviso();
  await conDispositivo('readwrite', (a) => a.put(v, CLAVE_ACEPTACION), fabrica);
}
