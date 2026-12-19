import { describe, expect, it } from 'vitest';
import { RelojFijo, RepositorioPaginaPublicaEnMemoria } from '@obravecina/adapters-local';
import { numeroVigente } from '@obravecina/domain';
import type { EntradaInstantanea } from '@obravecina/ports';
import { regenerarInstantanea } from '../publica/regenerar.js';
import { tareaPaginaPublica } from './cron.js';

/**
 * 007 D-94 camino 3, FR-010: la tarea `pagina_publica` regenera las instantáneas sucias y las de más
 * de `cron.intervalo_horas` horas (las de la semana nueva de las metas). Idempotente.
 */
const AHORA = new Date('2026-12-19T15:00:00Z');
const HORA_MS = 3_600_000;
const obra = (n: number) => `00000000-0000-4000-8000-0000000c${String(n).padStart(4, '0')}`;

function entrada(n: number): EntradaInstantanea {
  return {
    obra: { cui: `DEMO-${n}`, nombre: `Obra ${n}`, estado: 'activa', municipalidad: 'Muni' },
    ficha: null,
    resultados: {
      obra: { base: 0, pocasOpiniones: true, promedio: null, distribucion: null, temasTop: null },
      puntos: {},
    },
    temas: [],
    puntos: [],
    fotos: [],
    respuestas: [],
    preguntasFrecuentes: [],
  };
}

async function preparar(cantidad: number) {
  const reloj = new RelojFijo(AHORA);
  const paginaPublica = new RepositorioPaginaPublicaEnMemoria();
  for (let n = 1; n <= cantidad; n++) {
    paginaPublica.sembrarObra(obra(n), `DEMO-${n}`, 'activa', entrada(n));
    await regenerarInstantanea({ paginaPublica, reloj }, obra(n));
  }
  return { reloj, paginaPublica, tarea: tareaPaginaPublica({ paginaPublica, reloj }) };
}

const version = async (t: Awaited<ReturnType<typeof preparar>>, n: number) =>
  (await t.paginaPublica.leer(`DEMO-${n}`))?.version;

describe('T058 tarea pagina_publica (D-94 camino 3)', () => {
  it('se llama pagina_publica y sin nada sucio ni viejo devuelve 0', async () => {
    const t = await preparar(2);
    expect(t.tarea.nombre).toBe('pagina_publica');
    expect(await t.tarea.correr(AHORA)).toBe(0);
    expect(await version(t, 1)).toBe(1);
  });

  it('regenera las sucias', async () => {
    const t = await preparar(3);
    await t.paginaPublica.marcarSucia(obra(2), AHORA);
    expect(await t.tarea.correr(AHORA)).toBe(1);
    expect([await version(t, 1), await version(t, 2), await version(t, 3)]).toEqual([1, 2, 1]);
    expect((await t.paginaPublica.leer('DEMO-2'))?.sucia).toBe(false);
  });

  it('regenera las de más de cron.intervalo_horas horas, no las más nuevas', async () => {
    const t = await preparar(2);
    const horas = numeroVigente('cron.intervalo_horas');
    const despues = new Date(AHORA.getTime() + horas * HORA_MS + 1);
    expect(await t.tarea.correr(new Date(AHORA.getTime() + (horas - 1) * HORA_MS))).toBe(0);
    expect(await t.tarea.correr(despues)).toBe(2);
  });

  it('es idempotente: la segunda corrida ya no encuentra nada', async () => {
    const t = await preparar(2);
    await t.paginaPublica.marcarSucia(obra(1), AHORA);
    expect(await t.tarea.correr(AHORA)).toBe(1);
    expect(await t.tarea.correr(AHORA)).toBe(0);
    expect(await version(t, 1)).toBe(2);
  });

  it('una obra que falla no frena a las demás', async () => {
    const t = await preparar(3);
    for (const n of [1, 2, 3]) await t.paginaPublica.marcarSucia(obra(n), AHORA);
    const original = t.paginaPublica.entradaInstantanea.bind(t.paginaPublica);
    t.paginaPublica.entradaInstantanea = async (id) => {
      if (id === obra(2)) throw new Error('falla');
      return original(id);
    };
    expect(await t.tarea.correr(AHORA)).toBe(2);
    expect([await version(t, 1), await version(t, 2), await version(t, 3)]).toEqual([2, 1, 2]);
    expect((await t.paginaPublica.leer('DEMO-2'))?.sucia).toBe(true);
  });
});
