import { openAsBlob } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { validarBbox } from '../../packages/domain/src/mapa-zona.js';

const capas = ['earth', 'landuse', 'water', 'buildings', 'roads', 'places'];

export function validarMetadatos(datos: unknown): void {
  if (
    !datos ||
    typeof datos !== 'object' ||
    !('vector_layers' in datos) ||
    !Array.isArray(datos.vector_layers)
  )
    throw new Error('Falta vector_layers');
  const campos = new Set<string>();
  for (const nombre of capas) {
    const capa = datos.vector_layers.find((c) => c?.id === nombre);
    if (!capa) throw new Error('Falta la capa ' + nombre);
    for (const campo of Object.keys(capa.fields ?? {})) campos.add(campo);
  }
  for (const campo of ['kind', 'name'])
    if (!campos.has(campo)) throw new Error('Falta el campo ' + campo);
}

async function validarArchivo(ruta: string | undefined, bbox?: string) {
  if (!ruta) throw new Error('Falta el archivo local');
  // La dependencia ya pertenece al workspace de la web. FileSource lee por rangos.
  const { PMTiles, FileSource } = createRequire(
    new URL('../../apps/web/package.json', import.meta.url),
  )('pmtiles');
  const fuente = new FileSource(new File([await openAsBlob(ruta)], ruta));
  const mapa = new PMTiles(fuente);
  validarMetadatos(await mapa.getMetadata());
  if (bbox !== undefined) {
    const pedido = bbox.split(',').map(Number);
    const { minLon, minLat, maxLon, maxLat } = await mapa.getHeader();
    const limites = [minLon, minLat, maxLon, maxLat];
    // PMTiles v3 guarda las coordenadas en diez millonésimas de grado.
    if (
      !validarBbox(pedido) ||
      !validarBbox(limites) ||
      limites.some((v, i) => Math.abs(v - Number(pedido[i])) > 1e-7)
    )
      throw new Error('Los límites del archivo no coinciden con el bbox solicitado');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  validarArchivo(process.argv[2], process.argv[3]).catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : 'Extracto inválido');
    process.exitCode = 1;
  });
}
