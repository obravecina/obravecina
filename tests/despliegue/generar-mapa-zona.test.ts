import { spawnSync } from 'node:child_process';
import {
  mkdtempSync,
  writeFileSync,
  readFileSync,
  existsSync,
  unlinkSync,
  rmdirSync,
} from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { ZOOM_MAX_EXTRACTO } from '../../apps/web/src/mapa/zona.js';

const carpeta = 'apps/web/public/mapas';
const bbox = '-2,-1,2,1';
let tmp: string;
let nombre: string;
let destino: string;

// Cabecera v3, directorio vacío y metadatos de prueba. Sin teselas externas.
function fuente() {
  const cabecera = Buffer.alloc(128);
  cabecera.write('PMTiles');
  cabecera[7] = 3;
  cabecera[97] = 1;
  cabecera[98] = 1;
  cabecera[99] = 1;
  cabecera[101] = ZOOM_MAX_EXTRACTO;
  [-2, -1, 2, 1].forEach((v, i) => cabecera.writeInt32LE(v * 1e7, 102 + 4 * i));
  const metadatos = Buffer.from(
    JSON.stringify({
      vector_layers: ['earth', 'landuse', 'water', 'buildings', 'roads', 'places'].map((id) => ({
        id,
        fields: { kind: 'String', name: 'String' },
      })),
    }),
  );
  [127, 1, 128, metadatos.length].forEach((v, i) =>
    cabecera.writeBigUInt64LE(BigInt(v), 8 + i * 8),
  );
  return Buffer.concat([cabecera, metadatos]);
}

beforeEach(() => {
  tmp = mkdtempSync('.prueba-zona-');
  nombre = 'prueba-' + crypto.randomUUID();
  destino = carpeta + '/' + nombre + '.pmtiles';
  writeFileSync(tmp + '/fuente', fuente());
  writeFileSync(
    tmp + '/pmtiles',
    `#!/bin/sh
set -eu
test "$1" = extract
test -f "$2"
printf '%s\\n' "$@" > "$REGISTRO"
cp "$2" "$3"
`,
    { mode: 0o755 },
  );
  writeFileSync(
    tmp + '/git',
    `#!/bin/sh
echo "$1" >> "$REGISTRO.git"
test "$1" = check-ignore || exit 1
PATH="$ORIGINAL" exec git "$@"
`,
    { mode: 0o755 },
  );
});
afterEach(() => {
  for (const archivo of [
    destino,
    ...['fuente', 'pmtiles', 'git', 'registro', 'registro.git'].map((f) => tmp + '/' + f),
  ]) {
    if (existsSync(archivo)) unlinkSync(archivo);
  }
  rmdirSync(tmp);
});
function ejecutar(...args: string[]) {
  return spawnSync('bash', ['scripts/generar-mapa-zona.sh', '--fuente', tmp + '/fuente', ...args], {
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: resolve(tmp) + ':' + process.env.PATH,
      ORIGINAL: process.env.PATH,
      REGISTRO: tmp + '/registro',
    },
  });
}
it('FR-011 SC-003 rechaza argumentos incompletos, límites y rutas inseguras', () => {
  for (const args of [
    ['--nombre', nombre],
    ['--bbox', bbox],
    ['--bbox', '1,0,-1,2', '--nombre', nombre],
    ['--bbox', bbox, '--nombre', '../' + nombre],
    ['--bbox', bbox, '--nombre', 'A'],
  ]) {
    expect(ejecutar(...args).status).toBe(1);
  }
  expect(existsSync(tmp + '/registro')).toBe(false);
});
it('FR-011 FR-013 SC-006 genera en mapas con zoom 15 y solo consulta Git', () => {
  const r = ejecutar('--bbox', bbox, '--nombre', nombre);
  expect(r.status, r.stderr).toBe(0);
  expect(readFileSync(destino)).toEqual(fuente());
  const args = readFileSync(tmp + '/registro', 'utf8').split('\n');
  expect(args[2]).toMatch(/^apps\/web\/public\/mapas\//);
  expect(args).toContain('--maxzoom=' + ZOOM_MAX_EXTRACTO);
  expect(args).toContain('--bbox=' + bbox);
  expect(readFileSync(tmp + '/registro.git', 'utf8').trim()).toBe('check-ignore');
  for (const texto of ['/mapas/' + nombre + '.pmtiles', String(fuente().length), bbox])
    expect(r.stdout).toContain(texto);
}, 30000);
it('FR-012 elimina el extracto incompatible y conserva el anterior', () => {
  writeFileSync(tmp + '/fuente', 'invalido');
  expect(ejecutar('--bbox', bbox, '--nombre', nombre).status).toBe(1);
  expect(existsSync(destino)).toBe(false);
  const generado = readFileSync(tmp + '/registro', 'utf8').split('\n')[2] ?? '';
  expect(existsSync(generado)).toBe(false);
  writeFileSync(destino, 'anterior');
  expect(ejecutar('--bbox', bbox, '--nombre', nombre).status).toBe(1);
  expect(readFileSync(destino, 'utf8')).toBe('anterior');
}, 30000);
it('FR-013 SC-006 no sobrescribe el archivo versionado', () => {
  expect(ejecutar('--bbox', bbox, '--nombre', 'demostracion').status).toBe(1);
  expect(existsSync(tmp + '/registro')).toBe(false);
  expect(readFileSync(tmp + '/registro.git', 'utf8').trim()).toBe('check-ignore');
});
