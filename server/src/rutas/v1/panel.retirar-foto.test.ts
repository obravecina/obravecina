import { describe, expect, it } from 'vitest';
import { objetoReducido } from '@obravecina/domain';
import {
  CAP_A,
  CAP_B,
  CAP_OTRA_MUNI,
  CUI,
  OTRA_MUNICIPALIDAD,
  prepararPublica,
} from './prueba-panel-publica.js';

/** 007 D-104, FR-010, principio III: retirar una foto ya publicada. */
async function conFotoPublicada() {
  const t = prepararPublica();
  await t.fotoPublicada(CAP_A);
  const version = await t.reducidas.deCaptura(CAP_A);
  if (!version) throw new Error('la foto no quedó publicada');
  return { t, version };
}

describe('T025 retirar una foto aprobada (D-104)', () => {
  it('moderación: 200, auditoría con motivo, objetos y fila borrados, imagen 404, cuadro fuera', async () => {
    const { t, version } = await conFotoPublicada();
    const antes = await t.app.request(`/api/v1/publica/imagenes/${version.clave}-480.webp`);
    expect(antes.status).toBe(200);
    expect((await t.paginaPublica.leer(CUI))?.datos.puntos[0]?.cuadros).toHaveLength(1);

    const r = await t.enviar('mod', `/fotos/${CAP_A}/retirar`, { motivo: 'Se ve a una persona' });
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ estado: 'retirada' });

    const accion = t.auditoria.find((a) => a.accion === 'foto.retirada');
    expect(accion).toMatchObject({ elemento_id: CAP_A, motivo: 'Se ve a una persona' });
    for (const ancho of version.anchos) {
      expect(await t.almacen.existe(objetoReducido(version.clave, ancho))).toBe(false);
    }
    expect(await t.reducidas.deCaptura(CAP_A)).toBeUndefined();
    const despues = await t.app.request(`/api/v1/publica/imagenes/${version.clave}-480.webp`);
    expect(despues.status).toBe(404);
    expect((await t.paginaPublica.leer(CUI))?.datos.puntos[0]?.cuadros).toHaveLength(0);
    // La foto de aprobadas/ se conserva para la auditoría (D-08).
    expect(await t.almacen.existe(`aprobadas/${CAP_A}.webp`)).toBe(true);
  });

  it('administración también puede; lectura recibe 403 y no cambia nada', async () => {
    const { t } = await conFotoPublicada();
    const lectura = await t.enviar('lect', `/fotos/${CAP_A}/retirar`, { motivo: 'x' });
    expect(lectura.status).toBe(403);
    expect(t.capturas.get(CAP_A)?.estado).toBe('aprobada');
    const admin = await t.enviar('admin', `/fotos/${CAP_A}/retirar`, { motivo: 'x' });
    expect(admin.status).toBe(200);
  });

  it('sin motivo, motivo vacío o más largo que el máximo del catálogo: 400', async () => {
    const { t } = await conFotoPublicada();
    expect((await t.enviar('mod', `/fotos/${CAP_A}/retirar`, {})).status).toBe(400);
    expect((await t.enviar('mod', `/fotos/${CAP_A}/retirar`, { motivo: '   ' })).status).toBe(400);
    const largo = 'x'.repeat(281);
    expect((await t.enviar('mod', `/fotos/${CAP_A}/retirar`, { motivo: largo })).status).toBe(400);
    expect(t.capturas.get(CAP_A)?.estado).toBe('aprobada');
    const justo = 'x'.repeat(280);
    expect((await t.enviar('mod', `/fotos/${CAP_A}/retirar`, { motivo: justo })).status).toBe(200);
  });

  it('una captura que no está aprobada: 409 ya_moderado', async () => {
    const t = prepararPublica();
    t.sembrarCaptura(CAP_B, 'revisada');
    const r = await t.enviar('mod', `/fotos/${CAP_B}/retirar`, { motivo: 'x' });
    expect(r.status).toBe(409);
    expect(await r.json()).toMatchObject({ codigo: 'ya_moderado' });
  });

  it('una foto de otra municipalidad: 404', async () => {
    const t = prepararPublica();
    t.sembrarCaptura(CAP_OTRA_MUNI, 'aprobada', { municipalidadId: OTRA_MUNICIPALIDAD });
    const r = await t.enviar('mod', `/fotos/${CAP_OTRA_MUNI}/retirar`, { motivo: 'x' });
    expect(r.status).toBe(404);
    expect(t.capturas.get(CAP_OTRA_MUNI)?.estado).toBe('aprobada');
  });

  it('si falla el borrado del objeto, la imagen igual responde 404 porque la fila ya no está', async () => {
    const { t, version } = await conFotoPublicada();
    const borrar = t.almacen.borrar.bind(t.almacen);
    t.almacen.borrar = async (objeto: string) => {
      if (objeto.startsWith('reducidas/')) throw new Error('falla de prueba');
      return borrar(objeto);
    };
    const r = await t.enviar('mod', `/fotos/${CAP_A}/retirar`, { motivo: 'x' });
    expect(r.status).toBe(200);
    expect(await t.almacen.existe(objetoReducido(version.clave, 480))).toBe(true);
    const img = await t.app.request(`/api/v1/publica/imagenes/${version.clave}-480.webp`);
    expect(img.status).toBe(404);
  });
});
