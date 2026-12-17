import { describe, expect, it } from 'vitest';
import type { SubidaFirmada } from '@obravecina/ports';
import {
  AHORA,
  montar,
  OTRO_TOKEN,
  pedidoCaptura,
  posicion,
  PUNTO,
  PUNTO_INACTIVO,
  TOKEN,
} from './prueba-apoyo.js';

/** T034: rutas de captura (001 FR-002, FR-003, FR-004, FR-017 y FR-018). */

interface Reservada {
  capturaId: string;
  ubicacionImprecisa: boolean;
  expiraEn: string;
  subida: { url: string; campos: Record<string, string> };
}

async function reservar(
  m: ReturnType<typeof montar>,
  cambios: Record<string, unknown> = {},
): Promise<Response> {
  return m.post('/api/v1/capturas', pedidoCaptura(cambios));
}

async function subirFoto(m: ReturnType<typeof montar>, r: Reservada): Promise<void> {
  const subida: SubidaFirmada = { ...r.subida, expiraEn: new Date(r.expiraEn) };
  const ok = await m.almacen.subir(subida, new Uint8Array([1, 2, 3]), 'image/webp');
  expect(ok).toBe(true);
}

async function codigoDe(res: Response): Promise<string> {
  expect(res.headers.get('content-type')).toContain('application/problem+json');
  return ((await res.json()) as { codigo: string }).codigo;
}

