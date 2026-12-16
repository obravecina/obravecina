/**
 * Genera el PMTiles de la zona de demostración (research.md D-23). Teselas propias, sin terceros.
 * Uso: `pnpm exec tsx tools/mapas/generar-pmtiles-demo.ts`
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { gzipSync } from 'node:zlib';

const SALIDA = 'apps/web/public/mapas/demostracion.pmtiles';

/** Zona de los puntos de demostración (principio X). */
const OESTE = -77.05;
const SUR = -12.12;
const ESTE = -77.01;
const NORTE = -12.08;
const CENTRO_LNG = -77.03;
const CENTRO_LAT = -12.1;

function varint(n: number): number[] {
  const out: number[] = [];
  let v = n;
  while (v >= 0x80) {
    out.push((v & 0x7f) | 0x80);
    v = Math.floor(v / 128);
  }
  out.push(v);
  return out;
}

function zigzag(n: number): number {
  return (n << 1) ^ (n >> 31);
}

function campo(clave: number, tipo: number): number[] {
  return varint((clave << 3) | tipo);
}

function cadena(clave: number, texto: string): number[] {
  const bytes = [...Buffer.from(texto, 'utf8')];
  return [...campo(clave, 2), ...varint(bytes.length), ...bytes];
}

function bytesCampo(clave: number, datos: number[]): number[] {
  return [...campo(clave, 2), ...varint(datos.length), ...datos];
}

/** Un polígono que cubre casi toda la tesela z0, capa `tierra`. */
function teselaMvt(): Buffer {
  const geometria = [
    9,
    zigzag(256),
    zigzag(256),
    26,
    zigzag(3584),
    zigzag(0),
    zigzag(0),
    zigzag(3584),
    zigzag(-3584),
    zigzag(0),
    15,
  ];
  const feature = [...campo(3, 0), ...varint(3), ...bytesCampo(4, geometria)];
  const capa = [
    ...cadena(1, 'tierra'),
    ...bytesCampo(2, feature),
    ...campo(5, 0),
    ...varint(4096),
    ...campo(15, 0),
    ...varint(2),
  ];
  return Buffer.from([...bytesCampo(3, capa)]);
}

function u64(buf: Buffer, offset: number, valor: number): void {
  buf.writeBigUInt64LE(BigInt(valor), offset);
}

function i32e7(buf: Buffer, offset: number, grados: number): void {
  buf.writeInt32LE(Math.round(grados * 1e7), offset);
}

function generar(): Buffer {
  const metadata = gzipSync(
    Buffer.from(
      JSON.stringify({
        name: 'demostracion',
        format: 'pbf',
        vector_layers: [{ id: 'tierra', fields: {} }],
      }),
    ),
  );
  const tesela = gzipSync(teselaMvt());
  // Una entrada: tile id 0 (z0), run 1, largo. El offset se guarda como posición + 1;
  // 0 queda reservado para "sigue a la entrada anterior" (formato PMTiles v3).
  const directorio = gzipSync(
    Buffer.from([...varint(1), ...varint(0), ...varint(1), ...varint(tesela.length), ...varint(1)]),
  );

  const cabecera = Buffer.alloc(127);
  cabecera.write('PMTiles', 0, 'ascii');
  cabecera[7] = 3;
  const raizOffset = 127;
  const metaOffset = raizOffset + directorio.length;
  const datosOffset = metaOffset + metadata.length;
  u64(cabecera, 8, raizOffset);
  u64(cabecera, 16, directorio.length);
  u64(cabecera, 24, metaOffset);
  u64(cabecera, 32, metadata.length);
  u64(cabecera, 40, datosOffset);
  u64(cabecera, 48, 0);
  u64(cabecera, 56, datosOffset);
  u64(cabecera, 64, tesela.length);
  u64(cabecera, 72, 1);
  u64(cabecera, 80, 1);
  u64(cabecera, 88, 1);
  cabecera[96] = 1;
  cabecera[97] = 2;
  cabecera[98] = 2;
  cabecera[99] = 1;
  cabecera[100] = 0;
  cabecera[101] = 0;
  i32e7(cabecera, 102, OESTE);
  i32e7(cabecera, 106, SUR);
  i32e7(cabecera, 110, ESTE);
  i32e7(cabecera, 114, NORTE);
  cabecera[118] = 0;
  i32e7(cabecera, 119, CENTRO_LNG);
  i32e7(cabecera, 123, CENTRO_LAT);
  return Buffer.concat([cabecera, directorio, metadata, tesela]);
}

mkdirSync(dirname(SALIDA), { recursive: true });
writeFileSync(SALIDA, generar());
console.log(SALIDA);
