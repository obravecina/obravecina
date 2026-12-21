import type { RangeResponse, Source } from 'pmtiles';

/**
 * Fuente de `pmtiles` sobre un `Blob` guardado en el teléfono (OPFS o IndexedDB): cada lectura es
 * un `Blob.slice`, sin red. Su clave es la misma URL del estilo (`pmtiles://<url>`), así el
 * `Protocol` la elige en lugar de la lectura remota.
 */
export class FuenteBlob implements Source {
  constructor(
    private readonly url: string,
    private readonly blob: Blob,
  ) {}

  getKey(): string {
    return this.url;
  }

  async getBytes(offset: number, length: number): Promise<RangeResponse> {
    const data = await this.blob.slice(offset, offset + length).arrayBuffer();
    return { data };
  }
}
