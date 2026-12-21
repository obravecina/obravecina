import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * ADR 0004: scripts/desplegar-preview.sh compila en local y despliega con --prebuilt. Tiene que
 * compilar igual que deploy.build de amplify.jsonc y desplegar solo a preview (principio XII).
 */
const raiz = new URL('../../', import.meta.url);
const script = readFileSync(new URL('scripts/desplegar-preview.sh', raiz), 'utf8');

function configAmplify(): { deploy: { install: string; build: string } } {
  const texto = readFileSync(new URL('amplify.jsonc', raiz), 'utf8');
  // Quita los comentarios de línea; amplify.jsonc no tiene "//" dentro de sus cadenas.
  const sinComentarios = texto.replace(/^\s*\/\/.*$/gm, '');
  return JSON.parse(sinComentarios) as { deploy: { install: string; build: string } };
}

describe('scripts/desplegar-preview.sh (ADR 0004)', () => {
  const lineas = script.split('\n').filter((l) => l.trim() !== '' && !l.trim().startsWith('#'));

  it('compila con el mismo comando que deploy.build de amplify.jsonc', () => {
    expect(lineas).toContain(configAmplify().deploy.build);
  });

  it('no corre pnpm build aparte: el adaptador ya lo corre', () => {
    expect(configAmplify().deploy.build).not.toMatch(/pnpm build|pnpm run build/);
    expect(lineas.some((l) => /^pnpm (run )?build\b/.test(l.trim()))).toBe(false);
  });

  it('instala con el lockfile congelado', () => {
    expect(lineas).toContain('pnpm install --frozen-lockfile');
  });

  it('despliega solo a preview, con --prebuilt y el perfil obravecina', () => {
    expect(script).toMatch(/^ENTORNO="preview"$/m);
    expect(script).toMatch(/^PERFIL="obravecina"$/m);
    const despliegues = lineas.filter((l) => l.includes('amplifygen3 deploy'));
    expect(despliegues).toEqual([
      'aws amplifygen3 deploy -e "$ENTORNO" --prebuilt --profile "$PERFIL"',
    ]);
    expect(script).not.toMatch(/production|--allow-destroy|--yes/);
  });

  it('es ejecutable', () => {
    expect(statSync(new URL('scripts/desplegar-preview.sh', raiz)).mode & 0o111).not.toBe(0);
  });

  it('exporta AMPLIFY_BACKEND_URL y AMPLIFY_BACKEND_PUBLISHABLE_KEY antes de compilar', () => {
    const idxBackend = script.indexOf(
      'aws amplifygen3 backend info --app "$APP" --env "$ENTORNO" --profile "$PERFIL"',
    );
    const idxExport = script.indexOf('export AMPLIFY_BACKEND_URL AMPLIFY_BACKEND_PUBLISHABLE_KEY');
    const idxBuild = script.indexOf(configAmplify().deploy.build);
    expect(script).toMatch(/^APP="obravecina"$/m);
    expect(idxBackend).toBeGreaterThan(-1);
    expect(idxExport).toBeGreaterThan(idxBackend);
    expect(idxBuild).toBeGreaterThan(idxExport);
  });

  it('prepara dependencias arm64, index.html y manifest después del build y antes de subir', () => {
    const idxBuild = script.indexOf(configAmplify().deploy.build);
    const idxDeploy = script.indexOf(
      'aws amplifygen3 deploy -e "$ENTORNO" --prebuilt --profile "$PERFIL"',
    );
    const postBuild = script.slice(idxBuild + configAmplify().deploy.build.length, idxDeploy);

    // a. Dependencias JS materializadas con cp -rL.
    for (const dep of ['detect-libc', 'semver', 'onnxruntime-common', '@img/colour']) {
      expect(postBuild).toContain(dep);
    }
    expect(postBuild).toContain('cp -rL');

    // b. onnxruntime-node linux/arm64 y eliminación de linux/x64.
    expect(postBuild).toContain('linux/arm64');
    expect(postBuild).toContain('linux/x64');

    // c. sharp-linux-arm64 y libvips dinámicos (sin fijar versiones).
    expect(postBuild).toContain('@img/sharp-linux-arm64@');
    expect(postBuild).toContain('@img/sharp-libvips-linux-arm64');
    expect(postBuild).toContain('optionalDependencies');
    expect(postBuild).not.toMatch(/sharp-(?:libvips-)?linux-arm64@\d/);
    expect(postBuild).toContain('"$compute_sharp_nm/@img" "$SERVER_NM/@img"');

    // d y e. index.html en compute/default/static/ y fallback compute en routes[1].
    expect(postBuild).toContain('COMPUTE_DIR=".amplify/compute/default"');
    expect(postBuild).toContain('.amplify/static/index.html');
    expect(postBuild).toContain('$COMPUTE_DIR/static/index.html');
    expect(postBuild).toContain('.amplify/deployment-manifest.json');
    expect(postBuild).toContain(
      'manifiesto.routes[1].fallback = { kind: "compute", computeName: "default" }',
    );

    // f. Verificaciones previas a la subida.
    expect(postBuild).toContain('onnxruntime_binding.node');
    expect(postBuild).toContain('libvips-cpp.so*');
    expect(postBuild).toContain('[ ! -f "$COMPUTE_DIR/static/index.html" ]');
  });
});

