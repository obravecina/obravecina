/**
 * Genera las imágenes sintéticas del time-lapse de la demostración (007; research.md D-107).
 *
 * Colores lisos con la fecha escrita, sin personas, en los objetos
 * `reducidas/v-{clave}-{480|1280}.webp` de las claves fijas que siembra la migración
 * `20261219005300_semillas_publica.sql`. Solo corre contra un almacén local (SeaweedFS en esta
 * máquina): se niega si el almacén no es local. Nunca se ejecuta contra AWS.
 *
 * Uso: `pnpm demo:fotos` con `OBRAVECINA_ARCHIVOS=seaweedfs` y las variables
 * `OBRAVECINA_S3_*` del almacén local.
 */
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import {
  crearAlmacenFotosSeaweedFs,
  opcionesSeaweedFsDesdeEntorno,
} from '../../packages/adapters-local/src/index.js';
import { objetoReducido } from '../../packages/domain/src/reducidas.js';
import type { AlmacenFotos } from '../../packages/ports/src/index.js';

export const ANCHOS_DEMO = [480, 1280] as const;
const SEMANAS = 10;
/** Lunes de la semana 10 de la siembra (misma fecha que la migración, hora de Lima). */
const ULTIMA_SEMANA = Date.UTC(2026, 11, 14);
const DIA_MS = 86_400_000;

/** Puntos de la siembra: código público y cuántas semanas tiene (la migración 5300). */
export const PUNTOS_DEMO = [
  { codigo: 'K7MPQ2RX', semanas: 10, matiz: 205 },
  { codigo: 'H4TWN8CE', semanas: 10, matiz: 35 },
  { codigo: 'Z3VFB6JY', semanas: 4, matiz: 120 },
] as const;

export interface FotoDemo {
  readonly codigo: string;
  readonly semana: number;
  /** Clave de 22 caracteres: 'Demo' + código + semana de dos dígitos + 8 'A'. */
  readonly clave: string;
  /** Fecha de la captura en ISO (día, hora de Lima). */
  readonly fecha: string;
  readonly matiz: number;
}

export function fotosDemo(): readonly FotoDemo[] {
  return PUNTOS_DEMO.flatMap((punto) =>
    Array.from({ length: punto.semanas }, (_, i) => {
      const semana = SEMANAS - punto.semanas + 1 + i;
      const dia = new Date(ULTIMA_SEMANA - (SEMANAS - semana) * 7 * DIA_MS);
      return {
        codigo: punto.codigo,
        semana,
        clave: `Demo${punto.codigo}${String(semana).padStart(2, '0')}AAAAAAAA`,
        fecha: dia.toISOString().slice(0, 10),
        matiz: punto.matiz,
      };
    }),
  );
}

export class AlmacenNoLocalError extends Error {
  constructor(motivo: string) {
    super(`Este script solo corre contra un almacén local: ${motivo}.`);
    this.name = 'AlmacenNoLocalError';
  }
}

const HOSTS_LOCALES = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

/** Solo SeaweedFS en esta máquina; cualquier otra cosa (S3, un host remoto) se rechaza. */
export function comprobarAlmacenLocal(entorno: Readonly<Record<string, string | undefined>>): void {
  if (entorno['OBRAVECINA_ARCHIVOS'] !== 'seaweedfs')
    throw new AlmacenNoLocalError(
      `OBRAVECINA_ARCHIVOS vale «${entorno['OBRAVECINA_ARCHIVOS'] ?? ''}»`,
    );
  const endpoint = entorno['OBRAVECINA_S3_ENDPOINT'];
  const host = (() => {
    try {
      return new URL(endpoint ?? '').hostname;
    } catch {
      throw new AlmacenNoLocalError('OBRAVECINA_S3_ENDPOINT no es una URL válida');
    }
  })();
  if (!HOSTS_LOCALES.has(host)) throw new AlmacenNoLocalError(`el endpoint apunta a ${host}`);
}

export type GenerarImagen = (foto: FotoDemo, ancho: number) => Promise<Uint8Array>;

/** Color liso por punto, un poco más claro cada semana, con la fecha escrita. */
export const generarImagenSintetica: GenerarImagen = async (foto, ancho) => {
  const alto = Math.round((ancho * 3) / 4);
  const luz = 35 + foto.semana * 4;
  const fondo = `hsl(${foto.matiz} 45% ${luz}%)`;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${ancho}" height="${alto}">` +
    `<rect width="100%" height="100%" fill="${fondo}"/>` +
    `<text x="50%" y="50%" font-size="${Math.round(ancho / 12)}" fill="white" ` +
    `text-anchor="middle" font-family="sans-serif">${foto.fecha}</text></svg>`;
  const bytes = await sharp(Buffer.from(svg)).webp({ quality: 70 }).toBuffer();
  return new Uint8Array(bytes);
};

/** Escribe los dos anchos de cada foto. Devuelve cuántos objetos guardó. */
export async function generarFotosDemo(
  almacen: Pick<AlmacenFotos, 'guardar'>,
  imagen: GenerarImagen = generarImagenSintetica,
): Promise<number> {
  let guardados = 0;
  for (const foto of fotosDemo()) {
    for (const ancho of ANCHOS_DEMO) {
      await almacen.guardar(
        objetoReducido(foto.clave, ancho),
        await imagen(foto, ancho),
        'image/webp',
      );
      guardados++;
    }
  }
  return guardados;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    comprobarAlmacenLocal(process.env);
    const almacen = crearAlmacenFotosSeaweedFs(opcionesSeaweedFsDesdeEntorno(process.env));
    const n = await generarFotosDemo(almacen);
    console.log(`Listo: ${n} imágenes sintéticas en el almacén local.`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
