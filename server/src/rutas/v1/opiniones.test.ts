import { describe, expect, it } from 'vitest';
import { numeroVigente } from '@obravecina/domain';
import type { SubidaFirmada } from '@obravecina/ports';
import {
  AHORA,
  montar,
  OTRO_TOKEN,
  pedidoCaptura,
  PUNTO,
  PUNTO_CON_SILUETA,
  TEMA,
  TOKEN,
} from './prueba-apoyo.js';

/**
 * T006: rutas de opinión (003 FR-001, FR-002 y FR-007; research.md D-40).
 * Una opinión solo existe si hubo una captura enviada del mismo teléfono y punto.
 */

async function enviarCaptura(
  m: ReturnType<typeof montar>,
  cambios: Record<string, unknown> = {},
): Promise<string> {
  const reserva = await m.post('/api/v1/capturas', pedidoCaptura(cambios));
  expect(reserva.status).toBe(201);
  const r = (await reserva.json()) as {
    capturaId: string;
    expiraEn: string;
    subida: { url: string; campos: Record<string, string> };
  };
  const subida: SubidaFirmada = { ...r.subida, expiraEn: new Date(r.expiraEn) };
  expect(await m.almacen.subir(subida, new Uint8Array([1, 2, 3]), 'image/webp')).toBe(true);
  expect(
    (
      await m.post(`/api/v1/capturas/${r.capturaId}/confirmar`, {
        tokenDispositivo: (cambios['tokenDispositivo'] as string | undefined) ?? TOKEN,
      })
    ).status,
  ).toBe(202);
  return r.capturaId;
}

async function codigoDe(res: Response): Promise<string> {
  expect(res.headers.get('content-type')).toContain('application/problem+json');
  return ((await res.json()) as { codigo: string }).codigo;
}