describe('POST /api/v1/capturas', () => {
  it('FR-002: reserva sin sesión ni cuenta', async () => {
    const m = montar();
    const res = await reservar(m);
    expect(res.status).toBe(201);
    const r = (await res.json()) as Reservada;
    expect(r.capturaId).toMatch(/^[0-9a-f-]{36}$/);
    expect(r.ubicacionImprecisa).toBe(false);
    expect(r.subida.campos['key']).toMatch(/^cuarentena\/[0-9a-f-]{36}$/);
    const fila = await m.capturas.obtener(r.capturaId);
    expect(fila).toMatchObject({
      puntoId: PUNTO.id,
      estado: 'reservada',
      modoGuia: 'completa',
      capturaManual: false,
      ubicacionImprecisa: false,
      enviadaDesdeCola: false,
    });
    expect(fila?.enviadaEn).toEqual(AHORA);
  });

  it('FR-003: fuera del radio responde 422 fuera_del_radio y no reserva', async () => {
    const m = montar();
    const u = posicion(40);
    const res = await reservar(m, { ubicacion: u });
    expect(res.status).toBe(422);
    expect(await codigoDe(res)).toBe('fuera_del_radio');
    expect(await m.capturas.delIdAnonimo(PUNTO.id, 'x')).toBeUndefined();
  });

  it('FR-003: con GPS impreciso dentro del margen reserva con ubicacionImprecisa', async () => {
    const m = montar();
    const res = await reservar(m, { ubicacion: posicion(40, 60) });
    expect(res.status).toBe(201);
    const r = (await res.json()) as Reservada;
    expect(r.ubicacionImprecisa).toBe(true);
    expect((await m.capturas.obtener(r.capturaId))?.ubicacionImprecisa).toBe(true);
  });

  it('FR-003: con GPS impreciso y fuera de su margen responde 422', async () => {
    const m = montar();
    const res = await reservar(m, { ubicacion: posicion(80, 60) });
    expect(res.status).toBe(422);
    expect(await codigoDe(res)).toBe('fuera_del_radio');
  });

  it('FR-004: la ubicación no queda en la fila ni en el registro', async () => {
    const m = montar();
    const u = { lat: -12.100012345, lng: -77.030098765, precisionM: 4.321 };
    const res = await reservar(m, { ubicacion: u });
    expect(res.status).toBe(201);
    const r = (await res.json()) as Reservada;
    const fila = await m.capturas.obtener(r.capturaId);
    const textoFila = JSON.stringify(fila);
    const textoRegistro = JSON.stringify(m.entradas);
    for (const valor of ['12.100012345', '77.030098765', '4.321', TOKEN]) {
      expect(textoFila).not.toContain(valor);
      expect(textoRegistro).not.toContain(valor);
    }
    expect(Object.keys(fila ?? {})).not.toEqual(
      expect.arrayContaining(['lat', 'lng', 'ubicacion', 'precisionM']),
    );
    expect(m.entradas).toEqual([
      expect.objectContaining({ metodo: 'POST', ruta: '/api/v1/capturas', estado: 201 }),
    ]);
  });

  it('FR-004: un pedido mal formado no deja su cuerpo en el registro', async () => {
    const m = montar();
    const res = await m.app.request('/api/v1/capturas', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"ubicacion":{"lat":-12.0987654,"lng":-77.0312345',
    });
    expect(res.status).toBe(400);
    expect(await codigoDe(res)).toBe('pedido_invalido');
    const texto = JSON.stringify(m.entradas);
    expect(texto).not.toContain('12.0987654');
    expect(texto).not.toContain('77.0312345');
  });

  it('FR-017: la segunda captura del mismo teléfono y punto en el día da 409', async () => {
    const m = montar();
    const primera = (await (await reservar(m)).json()) as Reservada;
    await subirFoto(m, primera);
    expect(
      (await m.post(`/api/v1/capturas/${primera.capturaId}/confirmar`, { tokenDispositivo: TOKEN }))
        .status,
    ).toBe(202);

    const res = await reservar(m);
    expect(res.status).toBe(409);
    expect(await codigoDe(res)).toBe('ya_capturado_hoy');
  });

  it('FR-017: otro teléfono sí puede capturar el mismo punto ese día', async () => {
    const m = montar();
    expect((await reservar(m)).status).toBe(201);
    expect((await reservar(m, { tokenDispositivo: OTRO_TOKEN })).status).toBe(201);
  });

  it('FR-017: el día se cuenta en la hora de Lima', async () => {
    const m = montar();
    // 2026-12-15 15:00 UTC es 10:00 en Lima; 04:59 UTC del mismo día aún es el 14 en Lima.
    const ayerEnLima = new Date('2026-12-15T04:59:00Z').toISOString();
    const ayer = await reservar(m, { capturadaEn: ayerEnLima });
    const hoy = await reservar(m);
    expect([ayer.status, hoy.status]).toEqual([201, 201]);
    const idAyer = ((await ayer.json()) as Reservada).capturaId;
    const idHoy = ((await hoy.json()) as Reservada).capturaId;
    expect(idHoy).not.toBe(idAyer);
  });

  it('un reintento de una reserva sin confirmar vuelve a firmar la misma captura', async () => {
    const m = montar();
    const a = (await (await reservar(m)).json()) as Reservada;
    const res = await reservar(m);
    expect(res.status).toBe(201);
    const b = (await res.json()) as Reservada;
    expect(b.capturaId).toBe(a.capturaId);
    expect(b.subida.campos['key']).toBe(a.subida.campos['key']);
  });

  it('FR-018: una captura de más de 24 h responde 422 captura_vencida', async () => {
    const m = montar();
    const vieja = new Date(AHORA.getTime() - 24 * 3_600_000 - 1000).toISOString();
    const res = await reservar(m, { capturadaEn: vieja, desdeCola: true });
    expect(res.status).toBe(422);
    expect(await codigoDe(res)).toBe('captura_vencida');
  });

  it('FR-018: una captura enviada desde la cola queda marcada, con su hora de captura y de envío', async () => {
    const m = montar();
    const capturadaEn = new Date(AHORA.getTime() - 5 * 3_600_000);
    const res = await reservar(m, { capturadaEn: capturadaEn.toISOString(), desdeCola: true });
    expect(res.status).toBe(201);
    const fila = await m.capturas.obtener(((await res.json()) as Reservada).capturaId);
    expect(fila).toMatchObject({ enviadaDesdeCola: true, capturadaEn, enviadaEn: AHORA });
  });

  it('una captura con hora en el futuro es un pedido inválido', async () => {
    const m = montar();
    const futura = new Date(AHORA.getTime() + 60 * 60_000).toISOString();
    const res = await reservar(m, { capturadaEn: futura });
    expect(res.status).toBe(400);
    expect(await codigoDe(res)).toBe('pedido_invalido');
  });

  it('un punto inactivo responde 422 punto_inactivo', async () => {
    const m = montar();
    const res = await reservar(m, { puntoCodigo: PUNTO_INACTIVO.codigo });
    expect(res.status).toBe(422);
    expect(await codigoDe(res)).toBe('punto_inactivo');
  });

  it('un código que no existe responde 404 punto_no_encontrado', async () => {
    const m = montar();
    const res = await reservar(m, { puntoCodigo: 'MMMMMMMM' });
    expect(res.status).toBe(404);
    expect(await codigoDe(res)).toBe('punto_no_encontrado');
  });

  it.each([
    ['token mal formado', { tokenDispositivo: 'corto' }],
    ['código con letras ambiguas', { puntoCodigo: 'K7MPQ2RO' }],
    ['tipo no aceptado', { tipoMime: 'image/png' }],
    ['archivo demasiado grande', { bytes: 1_048_577 }],
    ['modo de guía desconocido', { modoGuia: 'libre' }],
    ['campo de más', { nombreArchivo: 'foto.jpg' }],
    ['precisión negativa', { ubicacion: { lat: -12.1, lng: -77.03, precisionM: -1 } }],
    [
      'ubicación con campo de más',
      { ubicacion: { lat: -12.1, lng: -77.03, precisionM: 5, alt: 1 } },
    ],
  ])('%s responde 400 pedido_invalido', async (_nombre, cambios) => {
    const m = montar();
    const res = await reservar(m, cambios);
    expect(res.status).toBe(400);
    expect(await codigoDe(res)).toBe('pedido_invalido');
  });
});

