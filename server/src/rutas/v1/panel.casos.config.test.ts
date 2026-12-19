import { describe, expect, it } from 'vitest';
import { montar } from './prueba-apoyo.js';
import { OBRA_ID, prepararCasos } from './prueba-panel-casos.js';

/**
 * T058: canales oficiales y palabras clave de la municipalidad (006 FR-009, FR-019, FR-022; D-75).
 * Solo administración edita; todo cambio queda en la auditoría sin el texto de ningún caso.
 */

const palabra = { termino: 'chanchullo', idioma: 'es', tipo: 'sensible' };
const canal = {
  tipo: 'denuncia',
  nombreEs: 'Oficina de integridad',
  nombreEn: 'Integrity office',
  telefono: '+51 1 555 0100',
  enlace: 'https://example.test/denuncias',
  orden: 1,
  activo: true,
};

interface ListaPalabras {
  porDefecto: { termino: string; idioma: string; tipo: string }[];
  agregadas: { id: string; termino: string; idioma: string; tipo: string }[];
}

describe('FR-022: palabras clave de la municipalidad', () => {
  it('FR-022: administración agrega y retira palabras propias, y queda auditado', async () => {
    const t = prepararCasos();
    const r = await t.enviar('admin', '/municipalidad/palabras-clave', palabra);
    expect(r.status).toBe(201);
    const lista = (await (
      await t.leer('admin', '/municipalidad/palabras-clave')
    ).json()) as ListaPalabras;
    expect(lista.porDefecto.length).toBeGreaterThan(0);
    expect(lista.agregadas.map((p) => p.termino)).toEqual(['chanchullo']);
    const id = lista.agregadas[0]?.id ?? '';

    const retira = await t.enviar('admin', `/municipalidad/palabras-clave/${id}/retirar`);
    expect(retira.status).toBe(200);
    const despues = (await (
      await t.leer('admin', '/municipalidad/palabras-clave')
    ).json()) as ListaPalabras;
    expect(despues.agregadas).toEqual([]);
    expect((await t.enviar('admin', `/municipalidad/palabras-clave/${id}/retirar`)).status).toBe(
      404,
    );

    const acciones = t.auditoria.map((a) => a.accion);
    expect(acciones).toContain('palabra_clave.agregada');
    expect(acciones).toContain('palabra_clave.retirada');
    for (const a of t.auditoria) expect(JSON.stringify(a)).not.toMatch(/Pidieron|denunciar/);
  });

  it('D-75: retirar una palabra del dominio responde 409 y la lista por defecto no cambia', async () => {
    const t = prepararCasos();
    const antes = (await (
      await t.leer('admin', '/municipalidad/palabras-clave')
    ).json()) as ListaPalabras;
    const r = await t.enviar(
      'admin',
      `/municipalidad/palabras-clave/${encodeURIComponent('coima')}/retirar`,
    );
    expect(r.status).toBe(409);
    const despues = (await (
      await t.leer('admin', '/municipalidad/palabras-clave')
    ).json()) as ListaPalabras;
    expect(despues.porDefecto).toEqual(antes.porDefecto);
  });

  it('FR-022: un término demasiado corto, un tipo o un campo que sobra se rechazan', async () => {
    const t = prepararCasos();
    for (const malo of [
      { ...palabra, termino: 'a' },
      { ...palabra, tipo: 'otro' },
      { ...palabra, idioma: 'fr' },
      { ...palabra, extra: 1 },
    ]) {
      expect((await t.enviar('admin', '/municipalidad/palabras-clave', malo)).status).toBe(400);
    }
  });

  it('FR-022: lectura y moderación no editan palabras ni canales', async () => {
    const t = prepararCasos();
    for (const rol of ['lect', 'mod']) {
      expect((await t.enviar(rol, '/municipalidad/palabras-clave', palabra)).status).toBe(403);
      expect((await t.enviar(rol, '/municipalidad/canales', [canal], 'PUT')).status).toBe(403);
      expect((await t.leer(rol, '/municipalidad/palabras-clave')).status).toBe(403);
    }
    expect(t.auditoria).toEqual([]);
  });
});

