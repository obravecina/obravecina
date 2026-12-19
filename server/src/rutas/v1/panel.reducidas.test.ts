import { describe, expect, it } from 'vitest';
import { objetoReducido } from '@obravecina/domain';
import { CAP_A, CUI, prepararPublica } from './prueba-panel-publica.js';

/** 007 FR-018, SC-003, D-96: al aprobar una foto se crean sus dos versiones livianas. */
describe('T024 versiones livianas al aprobar (FR-018, D-96)', () => {
  it('FR-018: crea 480 y 1280 una sola vez, con clave de 22 caracteres y su fila', async () => {
    const t = prepararPublica();
    await t.fotoPorAprobar(CAP_A);
    const r = await t.enviar('mod', `/fotos/${CAP_A}/aprobar`);
    expect(r.status).toBe(200);
    const version = await t.reducidas.deCaptura(CAP_A);
    expect(version?.clave).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(version?.anchos).toEqual([480, 1280]);
    for (const ancho of [480, 1280]) {
      expect(await t.almacen.existe(objetoReducido(version?.clave ?? '', ancho))).toBe(true);
    }
    expect(t.reductor.llamadas.map((l) => l.anchoPx)).toEqual([480, 1280]);
    expect((await t.paginaPublica.leer(CUI))?.datos.puntos[0]?.cuadros).toHaveLength(1);
  });

  it('FR-018: aprobar dos veces no duplica (la segunda es 409 y no genera nada)', async () => {
    const t = prepararPublica();
    await t.fotoPorAprobar(CAP_A);
    expect((await t.enviar('mod', `/fotos/${CAP_A}/aprobar`)).status).toBe(200);
    const clave = (await t.reducidas.deCaptura(CAP_A))?.clave;
    expect((await t.enviar('mod', `/fotos/${CAP_A}/aprobar`)).status).toBe(409);
    expect((await t.reducidas.deCaptura(CAP_A))?.clave).toBe(clave);
    expect(t.reductor.llamadas).toHaveLength(2);
  });

  it('FR-010: si falla el reductor la aprobación queda hecha y la instantánea queda sucia', async () => {
    const t = prepararPublica();
    // Una instantánea previa: así hay fila que marcar sucia.
    await t.paginaPublica.guardar(
      '00000000-0000-4000-8000-000000000100',
      CUI,
      {
        obra: { cui: CUI, nombre: 'Obra', estado: 'activa', municipalidad: 'Muni' },
        ficha: null,
        resultado: {
          base: 0,
          pocasOpiniones: true,
          promedio: null,
          distribucion: null,
          temasTop: null,
        },
        temas: [],
        puntos: [],
        respuestas: [],
        preguntasFrecuentes: [],
        metas: [],
        generadaEn: '2026-12-15T15:00:00.000Z',
      },
      null,
    );
    await t.fotoPorAprobar(CAP_A);
    t.reductor.falla = true;
    const r = await t.enviar('mod', `/fotos/${CAP_A}/aprobar`);
    expect(r.status).toBe(200);
    expect(t.capturas.get(CAP_A)?.estado).toBe('aprobada');
    expect(await t.reducidas.deCaptura(CAP_A)).toBeUndefined();
    expect((await t.paginaPublica.leer(CUI))?.sucia).toBe(true);
  });

  it('FR-018: la foto de aprobadas/ no se publica; solo los objetos reducidos', async () => {
    const t = prepararPublica();
    await t.fotoPorAprobar(CAP_A);
    await t.enviar('mod', `/fotos/${CAP_A}/aprobar`);
    const version = await t.reducidas.deCaptura(CAP_A);
    const r = await t.app.request(`/api/v1/publica/imagenes/${version?.clave}-480.webp`);
    expect(r.status).toBe(200);
    const original = await t.app.request(`/api/v1/publica/imagenes/${CAP_A}.webp`);
    expect(original.status).toBe(404);
    const datos = JSON.stringify((await t.paginaPublica.leer(CUI))?.datos);
    expect(datos).not.toContain('aprobadas/');
    expect(datos).not.toContain(CAP_A);
  });
});