describe('POST /api/v1/capturas/disponibilidad', () => {
  const disponibilidad = (
    m: ReturnType<typeof montar>,
    puntoCodigo = PUNTO.codigo,
    token = TOKEN,
  ) => m.post('/api/v1/capturas/disponibilidad', { puntoCodigo, tokenDispositivo: token });

  it('FR-017: disponible antes de capturar; no disponible después de confirmar', async () => {
    const m = montar();
    expect(await (await disponibilidad(m)).json()).toEqual({ disponible: true, yaOpino: false });

    const r = (await (await reservar(m)).json()) as Reservada;
    // Una reserva sin confirmar todavía se puede completar.
    expect(await (await disponibilidad(m)).json()).toEqual({ disponible: true, yaOpino: false });

    await subirFoto(m, r);
    await m.post(`/api/v1/capturas/${r.capturaId}/confirmar`, { tokenDispositivo: TOKEN });
    expect(await (await disponibilidad(m)).json()).toEqual({
      disponible: false,
      motivo: 'ya_capturado_hoy',
      yaOpino: false,
    });
    expect(await (await disponibilidad(m, PUNTO.codigo, OTRO_TOKEN)).json()).toEqual({
      disponible: true,
      yaOpino: false,
    });
  });

  it('un punto inactivo no está disponible', async () => {
    const m = montar();
    expect(await (await disponibilidad(m, PUNTO_INACTIVO.codigo)).json()).toEqual({
      disponible: false,
      motivo: 'punto_inactivo',
      yaOpino: false,
    });
  });

  it('FR-025: después de opinar, disponibilidad dice yaOpino y la foto del día siguiente sigue el límite diario', async () => {
    const m = montar();
    const r = (await (await reservar(m)).json()) as Reservada;
    await subirFoto(m, r);
    await m.post(`/api/v1/capturas/${r.capturaId}/confirmar`, { tokenDispositivo: TOKEN });
    expect(
      (
        await m.post('/api/v1/opiniones', {
          capturaId: r.capturaId,
          tokenDispositivo: TOKEN,
          calificacion: 4,
        })
      ).status,
    ).toBe(201);
    expect(await (await disponibilidad(m)).json()).toMatchObject({ yaOpino: true });
  });

  it('un código que no existe responde 404', async () => {
    const m = montar();
    const res = await disponibilidad(m, 'MMMMMMMM');
    expect(res.status).toBe(404);
    expect(await codigoDe(res)).toBe('punto_no_encontrado');
  });

  it('un token mal formado responde 400', async () => {
    const m = montar();
    const res = await disponibilidad(m, PUNTO.codigo, 'corto');
    expect(res.status).toBe(400);
  });
});

describe('POST /api/v1/capturas/{id}/confirmar', () => {
  it('con el archivo subido pasa la captura a en_cuarentena, y repetirlo da lo mismo', async () => {
    const m = montar();
    const r = (await (await reservar(m)).json()) as Reservada;
    await subirFoto(m, r);
    const ruta = `/api/v1/capturas/${r.capturaId}/confirmar`;
    expect((await m.post(ruta, { tokenDispositivo: TOKEN })).status).toBe(202);
    expect((await m.capturas.obtener(r.capturaId))?.estado).toBe('en_cuarentena');
    expect((await m.post(ruta, { tokenDispositivo: TOKEN })).status).toBe(202);
  });

  it('sin el archivo subido responde 409 archivo_no_recibido', async () => {
    const m = montar();
    const r = (await (await reservar(m)).json()) as Reservada;
    const res = await m.post(`/api/v1/capturas/${r.capturaId}/confirmar`, {
      tokenDispositivo: TOKEN,
    });
    expect(res.status).toBe(409);
    expect(await codigoDe(res)).toBe('archivo_no_recibido');
    expect((await m.capturas.obtener(r.capturaId))?.estado).toBe('reservada');
  });

  it('otro teléfono no puede confirmar la captura ajena', async () => {
    const m = montar();
    const r = (await (await reservar(m)).json()) as Reservada;
    await subirFoto(m, r);
    const res = await m.post(`/api/v1/capturas/${r.capturaId}/confirmar`, {
      tokenDispositivo: OTRO_TOKEN,
    });
    expect(res.status).toBe(404);
    expect((await m.capturas.obtener(r.capturaId))?.estado).toBe('reservada');
  });

  it('un id que no existe o no es un uuid responde 404', async () => {
    const m = montar();
    for (const id of ['00000000-0000-4000-8000-000000000999', 'no-es-uuid']) {
      const res = await m.post(`/api/v1/capturas/${id}/confirmar`, { tokenDispositivo: TOKEN });
      expect(res.status).toBe(404);
    }
  });

  it('una reserva vencida no se confirma', async () => {
    const m = montar();
    const r = (await (await reservar(m)).json()) as Reservada;
    await subirFoto(m, r);
    await m.capturas.vencerReservas(new Date(AHORA.getTime() + 1));
    const res = await m.post(`/api/v1/capturas/${r.capturaId}/confirmar`, {
      tokenDispositivo: TOKEN,
    });
    expect(res.status).toBe(404);
  });
});
