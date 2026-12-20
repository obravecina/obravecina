import { RelojFijo, RepositorioPaginaPublicaEnMemoria } from '@obravecina/adapters-local';
import type { EntradaInstantanea, RepositorioPaginaPublica } from '@obravecina/ports';
import { describe, expect, it } from 'vitest';
import { regenerarInstantanea } from './regenerar.js';

const OBRA = '00000000-0000-4000-8000-000000000001';
const ENTRADA: EntradaInstantanea = {
  obra: { cui: 'DEMO-0001', nombre: 'Obra', estado: 'activa', municipalidad: 'Muni' },
  ficha: null,
  resultados: {
    obra: { base: 0, pocasOpiniones: true, promedio: null, distribucion: null, temasTop: null },
    puntos: {},
  },
  temas: [],
  puntos: [{ id: 'p1', codigo: 'K7MPQ2RX', nombre: 'Esquina', estado: 'activo' }],
  fotos: [],
  respuestas: [],
  preguntasFrecuentes: [],
};

function preparar() {
  const repo = new RepositorioPaginaPublicaEnMemoria();
  repo.sembrarObra(OBRA, 'DEMO-0001', 'activa', ENTRADA);
  const reloj = new RelojFijo(new Date('2026-12-19T15:00:00Z'));
  return { repo, reloj };
}

describe('regenerarInstantanea (FR-010, D-94)', () => {
  it('FR-010: sin fila la crea (versión 1) y con fila sube la versión', async () => {
    const { repo, reloj } = preparar();
    const primera = await regenerarInstantanea({ paginaPublica: repo, reloj }, OBRA);
    expect(primera.estado).toBe('regenerada');
    expect(primera.fila?.version).toBe(1);
    expect(primera.fila?.datos.puntos.map((p) => p.codigo)).toEqual(['K7MPQ2RX']);
    const segunda = await regenerarInstantanea({ paginaPublica: repo, reloj }, OBRA);
    expect(segunda.fila?.version).toBe(2);
  });

  it('D-105: una obra inactiva no se regenera ni deja fila', async () => {
    const { repo, reloj } = preparar();
    repo.cambiarEstadoObra(OBRA, 'inactiva');
    const r = await regenerarInstantanea({ paginaPublica: repo, reloj }, OBRA);
    expect(r).toEqual({ estado: 'sin_obra', fila: undefined });
    repo.cambiarEstadoObra(OBRA, 'activa');
    expect(await repo.leer('DEMO-0001')).toBeUndefined();
  });

  it('D-94: si otra instancia regeneró primero, devuelve la suya', async () => {
    const { repo, reloj } = preparar();
    await regenerarInstantanea({ paginaPublica: repo, reloj }, OBRA);
    // Otra instancia guarda justo después de que esta leyó la versión 1.
    const conCarrera: RepositorioPaginaPublica = {
      leer: (cui) => repo.leer(cui),
      entradaInstantanea: (id) => repo.entradaInstantanea(id),
      guardar: async (id, cui, datos, version) => {
        await repo.guardar(id, cui, datos, version);
        return repo.guardar(id, cui, datos, version);
      },
      marcarSucia: (id, ahora) => repo.marcarSucia(id, ahora),
      porRegenerar: (a, h) => repo.porRegenerar(a, h),
      obraDeCaptura: (id) => repo.obraDeCaptura(id),
      obraDePunto: (id) => repo.obraDePunto(id),
      listar: (desde, limite) => repo.listar(desde, limite),
      obraDeCui: (cui) => repo.obraDeCui(cui),
    };
    const r = await regenerarInstantanea({ paginaPublica: conCarrera, reloj }, OBRA);
    expect(r.estado).toBe('otra_instancia');
    expect(r.fila?.version).toBe(2);
  });

  it('FR-010: un error al armar deja sucia la anterior, la devuelve y no lanza', async () => {
    const { repo, reloj } = preparar();
    await regenerarInstantanea({ paginaPublica: repo, reloj }, OBRA);
    const rota: RepositorioPaginaPublica = {
      leer: (cui) => repo.leer(cui),
      entradaInstantanea: async () => {
        throw new Error('la base no responde');
      },
      guardar: (...a) => repo.guardar(...a),
      marcarSucia: (id, ahora) => repo.marcarSucia(id, ahora),
      porRegenerar: (a, h) => repo.porRegenerar(a, h),
      obraDeCaptura: (id) => repo.obraDeCaptura(id),
      obraDePunto: (id) => repo.obraDePunto(id),
      listar: (desde, limite) => repo.listar(desde, limite),
      obraDeCui: (cui) => repo.obraDeCui(cui),
    };
    // El error ocurre antes de saber el cui: igual queda sucia y se responde sin lanzar.
    const r = await regenerarInstantanea({ paginaPublica: rota, reloj }, OBRA);
    expect(r.estado).toBe('fallo');
    const fila = await repo.leer('DEMO-0001');
    expect(fila?.sucia).toBe(true);
    expect(fila?.suciaDesde).toEqual(reloj.ahora());
    expect(fila?.version).toBe(1);
  });

  it('FR-010: un error al guardar devuelve la instantánea anterior y la deja sucia', async () => {
    const { repo, reloj } = preparar();
    await regenerarInstantanea({ paginaPublica: repo, reloj }, OBRA);
    const rota: RepositorioPaginaPublica = {
      leer: (cui) => repo.leer(cui),
      entradaInstantanea: (id) => repo.entradaInstantanea(id),
      guardar: async () => {
        throw new Error('la base no responde');
      },
      marcarSucia: (id, ahora) => repo.marcarSucia(id, ahora),
      porRegenerar: (a, h) => repo.porRegenerar(a, h),
      obraDeCaptura: (id) => repo.obraDeCaptura(id),
      obraDePunto: (id) => repo.obraDePunto(id),
      listar: (desde, limite) => repo.listar(desde, limite),
      obraDeCui: (cui) => repo.obraDeCui(cui),
    };
    const r = await regenerarInstantanea({ paginaPublica: rota, reloj }, OBRA);
    expect(r.estado).toBe('fallo');
    expect(r.fila?.version).toBe(1);
    expect((await repo.leer('DEMO-0001'))?.sucia).toBe(true);
  });

  it('FR-010: si ni marcarSucia funciona, tampoco lanza', async () => {
    const { repo, reloj } = preparar();
    const rota: RepositorioPaginaPublica = {
      leer: async () => {
        throw new Error('sin base');
      },
      entradaInstantanea: (id) => repo.entradaInstantanea(id),
      guardar: (...a) => repo.guardar(...a),
      marcarSucia: async () => {
        throw new Error('sin base');
      },
      porRegenerar: (a, h) => repo.porRegenerar(a, h),
      obraDeCaptura: (id) => repo.obraDeCaptura(id),
      obraDePunto: (id) => repo.obraDePunto(id),
      listar: (desde, limite) => repo.listar(desde, limite),
      obraDeCui: (cui) => repo.obraDeCui(cui),
    };
    await expect(regenerarInstantanea({ paginaPublica: rota, reloj }, OBRA)).resolves.toEqual({
      estado: 'fallo',
      fila: undefined,
    });
  });
});
