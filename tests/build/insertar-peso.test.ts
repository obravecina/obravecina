import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { armarInstantanea, cuadrosDePunto, vistaPublica } from '../../packages/domain/src/index.js';
import type { EntradaInstantanea, FotoEntrada } from '../../packages/domain/src/index.js';
import { construirInsertar } from '../../apps/web/vite.insertar.config.js';

/**
 * SC-004, D-102: presupuesto de peso del marco insertable (contracts/insertar.md). Construye el
 * marco con el mismo `configInsertar()` del build real (vía `construirInsertar`), así que no necesita `pnpm build` antes.
 */

const KB = 1024;
let salida = '';
const tamano = (archivo: string) => statSync(join(salida, archivo)).size;
const texto = (archivo: string) => readFileSync(join(salida, archivo), 'utf8');

beforeAll(async () => {
  salida = mkdtempSync(join(tmpdir(), 'obravecina-insertar-'));
  await construirInsertar(salida);
}, 120_000);

afterAll(() => {
  if (salida) rmSync(salida, { recursive: true, force: true });
});

/** Peor caso del contrato: 30 puntos y 300 cuadros en el punto principal. */
function peorCaso() {
  const ahora = new Date('2026-12-19T15:00:00Z');
  const puntos = Array.from({ length: 30 }, (_, i) => ({
    id: `p${i}`,
    codigo: `K7MPQ${String(i).padStart(3, '0')}`,
    nombre: `Punto de la obra número ${i + 1} con un nombre largo`,
    estado: 'activo' as const,
  }));
  const fotos: FotoEntrada[] = Array.from({ length: 300 }, (_, i) => ({
    puntoId: 'p0',
    clave: String(i).padStart(22, 'A'),
    capturadaEn: new Date(ahora.getTime() - i * 86_400_000),
  }));
  const entrada: EntradaInstantanea = {
    obra: {
      cui: 'DEMO-0001',
      nombre: 'Obra de demostración',
      estado: 'activa',
      municipalidad: 'Municipalidad de ejemplo',
    },
    ficha: null,
    resultados: {
      obra: { base: 0, pocasOpiniones: true, promedio: null, distribucion: null, temasTop: null },
      puntos: {},
    },
    temas: [],
    puntos,
    fotos,
    respuestas: [],
    preguntasFrecuentes: [],
  };
  const inst = armarInstantanea(entrada, ahora, { minimoPublicar: 10, rachaMinSemanas: 2 });
  return {
    vista: JSON.stringify(vistaPublica(inst, 'es')),
    cuadros: JSON.stringify({ codigo: 'K7MPQ000', cuadros: cuadrosDePunto(inst, 'K7MPQ000') }),
  };
}

describe('SC-004: presupuesto de peso del marco insertable', () => {
  it('el build trae solo insertar.html, insertar.js e insertar.css', () => {
    expect(readdirSync(salida).sort()).toEqual(['insertar.css', 'insertar.html', 'insertar.js']);
  });

  it('HTML + JS + CSS pesa menos de 70 KB sin comprimir', () => {
    const total = tamano('insertar.html') + tamano('insertar.js') + tamano('insertar.css');
    expect(total).toBeLessThan(70 * KB);
  });

  it('el JSON de vistaPublica del peor caso pesa menos de 30 KB', () => {
    expect(Buffer.byteLength(peorCaso().vista)).toBeLessThan(30 * KB);
  });

  it('la suma del marco, la vista y los cuadros del punto principal es menor que 100 KB', () => {
    const { vista, cuadros } = peorCaso();
    const total =
      tamano('insertar.html') +
      tamano('insertar.js') +
      tamano('insertar.css') +
      Buffer.byteLength(vista) +
      Buffer.byteLength(cuadros);
    expect(total).toBeLessThan(100 * KB);
  });

  it('no incluye react ni i18next', () => {
    const js = texto('insertar.js');
    expect(js).not.toMatch(/react|i18next/i);
  });

  it('insertar.html es un script clásico, sin type="module", y su CSS es un archivo propio', () => {
    const html = texto('insertar.html');
    expect(html).not.toContain('type="module"');
    expect(html).toMatch(/<script src="\/insertar\.js" defer><\/script>/);
    expect(html).toMatch(/<link rel="stylesheet" href="\/insertar\.css"/);
    expect(html).not.toMatch(/<style|style=/);
    expect(texto('insertar.js')).not.toMatch(/^\s*(import|export)\s/m);
  });
});
