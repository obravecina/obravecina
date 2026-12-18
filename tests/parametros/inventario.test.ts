import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { catalogo } from '../../packages/domain/src/configuracion/catalogo.js';

/**
 * T068, principio XIII y 001/research.md D-17: el catálogo del código coincide con el inventario
 * de la especificación 009 (defecto, rango, nivel y sentido de privacidad). Si uno cambia sin el
 * otro, esta prueba falla.
 */
interface FilaInventario {
  readonly defecto: string;
  readonly rango: string;
  readonly cambiaDesde: string;
  readonly privacidad: string;
}

function leerInventario(): Map<string, FilaInventario> {
  const ruta = new URL('../../specs/009-configuracion-instalacion/spec.md', import.meta.url);
  const filas = new Map<string, FilaInventario>();
  for (const linea of readFileSync(ruta, 'utf8').split('\n')) {
    const celdas = linea.split('|').map((celda) => celda.trim());
    const clave = /^`([a-z_]+\.[a-z_]+)`$/.exec(celdas[1] ?? '')?.[1];
    if (!clave) continue;
    filas.set(clave, {
      defecto: celdas[2] ?? '',
      rango: celdas[3] ?? '',
      cambiaDesde: celdas[4] ?? '',
      privacidad: celdas[5] ?? '',
    });
  }
  return filas;
}

/** Números de una celda: "0,20–0,50" → [0.2, 0.5]; "±5–20°" → [5, 20]. */
function numeros(celda: string): number[] {
  return [...celda.matchAll(/\d+(?:,\d+)?/g)].map((m) => Number(m[0].replace(',', '.')));
}

const NIVEL: Record<string, string> = {
  P: 'pais',
  I: 'instalacion',
  M: 'municipalidad',
  O: 'obra',
  'Solo código': 'solo_codigo',
};

const inventario = leerInventario();
const PREFIJOS = ['captura.', 'difuminado.', 'opinion.', 'cron.'];
const CLAVES_IA = ['ia.modelo_bedrock', 'ia.modelo_vertex', 'ia.tiempo_max_s'];
const CLAVES_PANEL = [
  'panel.sesion_max_horas',
  'panel.sesion_inactividad_min',
  'auditoria.conservacion_anios',
  'panel.nota_rechazo_max_caracteres',
  'panel.respuesta_max_caracteres',
  'panel.punto_sin_fotos_dias',
  'fotos.cuarentena_max_dias',
  'fotos.aviso_por_vencer_dias',
  'demo.reinicio_horas',
];

describe('catálogo frente al inventario de la 009 (principio XIII)', () => {
  it('tiene todas las claves de 001 a 003, las de IA y las del cron, y ninguna otra', () => {
    const esperadas = [...inventario.keys()].filter(
      (k) =>
        PREFIJOS.some((p) => k.startsWith(p)) || CLAVES_IA.includes(k) || CLAVES_PANEL.includes(k),
    );
    expect(catalogo.map((p) => p.clave).sort()).toEqual(esperadas.sort());
  });

  it.each(catalogo.map((p) => [p.clave, p] as const))('%s coincide con su fila', (clave, p) => {
    const fila = inventario.get(clave);
    if (!fila) throw new Error(`${clave} no está en el inventario de la 009`);
    const nivel = fila.cambiaDesde.startsWith('O') ? 'O' : fila.cambiaDesde;
    expect(p.cambiaDesde).toBe(NIVEL[nivel]);
    const sentido =
      fila.privacidad === '↓' ? 'solo_bajar' : fila.privacidad === '↑' ? 'solo_subir' : undefined;
    expect(p.privacidad).toBe(sentido);
    if (p.tipo === 'texto') {
      expect(fila.defecto).toBe(`\`${p.defecto}\``);
      return;
    }
    expect(numeros(fila.defecto)[0]).toBe(p.defecto);
    const rango = numeros(fila.rango);
    expect(p.min).toBe(rango[0]);
    expect(p.max).toBe(rango.at(-1));
  });
});
