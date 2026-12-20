import { armarInstantanea } from '@obravecina/domain';
import type { EntradaInstantanea } from '@obravecina/ports';
import { describe, expect, it } from 'vitest';
import type { DependenciasV1 } from './dependencias.js';
import { crearRutasPublica } from './publica.js';
import { prepararPublica } from './prueba-panel-publica.js';

/** 010 FR-015: `GET /api/v1/publica/obras`, lista paginada de obras visibles. */

const PARAMS = { minimoPublicar: 10, rachaMinSemanas: 2 };
const AHORA = new Date('2026-12-20T15:00:00Z');
const cui = (n: number) => String(2000000 + n);
const id = (n: number) => `00000000-0000-4000-8000-0000000002${String(n).padStart(2, '0')}`;

function entrada(n: number, demostracion = false): EntradaInstantanea {
  return {
    obra: {
      cui: cui(n),
      nombre: `Obra ${n}`,
      estado: 'activa',
      municipalidad: 'Muni',
      demostracion,
    },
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

async function conObras(cuantas: number) {
  const t = prepararPublica();
  for (let n = 1; n <= cuantas; n++) {
    const e = entrada(n, n === 1);
    t.paginaPublica.sembrarObra(id(n), cui(n), 'activa', e);
    await t.paginaPublica.guardar(id(n), cui(n), armarInstantanea(e, AHORA, PARAMS), null);
  }
  return t;
}

interface Lista {
  obras: { cui: string; demostracion: boolean }[];
  siguiente: string | null;
}

describe('FR-015 GET /publica/obras', () => {
  it('200 con 12 por página, siguiente y cabeceras de la 007, sin cookies ni ETag', async () => {
    const t = await conObras(14);
    const r = await t.app.request('/api/v1/publica/obras');
    expect(r.status).toBe(200);
    expect(r.headers.get('set-cookie')).toBeNull();
    expect(r.headers.get('etag')).toBeNull();
    expect(r.headers.get('cache-control')).toBe(
      'public, max-age=60, s-maxage=240, stale-if-error=86400',
    );
    expect(r.headers.get('access-control-allow-origin')).toBe('*');
    expect(r.headers.get('cross-origin-resource-policy')).toBe('cross-origin');
    const cuerpo = (await r.json()) as Lista;
    expect(cuerpo.obras).toHaveLength(12);
    expect(cuerpo.obras[0]?.cui).toBe(cui(1));
    expect(cuerpo.obras[0]?.demostracion).toBe(true);
    expect(cuerpo.siguiente).toBe(cui(12));
  });

  it('la página siguiente sigue el cursor y la última trae siguiente null', async () => {
    const t = await conObras(14);
    const r = await t.app.request(`/api/v1/publica/obras?desde=${cui(12)}`);
    expect(r.status).toBe(200);
    const cuerpo = (await r.json()) as Lista;
    expect(cuerpo.obras.map((o) => o.cui)).toEqual([cui(13), cui(14)]);
    expect(cuerpo.siguiente).toBeNull();
  });

  it('con exactamente 12 obras no hay siguiente', async () => {
    const t = await conObras(12);
    const cuerpo = (await (await t.app.request('/api/v1/publica/obras')).json()) as Lista;
    expect(cuerpo.obras).toHaveLength(12);
    expect(cuerpo.siguiente).toBeNull();
  });

  it('sin obras, 200 con lista vacía', async () => {
    const t = prepararPublica();
    const r = await t.app.request('/api/v1/publica/obras');
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ obras: [], siguiente: null });
  });

  it('400 pedido_invalido si desde no cumple el patrón de ningún país', async () => {
    const t = await conObras(2);
    for (const malo of ['abc', '12', '12345678', '1234567;x', `${'9'.repeat(65)}`]) {
      const r = await t.app.request(`/api/v1/publica/obras?desde=${encodeURIComponent(malo)}`);
      expect(r.status).toBe(400);
      expect(await r.json()).toMatchObject({ codigo: 'pedido_invalido' });
    }
  });

  it('404 si la instalación no tiene página pública', async () => {
    const r = await crearRutasPublica({} as DependenciasV1).request('/obras');
    expect(r.status).toBe(404);
    expect(await r.json()).toMatchObject({ codigo: 'no_encontrado' });
  });

  it('503 no_disponible si el repositorio falla', async () => {
    const t = await conObras(1);
    t.paginaPublica.listar = async () => {
      throw new Error('base caída');
    };
    const r = await t.app.request('/api/v1/publica/obras');
    expect(r.status).toBe(503);
    expect(await r.json()).toMatchObject({ codigo: 'no_disponible' });
  });
});
