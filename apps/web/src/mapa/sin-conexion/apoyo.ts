import type { ArchivoOpfs, DirectorioOpfs } from './almacen.js';

/** Doble de OPFS en memoria para las pruebas. */
export function opfsEnMemoria(opciones: { sinCrearEscribible?: boolean } = {}): {
  dir: DirectorioOpfs;
  archivos: Map<string, Uint8Array>;
} {
  const archivos = new Map<string, Uint8Array>();
  const dir: DirectorioOpfs = {
    async *keys() {
      yield* archivos.keys();
    },
    getFileHandle(nombre, op) {
      if (!archivos.has(nombre)) {
        if (!op?.create) return Promise.reject(new DOMException('no existe', 'NotFoundError'));
        archivos.set(nombre, new Uint8Array());
      }
      const h: ArchivoOpfs = {
        getFile: () =>
          Promise.resolve(new File([archivos.get(nombre) as Uint8Array as BlobPart], nombre)),
        ...(opciones.sinCrearEscribible
          ? {}
          : {
              createWritable: () => {
                archivos.set(nombre, new Uint8Array());
                return Promise.resolve({
                  write(datos: Uint8Array) {
                    const previo = archivos.get(nombre) as Uint8Array;
                    const nuevo = new Uint8Array(previo.length + datos.length);
                    nuevo.set(previo);
                    nuevo.set(datos, previo.length);
                    archivos.set(nombre, nuevo);
                    return Promise.resolve();
                  },
                  close: () => Promise.resolve(),
                  abort: () => Promise.resolve(),
                });
              },
            }),
      };
      return Promise.resolve(h);
    },
    removeEntry(nombre) {
      if (!archivos.delete(nombre))
        return Promise.reject(new DOMException('no existe', 'NotFoundError'));
      return Promise.resolve();
    },
  };
  return { dir, archivos };
}

/** Respuesta con cuerpo en trozos y cabeceras a elegir. */
export function respuestaEnTrozos(
  trozos: Uint8Array[],
  cabeceras: Record<string, string> = {},
  estado = 200,
): Response {
  const cuerpo = new ReadableStream<Uint8Array>({
    start(c) {
      for (const t of trozos) c.enqueue(t);
      c.close();
    },
  });
  return new Response(cuerpo, { status: estado, headers: cabeceras });
}
