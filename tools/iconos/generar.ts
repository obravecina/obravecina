/**
 * Genera los iconos derivados de la marca (010, FR-007; D-156) desde `apps/web/public/icono.svg`:
 * `icono-192.png`, `icono-maskable-512.png` (a sangre, glifo dentro de la zona segura),
 * `apple-touch-icon.png` (180×180 opaco) y `favicon.ico` (PNG de 16 y 32 px).
 * `icono.svg`, `icono-fondo-oscuro.svg` e `icono-512.png` vienen del kit de marca y no se generan.
 *
 * Uso: `pnpm iconos:generar` (con `--check` no escribe: sale con error si los archivos del disco
 * difieren de los generados; compara píxeles, no bytes, para no depender de la versión del
 * codificador PNG).
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

export const PUBLICO = 'apps/web/public';
/** `--marino` de `tokens.md`: el fondo de los iconos a sangre. */
export const MARINO = '#0B2A5B';
/** La zona segura de un icono maskable es un círculo del 80 % del lado. */
const ZONA_SEGURA = 0.8;

const rutaSvg = () => `${PUBLICO}/icono.svg`;

async function glifo(lado: number): Promise<Buffer> {
  return sharp(readFileSync(rutaSvg()), { density: 384 }).resize(lado, lado).png().toBuffer();
}

/** Icono sobre un fondo marino opaco; `escala` reduce el glifo para respetar la zona segura. */
async function sobreMarino(lado: number, escala: number): Promise<Buffer> {
  const interior = Math.round(lado * escala);
  const margen = Math.round((lado - interior) / 2);
  return sharp({ create: { width: lado, height: lado, channels: 3, background: MARINO } })
    .composite([{ input: await glifo(interior), left: margen, top: margen }])
    .removeAlpha()
    .png()
    .toBuffer();
}

/** ICO con entradas PNG (válido desde Windows Vista y en todos los navegadores). */
export function escribirIco(entradas: readonly { lado: number; png: Buffer }[]): Buffer {
  const cabecera = Buffer.alloc(6);
  cabecera.writeUInt16LE(0, 0); // reservado
  cabecera.writeUInt16LE(1, 2); // tipo: icono
  cabecera.writeUInt16LE(entradas.length, 4);
  let desplazamiento = 6 + 16 * entradas.length;
  const directorio = entradas.map(({ lado, png }) => {
    const e = Buffer.alloc(16);
    e.writeUInt8(lado, 0);
    e.writeUInt8(lado, 1);
    e.writeUInt16LE(1, 4); // planos
    e.writeUInt16LE(32, 6); // bits por píxel
    e.writeUInt32LE(png.length, 8);
    e.writeUInt32LE(desplazamiento, 12);
    desplazamiento += png.length;
    return e;
  });
  return Buffer.concat([cabecera, ...directorio, ...entradas.map((e) => e.png)]);
}

/** Entradas PNG de un ICO (para la prueba y para `--check`). */
export function leerIco(ico: Buffer): { lado: number; png: Buffer }[] {
  const n = ico.readUInt16LE(4);
  return Array.from({ length: n }, (_, i) => {
    const base = 6 + 16 * i;
    const tam = ico.readUInt32LE(base + 8);
    const desde = ico.readUInt32LE(base + 12);
    return { lado: ico.readUInt8(base), png: ico.subarray(desde, desde + tam) };
  });
}

export async function generar(): Promise<Record<string, Buffer>> {
  const favicon = await Promise.all(
    [16, 32].map(async (lado) => ({ lado, png: await glifo(lado) })),
  );
  return {
    'icono-192.png': await glifo(192),
    'icono-maskable-512.png': await sobreMarino(512, ZONA_SEGURA),
    'apple-touch-icon.png': await sobreMarino(180, 1),
    'favicon.ico': escribirIco(favicon),
  };
}

async function pixeles(png: Buffer): Promise<string> {
  const { data, info } = await sharp(png).raw().toBuffer({ resolveWithObject: true });
  return `${info.width}x${info.height}x${info.channels}:${data.toString('base64')}`;
}

async function iguales(nombre: string, a: Buffer, b: Buffer): Promise<boolean> {
  if (nombre.endsWith('.ico')) {
    const [x, y] = [leerIco(a), leerIco(b)];
    if (x.length !== y.length) return false;
    for (const [i, entrada] of x.entries()) {
      const otra = y[i];
      if (!otra || entrada.lado !== otra.lado) return false;
      if ((await pixeles(entrada.png)) !== (await pixeles(otra.png))) return false;
    }
    return true;
  }
  return (await pixeles(a)) === (await pixeles(b));
}

async function main(): Promise<void> {
  const verificar = process.argv.includes('--check');
  const archivos = await generar();
  const distintos: string[] = [];
  for (const [nombre, contenido] of Object.entries(archivos)) {
    const ruta = `${PUBLICO}/${nombre}`;
    if (verificar) {
      if (!existsSync(ruta) || !(await iguales(nombre, readFileSync(ruta), contenido)))
        distintos.push(nombre);
    } else {
      writeFileSync(ruta, contenido);
    }
  }
  if (distintos.length > 0) {
    console.error(`Iconos desactualizados: ${distintos.join(', ')}. Corre pnpm iconos:generar.`);
    process.exit(1);
  }
  console.log(verificar ? 'Iconos al día.' : `Iconos generados en ${PUBLICO}.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
