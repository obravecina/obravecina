/**
 * Descarga los ONNX vigentes a `apps/web/public/modelos/` y verifica cada SHA-256
 * contra `packages/edge-blur/src/manifiesto.ts` (D-36, T003).
 * Uso: `pnpm modelos:obtener`
 */
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { modelosVigentes } from '../../packages/edge-blur/src/manifiesto.ts';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '../..');
const destino = join(raiz, 'apps/web/public/modelos');

function sha256(datos: Uint8Array): string {
  return createHash('sha256').update(datos).digest('hex');
}

async function huellaArchivo(ruta: string): Promise<string | undefined> {
  try {
    return sha256(await readFile(ruta));
  } catch {
    return undefined;
  }
}

async function descargar(url: string): Promise<Uint8Array> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`No se pudo descargar ${url}: HTTP ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
}

async function main(): Promise<void> {
  await mkdir(destino, { recursive: true });
  for (const modelo of modelosVigentes) {
    const ruta = join(destino, modelo.archivo);
    const actual = await huellaArchivo(ruta);
    if (actual === modelo.sha256) {
      console.log(`✓ ${modelo.archivo} ya está y coincide con el manifiesto`);
      continue;
    }
    const datos = await descargar(modelo.origen);
    const huella = sha256(datos);
    if (huella !== modelo.sha256) {
      throw new Error(
        `SHA-256 distinto para ${modelo.archivo}: se esperaba ${modelo.sha256} y llegó ${huella}`,
      );
    }
    await writeFile(ruta, datos);
    console.log(`✓ ${modelo.archivo} descargado y verificado`);
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
