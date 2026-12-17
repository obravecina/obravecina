import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';

// T002: conjunto de 200 comentarios de demostración (D-42, SC-004, FR-008).
// Solo datos inventados (principio X).

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '../..');
const ARCHIVO = join(RAIZ, 'tools/evaluacion/comentarios.json');

interface Marca {
  readonly tipo: 'dni' | 'telefono' | 'nombre';
  readonly texto: string;
}
interface Comentario {
  readonly id: string;
  readonly texto: string;
  readonly marcas: readonly Marca[];
  readonly esperado: string;
}
interface Corpus {
  readonly total: number;
  readonly ocultoEs: string;
  readonly ocultoEn: string;
  readonly comentarios: readonly Comentario[];
}

function corpus(): Corpus {
  return JSON.parse(readFileSync(ARCHIVO, 'utf8')) as Corpus;
}

describe('evaluación de comentarios (T002, FR-008, SC-004)', () => {
  it('FR-008: hay 200 comentarios de demostración con marcas y texto esperado', () => {
    const datos = corpus();
    expect(datos.total).toBe(200);
    expect(datos.comentarios).toHaveLength(200);
    expect(datos.ocultoEs).toBe('[dato oculto]');
    expect(datos.ocultoEn).toBe('[hidden]');
    const ids = new Set(datos.comentarios.map((c) => c.id));
    expect(ids.size).toBe(200);
  });

  it('FR-008: hay DNI, teléfonos y nombres sembrados, y el esperado los oculta', () => {
    const datos = corpus();
    const tipos = new Set<string>();
    for (const c of datos.comentarios) {
      for (const m of c.marcas) {
        expect(['dni', 'telefono', 'nombre']).toContain(m.tipo);
        expect(c.texto).toContain(m.texto);
        expect(c.esperado).not.toContain(m.texto);
        expect(c.esperado).toContain(datos.ocultoEs);
        tipos.add(m.tipo);
      }
      if (c.marcas.length === 0) expect(c.esperado).toBe(c.texto);
    }
    expect(tipos).toEqual(new Set(['dni', 'telefono', 'nombre']));
  });

  it('FR-008: incluye el ejemplo de la especificación', () => {
    const datos = corpus();
    const ejemplo = datos.comentarios.find((c) =>
      c.texto.includes('Llamen al 987654321, el ingeniero Juan Pérez no responde'),
    );
    expect(ejemplo?.esperado).toBe(
      'Llamen al [dato oculto], el ingeniero [dato oculto] no responde',
    );
  });

  it('principio X: el conjunto no nombra municipalidades reales', () => {
    const crudo = readFileSync(ARCHIVO, 'utf8').toLowerCase();
    for (const prohibido of [
      'lima metropolitana',
      'municipalidad de lima',
      'miraflores',
      'san isidro',
    ]) {
      expect(crudo).not.toContain(prohibido);
    }
    expect(crudo).toContain('demostración');
  });

  it('T002: pnpm evaluacion:comentarios valida el conjunto', () => {
    const r = spawnSync('pnpm', ['evaluacion:comentarios'], {
      cwd: RAIZ,
      encoding: 'utf8',
    });
    expect(r.status, r.stderr || r.stdout).toBe(0);
  });
});
