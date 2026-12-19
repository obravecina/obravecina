import { describe, expect, it } from 'vitest';
import {
  AHORA,
  montar,
  OBRA_CUI,
  OTRO_TOKEN,
  pedidoPropuesta,
  posicionFueraDeLaObra,
  TOKEN,
} from './prueba-apoyo.js';

/** T018: reservar una propuesta (005 FR-001, FR-003, FR-005, FR-013, FR-014; D-62). */

interface Reservada {
  id: string;
  secretoSubida: string;
  expiraEn: string;
  subida: { url: string; campos: Record<string, string> };
}

const codigoDe = async (res: Response) => ((await res.json()) as { codigo: string }).codigo;

describe('POST /api/v1/propuestas', () => {
  it('FR-001 FR-005: reserva sin sesión y entrega un secreto de un solo uso, no el código', async () => {
    const m = montar();
    const res = await m.post('/api/v1/propuestas', pedidoPropuesta());
    expect(res.status).toBe(201);
    const r = (await res.json()) as Reservada & Record<string, unknown>;
    expect(r.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(r.secretoSubida).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(r.subida.campos['key']).toMatch(/^cuarentena\/[0-9a-f-]{36}$/);
    expect(new Date(r.expiraEn).getTime()).toBeGreaterThan(AHORA.getTime());
    expect(r['codigo']).toBeUndefined();
    const [fila] = m.propuestas.filas();
    expect(fila).toMatchObject({
      estado: 'reservada',
      fotoEstado: 'reservada',
      rumboOrigen: 'brujula',
    });
    expect(fila?.secretoSubidaHash).not.toBe(r.secretoSubida);
    expect(fila?.codigoHash).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it('FR-013: el motivo pasa por el filtro de datos personales antes de guardarse', async () => {
    const m = montar();
    const res = await m.post(
      '/api/v1/propuestas',
      pedidoPropuesta({ motivo: 'Mi DNI 12345678 y llamen al 987654321 si quieren' }),
    );
    expect(res.status).toBe(201);
    const guardado = m.propuestas.filas()[0]?.motivo ?? '';
    expect(guardado).toContain('[dato oculto]');
    expect(guardado).not.toMatch(/12345678|987654321/);
  });

  it('FR-014: no se guarda token, IP ni huella, ni en la fila ni en el registro', async () => {
    const m = montar();
    const res = await m.post(
      '/api/v1/propuestas',
      pedidoPropuesta({ tokenDispositivo: OTRO_TOKEN }),
    );
    expect(res.status).toBe(201);
    expect(JSON.stringify(m.propuestas.filas())).not.toContain(OTRO_TOKEN);
    expect(JSON.stringify(m.propuestas.cupos())).not.toContain(OTRO_TOKEN);
    expect(JSON.stringify(m.entradas)).not.toContain(OTRO_TOKEN);
    expect(
      Object.keys(m.propuestas.filas()[0] ?? {}).filter((k) => /token|ip|huella|anonimo/i.test(k)),
    ).toEqual([]);
  });

  it('FR-001: un campo de dirección no se acepta', async () => {
    const m = montar();
    const res = await m.post(
      '/api/v1/propuestas',
      pedidoPropuesta({ direccion: 'Av. Ejemplo 123' }),
    );
    expect(res.status).toBe(400);
    expect(m.propuestas.filas()).toHaveLength(0);
  });

  it('FR-003: la obra que no existe responde 404', async () => {
    const m = montar();
    const res = await m.post('/api/v1/propuestas', pedidoPropuesta({ cui: '9999999' }));
    expect(res.status).toBe(404);
    expect(await codigoDe(res)).toBe('obra_no_encontrada');
  });

  it('FR-003: una obra sin área responde 422 obra_sin_area y una cerrada, obra_cerrada', async () => {
    const m = montar();
    const sinArea = await m.post('/api/v1/propuestas', pedidoPropuesta({ cui: '7654321' }));
    expect(sinArea.status).toBe(422);
    expect(await codigoDe(sinArea)).toBe('obra_sin_area');
    const cerrada = await m.post('/api/v1/propuestas', pedidoPropuesta({ cui: '7654322' }));
    expect(cerrada.status).toBe(422);
    expect(await codigoDe(cerrada)).toBe('obra_cerrada');
    expect(m.propuestas.filas()).toHaveLength(0);
  });

  it('FR-003 SC-002: dentro de la obra, demasiado lejos o impreciso se rechaza sin crear nada', async () => {
    const m = montar();
    const casos: [Record<string, unknown>, string][] = [
      [{ lat: -12.1, lng: -77.03, precisionM: 3 }, 'dentro_de_la_obra'],
      [{ ...posicionFueraDeLaObra(350), precisionM: 5 }, 'demasiado_lejos'],
      [{ ...posicionFueraDeLaObra(10), precisionM: 40 }, 'ubicacion_imprecisa'],
    ];
    for (const [cambios, esperado] of casos) {
      const res = await m.post('/api/v1/propuestas', pedidoPropuesta(cambios));
      expect(res.status).toBe(422);
      expect(await codigoDe(res)).toBe(esperado);
    }
    expect(m.propuestas.filas()).toHaveLength(0);
  });

  it('FR-003 SC-002: a 250 m con buen GPS se acepta', async () => {
    const m = montar();
    const u = posicionFueraDeLaObra(250);
    const res = await m.post('/api/v1/propuestas', pedidoPropuesta({ lat: u.lat, lng: u.lng }));
    expect(res.status).toBe(201);
  });

  it('FR-003: el pedido con una ubicación fuera de rango es 400', async () => {
    const m = montar();
    expect((await m.post('/api/v1/propuestas', pedidoPropuesta({ lat: 200 }))).status).toBe(400);
    expect((await m.post('/api/v1/propuestas', pedidoPropuesta({ rumbo: 360 }))).status).toBe(400);
    expect(
      (await m.post('/api/v1/propuestas', pedidoPropuesta({ rumboOrigen: 'otro' }))).status,
    ).toBe(400);
  });

  it('FR-005: un token mal formado es 400', async () => {
    const m = montar();
    expect(
      (await m.post('/api/v1/propuestas', pedidoPropuesta({ tokenDispositivo: 'corto' }))).status,
    ).toBe(400);
  });

  it('FR-016: una propuesta no gasta el cupo hasta confirmar', async () => {
    const m = montar();
    expect((await m.post('/api/v1/propuestas', pedidoPropuesta())).status).toBe(201);
    expect((await m.post('/api/v1/propuestas', pedidoPropuesta())).status).toBe(201);
    expect(m.propuestas.cupos()).toHaveLength(0);
  });
});

describe('GET /api/v1/obras/{cui}/propuestas/disponibilidad', () => {
  it('FR-012: dice si acepta propuestas, el área y los valores vigentes', async () => {
    const m = montar();
    const res = await m.app.request(`/api/v1/obras/${OBRA_CUI}/propuestas/disponibilidad`);
    expect(res.status).toBe(200);
    const d = (await res.json()) as {
      aceptaPropuestas: boolean;
      enMaximo: boolean;
      area: { type: string };
      parametros: { distanciaMaxM: number; motivoMaxCaracteres: number; esperaGpsS: number };
    };
    expect(d).toMatchObject({ aceptaPropuestas: true, enMaximo: false });
    expect(d.area.type).toBe('Polygon');
    expect(d.parametros).toMatchObject({ distanciaMaxM: 300, motivoMaxCaracteres: 200 });
    expect(d.parametros.esperaGpsS).toBeGreaterThan(0);
  });

  it('FR-003: sin área o con la obra cerrada lo explica', async () => {
    const m = montar();
    const sinArea = (await (
      await m.app.request('/api/v1/obras/7654321/propuestas/disponibilidad')
    ).json()) as Record<string, unknown>;
    expect(sinArea).toMatchObject({ aceptaPropuestas: false, motivo: 'obra_sin_area' });
    const cerrada = (await (
      await m.app.request('/api/v1/obras/7654322/propuestas/disponibilidad')
    ).json()) as Record<string, unknown>;
    expect(cerrada).toMatchObject({ aceptaPropuestas: false, motivo: 'obra_cerrada' });
  });

  it('FR-003: una obra desconocida es 404', async () => {
    const m = montar();
    expect((await m.app.request('/api/v1/obras/9999999/propuestas/disponibilidad')).status).toBe(
      404,
    );
  });
});

void TOKEN;
