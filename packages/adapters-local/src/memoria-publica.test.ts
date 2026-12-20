import type { EntradaInstantanea } from '@obravecina/ports';
import { armarInstantanea } from '@obravecina/domain';
import { describe, expect, it } from 'vitest';
import { RepositorioPaginaPublicaEnMemoria, RepositorioReducidasEnMemoria } from './index.js';

const OBRA = '00000000-0000-4000-8000-000000000001';
const PARAMS = { minimoPublicar: 10, rachaMinSemanas: 2 };
const ENTRADA: EntradaInstantanea = {
  obra: { cui: 'DEMO-0001', nombre: 'Obra', estado: 'activa', municipalidad: 'Muni' },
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
const ahora = new Date('2026-12-19T15:00:00Z');
const datos = () => armarInstantanea(ENTRADA, ahora, PARAMS);

function repo(estado: 'activa' | 'terminada' | 'inactiva' = 'activa') {
  const r = new RepositorioPaginaPublicaEnMemoria();
  r.sembrarObra(OBRA, 'DEMO-0001', estado, ENTRADA);
  return r;
}

describe('RepositorioPaginaPublicaEnMemoria (FR-009, FR-010, D-93, D-94)', () => {
  it('FR-009: sin fila no hay instantánea; la primera guardada tiene versión 1', async () => {
    const r = repo();
    expect(await r.leer('DEMO-0001')).toBeUndefined();
    expect(await r.guardar(OBRA, 'DEMO-0001', datos(), null)).toBe(true);
    const fila = await r.leer('DEMO-0001');
    expect(fila?.version).toBe(1);
    expect(fila?.sucia).toBe(false);
  });

  it('D-94: el control de carrera (CAS) deja ganar solo a una instancia', async () => {
    const r = repo();
    await r.guardar(OBRA, 'DEMO-0001', datos(), null);
    expect(await r.guardar(OBRA, 'DEMO-0001', datos(), null)).toBe(false);
    expect(await r.guardar(OBRA, 'DEMO-0001', datos(), 1)).toBe(true);
    expect(await r.guardar(OBRA, 'DEMO-0001', datos(), 1)).toBe(false);
    expect((await r.leer('DEMO-0001'))?.version).toBe(2);
  });

  it('D-93: una obra inactiva no se lee ni se regenera (igual que la RLS)', async () => {
    const r = repo('activa');
    await r.guardar(OBRA, 'DEMO-0001', datos(), null);
    r.cambiarEstadoObra(OBRA, 'inactiva');
    expect(await r.leer('DEMO-0001')).toBeUndefined();
    expect(await r.entradaInstantanea(OBRA)).toBeUndefined();
    r.cambiarEstadoObra(OBRA, 'terminada');
    expect(await r.leer('DEMO-0001')).toBeDefined();
    expect(await r.entradaInstantanea(OBRA)).toBeDefined();
  });

  it('D-94: marcarSucia conserva la primera fecha y guardar la limpia', async () => {
    const r = repo();
    await r.guardar(OBRA, 'DEMO-0001', datos(), null);
    await r.marcarSucia(OBRA, ahora);
    await r.marcarSucia(OBRA, new Date(ahora.getTime() + 60_000));
    const sucia = await r.leer('DEMO-0001');
    expect(sucia?.sucia).toBe(true);
    expect(sucia?.suciaDesde).toEqual(ahora);
    await r.guardar(OBRA, 'DEMO-0001', datos(), 1);
    expect((await r.leer('DEMO-0001'))?.sucia).toBe(false);
  });

  it('D-94: porRegenerar trae las sucias y las más viejas que el máximo', async () => {
    const r = repo();
    await r.guardar(OBRA, 'DEMO-0001', datos(), null);
    expect(await r.porRegenerar(ahora, 6)).toEqual([]);
    expect(await r.porRegenerar(new Date(ahora.getTime() + 7 * 3_600_000), 6)).toEqual([OBRA]);
    await r.marcarSucia(OBRA, ahora);
    expect(await r.porRegenerar(ahora, 6)).toEqual([OBRA]);
  });

  it('obraDeCaptura y obraDePunto resuelven la obra', async () => {
    const r = repo();
    r.sembrarCaptura('c1', OBRA);
    r.sembrarPunto('p1', OBRA);
    expect(await r.obraDeCaptura('c1')).toBe(OBRA);
    expect(await r.obraDePunto('p1')).toBe(OBRA);
    expect(await r.obraDeCaptura('x')).toBeUndefined();
  });
});

describe('RepositorioPaginaPublicaEnMemoria.listar (010 FR-015)', () => {
  const ID = (n: number) => `00000000-0000-4000-8000-00000000010${n}`;
  async function conObras(estados: ('activa' | 'terminada' | 'inactiva')[]) {
    const r = new RepositorioPaginaPublicaEnMemoria();
    for (const [i, estado] of estados.entries()) {
      const cui = String(1000000 + i);
      r.sembrarObra(ID(i), cui, estado, { ...ENTRADA, obra: { ...ENTRADA.obra, cui } });
      await r.guardar(ID(i), cui, { ...datos(), obra: { ...datos().obra, cui } }, null);
    }
    return r;
  }

  it('FR-015: ordena por CUI ascendente, con cursor exclusivo y el límite pedido', async () => {
    const r = await conObras(['activa', 'activa', 'terminada', 'activa']);
    expect((await r.listar(undefined, 3)).map((f) => f.datos.obra.cui)).toEqual([
      '1000000',
      '1000001',
      '1000002',
    ]);
    expect((await r.listar('1000001', 10)).map((f) => f.datos.obra.cui)).toEqual([
      '1000002',
      '1000003',
    ]);
  });

  it('FR-015: no lista obras inactivas ni obras sin instantánea', async () => {
    const r = await conObras(['activa', 'inactiva', 'terminada']);
    r.sembrarObra(ID(9), '1000009', 'activa', ENTRADA);
    expect((await r.listar(undefined, 10)).map((f) => f.datos.obra.cui)).toEqual([
      '1000000',
      '1000002',
    ]);
  });

  it('FR-016: las filas no traen marcas de control', async () => {
    const r = await conObras(['activa']);
    await r.marcarSucia(ID(0), ahora);
    const [fila] = await r.listar(undefined, 10);
    expect(fila?.sucia).toBe(false);
    expect(fila?.suciaDesde).toBeNull();
  });
});

describe('RepositorioReducidasEnMemoria (FR-018, D-96)', () => {
  const CLAVE = 'AAAAAAAAAAAAAAAAAAAAAA';

  it('FR-018: guarda, busca por clave y por captura, y borra', async () => {
    const r = new RepositorioReducidasEnMemoria();
    await r.guardar('c1', CLAVE, [480, 1280]);
    expect(await r.porClave(CLAVE)).toEqual({ capturaId: 'c1' });
    expect(await r.deCaptura('c1')).toEqual({ clave: CLAVE, anchos: [480, 1280] });
    await r.borrar('c1');
    expect(await r.porClave(CLAVE)).toBeUndefined();
  });

  it('FR-018: rechaza una clave mal formada o repetida en otra captura', async () => {
    const r = new RepositorioReducidasEnMemoria();
    await expect(r.guardar('c1', 'corta', [480])).rejects.toThrow();
    await r.guardar('c1', CLAVE, [480]);
    await expect(r.guardar('c2', CLAVE, [480])).rejects.toThrow();
  });

  it('D-96: aprobadasSinReducida respeta el límite y deja de listar las ya hechas', async () => {
    const r = new RepositorioReducidasEnMemoria();
    r.sembrarAprobada('c1', 'aprobadas/a.webp');
    r.sembrarAprobada('c2', 'aprobadas/b.webp');
    r.sembrarAprobada('c3', 'aprobadas/c.webp');
    expect(await r.aprobadasSinReducida(2)).toHaveLength(2);
    await r.guardar('c1', CLAVE, [480]);
    const quedan = await r.aprobadasSinReducida(10);
    expect(quedan.map((x) => x.capturaId)).toEqual(['c2', 'c3']);
  });

  it('D-107: clavesDeDemostracion solo trae las de capturas de la demostración', async () => {
    const r = new RepositorioReducidasEnMemoria();
    r.sembrarAprobada('c1', 'aprobadas/a.webp', true);
    r.sembrarAprobada('c2', 'aprobadas/b.webp', false);
    await r.guardar('c1', CLAVE, [480, 1280]);
    await r.guardar('c2', 'BBBBBBBBBBBBBBBBBBBBBB', [480]);
    expect(await r.clavesDeDemostracion()).toEqual([{ clave: CLAVE, anchos: [480, 1280] }]);
  });
});