describe('POST /api/v1/opiniones', () => {
  it('007 D-94: guardar una opinión marca sucia la instantánea pública y no la regenera', async () => {
    const m = montar();
    const entrada = await m.paginaPublica.entradaInstantanea(PUNTO.obraId);
    expect(entrada).toBeDefined();
    expect(await m.paginaPublica.guardar(PUNTO.obraId, 'DEMO-0001', {} as never, null)).toBe(true);
    let regeneraciones = 0;
    const original = m.paginaPublica.entradaInstantanea.bind(m.paginaPublica);
    m.paginaPublica.entradaInstantanea = async (id) => {
      regeneraciones++;
      return original(id);
    };
    const capturaId = await enviarCaptura(m);
    const res = await m.post('/api/v1/opiniones', {
      capturaId,
      tokenDispositivo: TOKEN,
      calificacion: 4,
    });
    expect(res.status).toBe(201);
    expect(await m.paginaPublica.leer('DEMO-0001')).toMatchObject({ version: 1, sucia: true });
    expect(regeneraciones).toBe(0);
  });

  it('FR-001: con una captura enviada registra la opinión y no guarda la unión', async () => {
    const m = montar();
    const capturaId = await enviarCaptura(m);
    const res = await m.post('/api/v1/opiniones', {
      capturaId,
      tokenDispositivo: TOKEN,
      calificacion: 4,
    });
    expect(res.status).toBe(201);
    const cuerpo = (await res.json()) as { comentarioTuvoOcultamiento: boolean };
    expect(cuerpo).toEqual({ comentarioTuvoOcultamiento: false });
    expect(JSON.stringify(cuerpo)).not.toContain(capturaId);
    expect(JSON.stringify(cuerpo)).not.toContain(TOKEN);
    const guardadas = await m.opiniones.contarPorPunto(PUNTO.id);
    expect(guardadas).toBe(1);
  });

  it('FR-001: sin captura enviada del mismo teléfono responde 422 captura_invalida', async () => {
    const m = montar();
    const reserva = await m.post('/api/v1/capturas', pedidoCaptura());
    const capturaId = ((await reserva.json()) as { capturaId: string }).capturaId;
    const res = await m.post('/api/v1/opiniones', {
      capturaId,
      tokenDispositivo: TOKEN,
      calificacion: 3,
    });
    expect(res.status).toBe(422);
    expect(await codigoDe(res)).toBe('captura_invalida');
  });

  it('FR-001: una captura de otro teléfono o de otro punto responde 422', async () => {
    const m = montar();
    const capturaId = await enviarCaptura(m);
    const ajena = await m.post('/api/v1/opiniones', {
      capturaId,
      tokenDispositivo: OTRO_TOKEN,
      calificacion: 2,
    });
    expect(ajena.status).toBe(422);
    expect(await codigoDe(ajena)).toBe('captura_invalida');

    const deOtroPunto = await enviarCaptura(m, {
      puntoCodigo: PUNTO_CON_SILUETA.codigo,
      tokenDispositivo: OTRO_TOKEN,
    });
    const cruzada = await m.post('/api/v1/opiniones', {
      capturaId: deOtroPunto,
      tokenDispositivo: TOKEN,
      calificacion: 2,
    });
    expect(cruzada.status).toBe(422);
    expect(await codigoDe(cruzada)).toBe('captura_invalida');
  });

  it('FR-001: una captura más vieja que captura.envio_pendiente_max_horas responde 422', async () => {
    const m = montar();
    const horas = numeroVigente('captura.envio_pendiente_max_horas');
    const vieja = new Date(AHORA.getTime() - horas * 3_600_000 - 1000).toISOString();
    // La reserva también vence: se envía dentro de plazo y luego se adelanta el reloj.
    const capturaId = await enviarCaptura(m);
    m.reloj.avanzar(horas * 3_600_000 + 1000);
    const res = await m.post('/api/v1/opiniones', {
      capturaId,
      tokenDispositivo: TOKEN,
      calificacion: 5,
    });
    expect(res.status).toBe(422);
    expect(await codigoDe(res)).toBe('captura_invalida');
    expect(vieja).toBeTruthy();
  });

  it('FR-002: solo la calificación basta para registrar la opinión', async () => {
    const m = montar();
    const capturaId = await enviarCaptura(m);
    const res = await m.post('/api/v1/opiniones', {
      capturaId,
      tokenDispositivo: TOKEN,
      calificacion: 1,
    });
    expect(res.status).toBe(201);
  });

  it('FR-002: rechaza calificación fuera de 1 a 5, temas de más y comentario largo', async () => {
    const m = montar();
    const capturaId = await enviarCaptura(m);
    const maxTemas = numeroVigente('opinion.temas_max_por_opinion');
    const maxComentario = numeroVigente('opinion.comentario_max_caracteres');
    for (const cuerpo of [
      { capturaId, tokenDispositivo: TOKEN, calificacion: 0 },
      { capturaId, tokenDispositivo: TOKEN, calificacion: 6 },
      {
        capturaId,
        tokenDispositivo: TOKEN,
        calificacion: 3,
        temas: Array.from({ length: maxTemas + 1 }, () => TEMA.id),
      },
      {
        capturaId,
        tokenDispositivo: TOKEN,
        calificacion: 3,
        comentario: 'x'.repeat(maxComentario + 1),
      },
    ]) {
      const res = await m.post('/api/v1/opiniones', cuerpo);
      expect([400, 422]).toContain(res.status);
    }
  });

  it('FR-002: un tema de otra municipalidad responde 422 temas_invalidos', async () => {
    const m = montar();
    const capturaId = await enviarCaptura(m);
    const res = await m.post('/api/v1/opiniones', {
      capturaId,
      tokenDispositivo: TOKEN,
      calificacion: 3,
      temas: ['00000000-0000-4000-8000-00000000ffff'],
    });
    expect(res.status).toBe(422);
    expect(await codigoDe(res)).toBe('temas_invalidos');
  });

  it('FR-007: la fila guardada no tiene captura_id, token ni identificador permanente', async () => {
    const m = montar();
    const capturaId = await enviarCaptura(m);
    const res = await m.post('/api/v1/opiniones', {
      capturaId,
      tokenDispositivo: TOKEN,
      calificacion: 4,
      comentario: 'La obra avanza',
    });
    expect(res.status).toBe(201);
    const id = [...(await listarIds(m))][0];
    expect(id).toBeDefined();
    const fila = id ? await m.opiniones.obtener(id) : undefined;
    expect(fila).toBeDefined();
    const claves = Object.keys(fila ?? {});
    for (const prohibida of [
      'capturaId',
      'captura_id',
      'token',
      'tokenDispositivo',
      'ip',
      'huellaRed',
    ]) {
      expect(claves).not.toContain(prohibida);
    }
    const texto = JSON.stringify(fila);
    expect(texto).not.toContain(TOKEN);
    expect(texto).not.toContain(capturaId);
    expect(JSON.stringify(m.entradas)).not.toContain(TOKEN);
  });
});

describe('GET /api/v1/municipalidades/{id}/temas', () => {
  it('FR-005: lista los temas activos de esa municipalidad, con texto en los dos idiomas', async () => {
    const m = montar();
    const res = await m.app.request(`/api/v1/municipalidades/${m.municipalidadId}/temas`);
    expect(res.status).toBe(200);
    const temas = (await res.json()) as { id: string; textoEs: string; textoEn: string }[];
    expect(temas.length).toBeGreaterThan(0);
    expect(temas.length).toBeLessThanOrEqual(numeroVigente('opinion.temas_max_activos'));
    expect(temas[0]).toMatchObject({ id: TEMA.id, textoEs: TEMA.textoEs, textoEn: TEMA.textoEn });
  });
});

async function listarIds(m: ReturnType<typeof montar>): Promise<string[]> {
  // La batería de memoria no expone ids: se busca la única opinión del punto de prueba.
  const ids: string[] = [];
  for (let i = 0; i < 20; i++) {
    const id = `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`;
    if (await m.opiniones.obtener(id)) ids.push(id);
  }
  // Memoria usa UUID aleatorio: recorrer el mapa interno si existe.
  const interno = m.opiniones as unknown as { ids?: () => string[] };
  if (typeof interno.ids === 'function') return interno.ids();
  return ids;
}