describe('FR-009 FR-019: canales oficiales', () => {
  it('FR-019: administración configura los canales y queda auditado', async () => {
    const t = prepararCasos();
    const r = await t.enviar('admin', '/municipalidad/canales', [canal], 'PUT');
    expect(r.status).toBe(200);
    const guardados = (await r.json()) as { id: string; tipo: string }[];
    expect(guardados.map((c) => c.tipo)).toEqual(['denuncia']);
    expect(t.auditoria.map((a) => a.accion)).toContain('canales.configurados');
    expect(JSON.stringify(t.auditoria)).not.toContain('example.test');
  });

  it('FR-019: un canal sin teléfono ni enlace, o con enlace que no es https, se rechaza', async () => {
    const t = prepararCasos();
    for (const malo of [
      { ...canal, telefono: null, enlace: null },
      { ...canal, enlace: 'http://example.test' },
      { ...canal, tipo: 'otro' },
    ]) {
      expect((await t.enviar('admin', '/municipalidad/canales', [malo], 'PUT')).status).toBe(400);
    }
  });

  it('FR-009 FR-019: GET /v1/municipalidades/{id}/canales da los canales activos más los teléfonos del país', async () => {
    const m = montar();
    m.casos.sembrarCanal(m.municipalidadId, {
      tipo: 'denuncia',
      tema: null,
      nombreEs: 'Denuncias',
      nombreEn: 'Reports',
      telefono: null,
      enlace: 'https://example.test/denuncias',
      orden: 1,
      activo: true,
    });
    m.casos.sembrarCanal(m.municipalidadId, {
      tipo: 'general',
      tema: null,
      nombreEs: 'Oculto',
      nombreEn: 'Hidden',
      telefono: '+51 1 555 0199',
      enlace: null,
      orden: 2,
      activo: false,
    });
    const r = await m.app.request(`/api/v1/municipalidades/${m.municipalidadId}/canales`);
    expect(r.status).toBe(200);
    expect(r.headers.get('cache-control')).toContain('max-age=3600');
    const canales = (await r.json()) as { tipo: string; nombreEs: string; telefono?: string }[];
    expect(canales.filter((c) => c.tipo === 'emergencia').map((c) => c.telefono)).toEqual([
      '105',
      '116',
      '106',
    ]);
    expect(canales.map((c) => c.nombreEs)).toContain('Denuncias');
    expect(canales.map((c) => c.nombreEs)).not.toContain('Oculto');
  });

  it('FR-009: la PWA pide los mismos canales por el CUI de la obra', async () => {
    const m = montar();
    const r = await m.app.request('/api/v1/obras/1234567/canales');
    expect(r.status).toBe(200);
    const canales = (await r.json()) as { tipo: string }[];
    expect(canales.filter((c) => c.tipo === 'emergencia')).toHaveLength(3);
    expect((await m.app.request('/api/v1/obras/9999999/canales')).status).toBe(404);
  });

  it('FR-009: una municipalidad con un id que no es uuid da 404', async () => {
    const m = montar();
    expect((await m.app.request('/api/v1/municipalidades/no-es-uuid/canales')).status).toBe(404);
  });
});

describe('FR-022: los totales cuentan por barrera', () => {
  it('cuenta los derivados por botón, por lista e indeterminado, sin texto', async () => {
    const t = prepararCasos();
    t.sembrar({
      pregunta: 'La lista no cargó',
      marca: 'sensible',
      barrera: 'indeterminado',
      requierePersona: true,
      estado: 'atencion_personal',
    });
    const r = await t.leer('lect', `/obras/${OBRA_ID}/casos/totales`);
    const totales = (await r.json()) as {
      derivadosPorBarrera: { boton: number; lista: number; indeterminado: number };
    };
    expect(totales.derivadosPorBarrera).toEqual({ boton: 1, lista: 1, indeterminado: 1 });
    expect(JSON.stringify(totales)).not.toContain('cargó');
  });
});
