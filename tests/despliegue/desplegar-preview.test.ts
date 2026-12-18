import { readFileSync, statSync } from 'node:fs';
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
