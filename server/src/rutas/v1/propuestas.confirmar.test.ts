import { describe, expect, it } from 'vitest';
import { desplazar } from '@obravecina/domain';
import type { SubidaFirmada } from '@obravecina/ports';
import {
  AHORA,
  montar,
  OTRO_TOKEN,
  pedidoPropuesta,
  posicionFueraDeLaObra,
  PUNTO,
} from './prueba-apoyo.js';

/** T030: confirmar una propuesta y revalidarla (005 FR-011, FR-020, FR-021, SC-007, SC-008). */

interface Reservada {
  id: string;
  secretoSubida: string;
  expiraEn: string;
  subida: { url: string; campos: Record<string, string> };
}
type Montaje = ReturnType<typeof montar>;

async function reservar(m: Montaje, cambios: Record<string, unknown> = {}): Promise<Reservada> {
  const res = await m.post('/api/v1/propuestas', pedidoPropuesta(cambios));
  expect(res.status).toBe(201);
  return (await res.json()) as Reservada;
}

async function subir(m: Montaje, r: Reservada): Promise<void> {
  const subida: SubidaFirmada = { ...r.subida, expiraEn: new Date(r.expiraEn) };
  expect(await m.almacen.subir(subida, new Uint8Array([1, 2, 3]), 'image/webp')).toBe(true);
}

const confirmar = (
  m: Montaje,
  r: Reservada,
  token = pedidoPropuesta()['tokenDispositivo'] as string,
) =>
  m.post(`/api/v1/propuestas/${r.id}/confirmar`, {
    secretoSubida: r.secretoSubida,
    tokenDispositivo: token,
  });

const codigoDe = async (res: Response) => ((await res.json()) as { codigo: string }).codigo;

