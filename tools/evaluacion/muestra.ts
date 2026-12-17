/**
 * Muestra temprana de LPD-YuNet (T043). Lee fotos locales de evaluación; no las guarda
 * en el repositorio (D-39). Uso: `pnpm evaluacion:muestra`
 *
 * Ruta: `OBRAVECINA_EVALUACION_MUESTRA` o el primer argumento. Anotaciones COCO opcionales
 * en `anotaciones.json` dentro de esa carpeta.
 */
import { readdir, readFile, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parametro } from '../../packages/domain/src/configuracion/catalogo.ts';
import * as ort from 'onnxruntime-node';
import sharp from 'sharp';
import { modelosVigentes } from '../../packages/edge-blur/src/manifiesto.ts';
import { detectarPlacas, type CajaPlaca } from './lpd-yunet.ts';

interface Anotacion {
  readonly archivo: string;
  readonly placas: ReadonlyArray<{
    readonly x: number;
    readonly y: number;
    readonly ancho: number;
    readonly alto: number;
    readonly legible: boolean;
  }>;
}

function umbralPlacas(): number {
  const p = parametro('difuminado.umbral_placas');
  if (p.tipo === 'texto') throw new Error('umbral de placas no numérico');
  return p.defecto;
}

function iou(a: CajaPlaca, b: { x: number; y: number; ancho: number; alto: number }): number {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.ancho, b.x + b.ancho);
  const y2 = Math.min(a.y + a.alto, b.y + b.alto);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  const union = a.ancho * a.alto + b.ancho * b.alto - inter;
  return union <= 0 ? 0 : inter / union;
}

async function main(): Promise<void> {
  const carpeta = process.env.OBRAVECINA_EVALUACION_MUESTRA ?? process.argv[2];
  if (!carpeta) {
    throw new Error(
      'Falta la muestra. Indica OBRAVECINA_EVALUACION_MUESTRA o una carpeta local con 20 a 30 fotos (D-39).',
    );
  }
  const info = await stat(carpeta).catch(() => undefined);
  if (!info?.isDirectory()) {
    throw new Error(`No hay una carpeta de muestra en ${carpeta}.`);
  }

  const modelo = modelosVigentes.find((m) => m.nombre === 'placas');
  if (!modelo) throw new Error('El manifiesto no tiene detector de placas vigente.');
  const raiz = join(dirname(fileURLToPath(import.meta.url)), '../..');
  const rutaModelo = join(raiz, 'apps/web/public/modelos', modelo.archivo);
  const sesion = await ort.InferenceSession.create(rutaModelo);

  const nombres = (await readdir(carpeta)).filter((n) => /\.(jpe?g|png|webp)$/i.test(n)).sort();
  if (nombres.length < 20 || nombres.length > 30) {
    throw new Error(`La muestra debe tener entre 20 y 30 fotos; hay ${nombres.length}.`);
  }

  let anotaciones: Anotacion[] | undefined;
  try {
    anotaciones = JSON.parse(
      await readFile(join(carpeta, 'anotaciones.json'), 'utf8'),
    ) as Anotacion[];
  } catch {
    anotaciones = undefined;
  }

  const umbral = umbralPlacas();
  let placasLegibles = 0;
  let placasCubiertas = 0;
  const tiempos: number[] = [];
  const porTamano = {
    pequena: { total: 0, cubiertas: 0 },
    mediana: { total: 0, cubiertas: 0 },
    grande: { total: 0, cubiertas: 0 },
  };

  for (const nombre of nombres) {
    const { data, info: meta } = await sharp(join(carpeta, nombre))
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const inicio = performance.now();
    const cajas = await detectarPlacas(sesion, data, meta.width, meta.height, umbral);
    tiempos.push(performance.now() - inicio);

    const marca = anotaciones?.find((a) => a.archivo === nombre);
    if (!marca) continue;
    for (const placa of marca.placas) {
      if (!placa.legible) continue;
      placasLegibles++;
      const cubierta = cajas.some((caja) => iou(caja, placa) >= 0.4);
      if (cubierta) placasCubiertas++;
      const lado = Math.max(placa.ancho, placa.alto);
      const cubo = lado < 32 ? porTamano.pequena : lado < 96 ? porTamano.mediana : porTamano.grande;
      cubo.total++;
      if (cubierta) cubo.cubiertas++;
    }
  }

  const orden = [...tiempos].sort((a, b) => a - b);
  const p50 = orden[Math.floor((orden.length - 1) * 0.5)] ?? 0;
  const cobertura = placasLegibles === 0 ? null : (100 * placasCubiertas) / placasLegibles;

  console.log(
    JSON.stringify(
      {
        modelo: `${modelo.nombre}-${modelo.version}`,
        sha256: modelo.sha256,
        fotos: nombres.length,
        umbral,
        tiempoMsP50: Number(p50.toFixed(1)),
        coberturaPorPlacaLegible: cobertura,
        placasLegibles,
        placasCubiertas,
        porTamano,
        anotaciones: Boolean(anotaciones),
      },
      null,
      2,
    ),
  );
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
