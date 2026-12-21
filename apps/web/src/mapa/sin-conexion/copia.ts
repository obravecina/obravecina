import { PMTiles, type Protocol } from 'pmtiles';
import { FuenteBlob } from './fuente.js';

/**
 * Pone la copia guardada como fuente de `url` en el `Protocol`. `Protocol.add` indexa por
 * `getKey()` y reemplaza lo que hubiera (incluida la lectura remota ya creada de forma perezosa).
 */
export function usarCopiaLocal(protocolo: Protocol, url: string, blob: Blob): void {
  protocolo.add(new PMTiles(new FuenteBlob(url, blob)));
}

/**
 * Quita la copia local de `url`. `Protocol` no tiene `remove`, pero guarda sus archivos en el mapa
 * público `tiles`: sin la entrada, el siguiente pedido de teselas crea de nuevo la lectura remota
 * por rangos. Hay que llamarla antes de recargar el mapa, o este seguiría leyendo el `Blob` borrado.
 */
export function quitarCopiaLocal(protocolo: Protocol, url: string): void {
  protocolo.tiles.delete(url);
}