describe('POST /api/v1/propuestas/{id}/confirmar', () => {
  it('FR-020: gasta el cupo, pasa a en_revision y devuelve el código una vez', async () => {
    const m = montar();
    const r = await reservar(m);
    await subir(m, r);
    const res = await confirmar(m, r);
    expect(res.status).toBe(201);
    const { codigo } = (await res.json()) as { codigo: string };
    expect(codigo).toMatch(/^[2-9A-HJKMNP-TV-Z]{4}-[2-9A-HJKMNP-TV-Z]{4}-[2-9A-HJKMNP-TV-Z]{4}$/);
    expect(m.propuestas.filas()[0]).toMatchObject({
      estado: 'en_revision',
      secretoSubidaHash: null,
    });
    expect(m.propuestas.cupos()).toHaveLength(1);
  });

  it('FR-005: el secreto es de un solo uso', async () => {
    const m = montar();
    const r = await reservar(m);
    await subir(m, r);
    expect((await confirmar(m, r)).status).toBe(201);
    const otra = await confirmar(m, r);
    expect(otra.status).toBe(404);
    expect(await codigoDe(otra)).toBe('propuesta_no_encontrada');
  });

  it('FR-005: un secreto que no es el de la reserva no confirma', async () => {
    const m = montar();
    const r = await reservar(m);
    await subir(m, r);
    const res = await m.post(`/api/v1/propuestas/${r.id}/confirmar`, {
      secretoSubida: 'B'.repeat(43),
      tokenDispositivo: pedidoPropuesta()['tokenDispositivo'],
    });
    expect(res.status).toBe(404);
    expect(m.propuestas.cupos()).toHaveLength(0);
  });

  it('FR-020: una subida sin confirmar no gasta cupo y se puede volver a reservar', async () => {
    const m = montar();
    const r = await reservar(m);
    await subir(m, r);
    expect(m.propuestas.cupos()).toHaveLength(0);
    expect((await m.post('/api/v1/propuestas', pedidoPropuesta())).status).toBe(201);
  });

  it('FR-020: confirmar sin haber subido el archivo responde 409 archivo_no_recibido y no gasta cupo', async () => {
    const m = montar();
    const r = await reservar(m);
    const res = await confirmar(m, r);
    expect(res.status).toBe(409);
    expect(await codigoDe(res)).toBe('archivo_no_recibido');
    expect(m.propuestas.cupos()).toHaveLength(0);
    expect(m.propuestas.filas()[0]?.estado).toBe('reservada');
  });

  it('FR-011 SC-004: la segunda propuesta del mismo teléfono, obra y semana da 409', async () => {
    const m = montar();
    const a = await reservar(m);
    await subir(m, a);
    expect((await confirmar(m, a)).status).toBe(201);
    const res = await m.post('/api/v1/propuestas', pedidoPropuesta());
    expect(res.status).toBe(409);
    expect(await codigoDe(res)).toBe('ya_propuso_esta_semana');
  });

  it('FR-011 SC-004: otro teléfono, otra semana u otra obra no chocan', async () => {
    const m = montar();
    const a = await reservar(m);
    await subir(m, a);
    await confirmar(m, a);
    expect(
      (await m.post('/api/v1/propuestas', pedidoPropuesta({ tokenDispositivo: OTRO_TOKEN })))
        .status,
    ).toBe(201);
  });

  it('FR-011 SC-008: dos confirmaciones simultáneas del mismo teléfono, una sola pasa', async () => {
    const m = montar();
    const a = await reservar(m);
    const b = await reservar(m);
    await subir(m, a);
    await subir(m, b);
    const [ra, rb] = await Promise.all([confirmar(m, a), confirmar(m, b)]);
    expect([ra.status, rb.status].sort()).toEqual([201, 409]);
    expect(m.propuestas.cupos()).toHaveLength(1);
    // La reserva que perdió se borró con su foto.
    expect(m.propuestas.filas().filter((f) => f.estado === 'reservada')).toHaveLength(0);
    expect(m.propuestas.filas()).toHaveLength(1);
  });

  it('FR-020: un rechazo automático no gasta cupo', async () => {
    const m = montar();
    const malo = await m.post(
      '/api/v1/propuestas',
      pedidoPropuesta({ ...posicionFueraDeLaObra(500) }),
    );
    expect(malo.status).toBe(422);
    expect(m.propuestas.cupos()).toHaveLength(0);
    expect((await m.post('/api/v1/propuestas', pedidoPropuesta())).status).toBe(201);
  });

  it('FR-021 SC-007: una propuesta que vino de la cola se revalida con la hora de captura', async () => {
    const m = montar();
    // Capturada hace 3 días: pasó captura.envio_pendiente_max_horas.
    const vieja = new Date(AHORA.getTime() - 3 * 86_400_000).toISOString();
    const res = await m.post(
      '/api/v1/propuestas',
      pedidoPropuesta({ capturadaEn: vieja, desdeCola: true }),
    );
    expect(res.status).toBe(422);
    expect(await codigoDe(res)).toBe('captura_vencida');
    expect(m.propuestas.filas()).toHaveLength(0);
    expect(m.propuestas.cupos()).toHaveLength(0);
  });

  it('FR-021: la semana del cupo es la de captura, no la del envío', async () => {
    // Lunes 2026-12-21 01:00 en Lima: se envía una captura del domingo 23:30 (semana del 14).
    const m = montar(new Date('2026-12-21T06:00:00Z'));
    const r = await reservar(m, { capturadaEn: '2026-12-21T04:30:00Z' });
    await subir(m, r);
    expect((await confirmar(m, r)).status).toBe(201);
    expect(m.propuestas.cupos()[0]?.semana).toBe('2026-12-14');
    // Una captura de las 00:30 del lunes es de la semana nueva: no choca con el cupo gastado.
    expect(
      (await m.post('/api/v1/propuestas', pedidoPropuesta({ capturadaEn: '2026-12-21T05:30:00Z' })))
        .status,
    ).toBe(201);
    // Otra del domingo sí es la misma semana de captura: choca.
    expect(
      (await m.post('/api/v1/propuestas', pedidoPropuesta({ capturadaEn: '2026-12-21T04:45:00Z' })))
        .status,
    ).toBe(409);
  });

  it('FR-021 D-67: si la reserva vence antes de confirmar responde captura_vencida y la descarta', async () => {
    const m = montar();
    const casiVieja = new Date(AHORA.getTime() - 23 * 3_600_000).toISOString();
    const r = await reservar(m, { capturadaEn: casiVieja });
    await subir(m, r);
    m.reloj.avanzar(2 * 3_600_000);
    const res = await confirmar(m, r);
    expect(res.status).toBe(422);
    expect(await codigoDe(res)).toBe('captura_vencida');
    expect(m.propuestas.filas()).toHaveLength(0);
    expect(m.propuestas.cupos()).toHaveLength(0);
  });

  it('FR-004 D-63: marca el posible duplicado en las dos direcciones', async () => {
    const m = montar();
    const a = await reservar(m);
    await subir(m, a);
    await confirmar(m, a);
    const cerca = desplazar(posicionFueraDeLaObra(100), 0, 5);
    const b = await reservar(m, {
      tokenDispositivo: OTRO_TOKEN,
      lat: cerca.lat,
      lng: cerca.lng,
      rumbo: 280,
    });
    await subir(m, b);
    expect((await confirmar(m, b, OTRO_TOKEN)).status).toBe(201);
    const filas = m.propuestas.filas();
    const fa = filas.find((f) => f.id === a.id);
    const fb = filas.find((f) => f.id === b.id);
    expect(fa?.duplicadoPropuestaId).toBe(b.id);
    expect(fb?.duplicadoPropuestaId).toBe(a.id);
  });

  it('FR-004 D-63: contra un punto activo marca el punto, no la propuesta', async () => {
    const m = montar();
    const lejos = posicionFueraDeLaObra(100);
    m.propuestas.sembrarPunto({
      id: PUNTO.id,
      obraId: PUNTO.obraId,
      lat: lejos.lat,
      lng: lejos.lng,
      rumbo: 270,
    });
    const r = await reservar(m);
    await subir(m, r);
    await confirmar(m, r);
    expect(m.propuestas.filas()[0]).toMatchObject({
      duplicadoPuntoId: PUNTO.id,
      duplicadoPropuestaId: null,
    });
  });

  it('FR-014: confirmar no deja el token en la fila, el cupo ni el registro', async () => {
    const m = montar();
    const r = await reservar(m, { tokenDispositivo: OTRO_TOKEN });
    await subir(m, r);
    await confirmar(m, r, OTRO_TOKEN);
    const todo = JSON.stringify([m.propuestas.filas(), m.propuestas.cupos(), m.entradas]);
    expect(todo).not.toContain(OTRO_TOKEN);
  });

  it('SC-008: la fila de la propuesta y el cupo no se pueden unir', async () => {
    const m = montar();
    const r = await reservar(m);
    await subir(m, r);
    await confirmar(m, r);
    const cupo = m.propuestas.cupos()[0] ?? {};
    expect(Object.keys(cupo).sort()).toEqual(['obraId', 'semana']);
  });

  it('FR-020: un id que no es uuid responde 404', async () => {
    const m = montar();
    const res = await m.post('/api/v1/propuestas/no-es-uuid/confirmar', {
      secretoSubida: 'A'.repeat(43),
      tokenDispositivo: OTRO_TOKEN,
    });
    expect(res.status).toBe(404);
  });
});