/**
 * 014 D-195, FR-016: el script resuelve el origen del bucket de fotos y lo exporta en
 * OBRAVECINA_CSP_ORIGENES antes del build; si no puede, se detiene. Las pruebas corren solo el
 * fragmento marcado, con un `aws` falso: el script nunca se ejecuta (principio XII).
 */
describe('scripts/desplegar-preview.sh: OBRAVECINA_CSP_ORIGENES (014 FR-016)', () => {
  const INICIO = '# >>> 014: origen del bucket de fotos para la CSP';
  const FIN = '# <<< 014';
  const fragmento = script.slice(script.indexOf(INICIO), script.indexOf(FIN) + FIN.length);

  function correr(salidaAws: string, codigoAws = 0, extra: Record<string, string> = {}) {
    const dir = mkdtempSync(join(tmpdir(), 'csp-origenes-'));
    try {
      const archivo = join(dir, 'fragmento.sh');
      writeFileSync(
        archivo,
        [
          'set -euo pipefail',
          'APP="obravecina"; PERFIL="obravecina"; ENTORNO="preview"',
          // `aws` falso: imprime la salida de `var list --all` y anota con qué argumentos se llamó.
          `aws() { echo "$*" >&2; printf '%s' "$SALIDA_AWS"; return ${codigoAws}; }`,
          fragmento,
          'echo "ORIGENES=$OBRAVECINA_CSP_ORIGENES"',
        ].join('\n'),
      );
      return spawnSync('bash', [archivo], {
        encoding: 'utf8',
        env: { PATH: process.env['PATH'] ?? '', SALIDA_AWS: salidaAws, ...extra },
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  it('FR-016: el fragmento existe y va después de backend info y antes del build', () => {
    expect(script.indexOf(INICIO)).toBeGreaterThan(-1);
    expect(script.indexOf(FIN)).toBeGreaterThan(script.indexOf(INICIO));
    const idxBackend = script.indexOf('export AMPLIFY_BACKEND_URL AMPLIFY_BACKEND_PUBLISHABLE_KEY');
    const idxExport = script.indexOf('export OBRAVECINA_CSP_ORIGENES');
    const idxBuild = script.indexOf(configAmplify().deploy.build);
    expect(idxExport).toBeGreaterThan(idxBackend);
    expect(idxBuild).toBeGreaterThan(idxExport);
    expect(fragmento).toContain('aws amplifygen3 var list --all -e "$ENTORNO" --profile "$PERFIL"');
  });

  it('FR-016: con BUCKET_NAME y BUCKET_REGION exporta el origen de host virtual', () => {
    const r = correr(
      'NODE_ENV=production\n' +
        'BUCKET_NAME=fotos-demo-preview  # integration: fotos_preview\n' +
        'BUCKET_REGION=us-east-2  # integration: fotos_preview\n',
    );
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('ORIGENES=https://fotos-demo-preview.s3.us-east-2.amazonaws.com');
    expect(r.stderr).toContain('amplifygen3 var list --all -e preview --profile obravecina');
    // No repite el nombre del bucket en el registro.
    expect(r.stdout.replace(/ORIGENES=.*/, '')).not.toContain('fotos-demo-preview');
  });

  it.each([
    ['sin la integración s3', 'NODE_ENV=production\n'],
    ['sin BUCKET_REGION', 'BUCKET_NAME=fotos-demo-preview\n'],
    [
      'con un bucket con puntos (sin host virtual con TLS)',
      'BUCKET_NAME=fotos.demo\nBUCKET_REGION=us-east-2\n',
    ],
    ['con una región inválida', 'BUCKET_NAME=fotos-demo\nBUCKET_REGION=us east\n'],
  ])('FR-016: %s, termina con un error explícito y código distinto de 0', (_caso, salida) => {
    const r = correr(salida);
    expect(r.status).not.toBe(0);
    expect(r.stdout).not.toContain('ORIGENES=');
    expect(r.stderr).toContain('OBRAVECINA_CSP_ORIGENES');
  });

  it('FR-016: el primer despliegue sin bucket sigue solo si se pide de forma explícita, con aviso', () => {
    const r = correr('NODE_ENV=production\n', 0, { OBRAVECINA_CSP_SIN_FOTOS: '1' });
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('ORIGENES=\n');
    expect(r.stderr).toContain('AVISO: OBRAVECINA_CSP_SIN_FOTOS=1');
    // Cualquier otro valor no cuenta como permiso.
    expect(correr('NODE_ENV=production\n', 0, { OBRAVECINA_CSP_SIN_FOTOS: 'si' }).status).not.toBe(
      0,
    );
  });

  it('FR-016: si aws falla, se detiene antes del build', () => {
    const r = correr('', 3);
    expect(r.status).not.toBe(0);
    expect(r.stdout).not.toContain('ORIGENES=');
  });
});
