import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it, vi } from 'vitest';

/** FR-019 y research.md D-26: la versión del aviso cambia con cualquier texto de privacidad, en es o en. */

type Textos = Record<string, Record<string, string>>;

function cambiarTexto(p: Textos, grupo: string, clave: string) {
  const textos = p[grupo];
  if (!textos?.[clave]) throw new Error(`No existe privacidad.${grupo}.${clave}`);
  textos[clave] += ' (changed)';
}

/** Carga los módulos de cero, aplica `cambiar` al catálogo inglés y calcula la versión. */
async function versionCon(cambiar: (privacidad: Textos) => void) {
  vi.resetModules();
  const { en } = await import('../i18n/en.js');
  cambiar(en.privacidad as unknown as Textos);
  const modulo = await import('./privacidad.js');
  return { version: await modulo.versionAviso(), modulo };
}

describe('versionAviso', () => {
  it('FR-019: es un SHA-256 y no cambia si el texto no cambia', async () => {
    const a = await versionCon(() => {});
    const b = await versionCon(() => {});
    expect(a.version).toMatch(/^[0-9a-f]{64}$/);
    expect(b.version).toBe(a.version);
  });

  it.each([
    ['aviso', 'titulo'],
    ['aviso', 'ubicacion'],
    ['aviso', 'cola'],
    ['aviso', 'difuminado'],
    ['aviso', 'identificador'],
    ['aviso', 'huellaRed'],
    ['pagina', 'intro'],
  ])('FR-019: cambiar privacidad.%s.%s en inglés cambia la versión', async (grupo, clave) => {
    const base = await versionCon(() => {});
    const cambiada = await versionCon((p) => cambiarTexto(p, grupo, clave));
    expect(cambiada.version).not.toBe(base.version);
  });

  it('FR-019: con otra versión del texto, la aceptación anterior ya no vale', async () => {
    const fabrica = new IDBFactory();
    const base = await versionCon(() => {});
    await base.modulo.aceptarAviso(fabrica);
    expect(await base.modulo.avisoAceptado(fabrica)).toBe(true);
    const cambiada = await versionCon((p) => cambiarTexto(p, 'aviso', 'titulo'));
    expect(await cambiada.modulo.avisoAceptado(fabrica)).toBe(false);
  });
});
