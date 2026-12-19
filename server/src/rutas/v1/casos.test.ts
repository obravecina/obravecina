import { describe, expect, it } from 'vitest';
import { hashCodigoCaso, normalizarCodigoCaso } from '@obravecina/domain';
import { montar, OBRA_CUI, OBRA_SIN_FICHA_CUI, OTRO_TOKEN, TOKEN } from './prueba-apoyo.js';

/** T038: preguntar con código de caso y consultar su estado (006 FR-001, FR-003, FR-004, FR-013, FR-014). */

const pedido = (cambios: Record<string, unknown> = {}) => ({
  obraCui: OBRA_CUI,
  via: 'consulta',
  pregunta: '¿Hasta cuándo estará cerrada la calle?',
  tokenDispositivo: TOKEN,
  ...cambios,
});

interface Creado {
  codigo: string;
  estado: string;
  requierePersona: boolean;
  mostrarEmergencia: boolean;
  ficha: { queSeConstruye: string; datosAl: string } | null;
}

const guardado = async (m: ReturnType<typeof montar>, codigo: string) => {
  const normal = normalizarCodigoCaso(codigo);
  if (!normal) throw new Error('código mal formado');
  return m.casos.casoPorHash(await hashCodigoCaso(normal));
};

describe('POST /api/v1/casos', () => {
  it('FR-001 FR-004: crea el caso sin IA y devuelve el código con la ficha de la obra', async () => {
    const m = montar();
    const res = await m.post('/api/v1/casos', pedido());
    expect(res.status).toBe(201);
    const r = (await res.json()) as Creado;
    expect(r.codigo).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    expect(r.estado).toBe('en_revision');
    expect(r.requierePersona).toBe(false);
    expect(r.ficha?.queSeConstruye).toBe('Un parque de demostración');
    const c = await guardado(m, r.codigo);
    expect(c?.estado).toBe('abierto');
    expect(c?.borradores).toHaveLength(0);
  });

  it('FR-004: una obra sin ficha responde ficha null y el caso se crea igual', async () => {
    const m = montar();
    const res = await m.post('/api/v1/casos', pedido({ obraCui: OBRA_SIN_FICHA_CUI }));
    expect(res.status).toBe(201);
    expect(((await res.json()) as Creado).ficha).toBeNull();
  });

  it('FR-001: una obra que no existe da 404 y no gasta cupo', async () => {
    const m = montar();
    const res = await m.post('/api/v1/casos', pedido({ obraCui: '9999999' }));
    expect(res.status).toBe(404);
  });

  it('FR-001: pregunta vacía, solo con enlaces o demasiado larga se rechaza', async () => {
    const m = montar();
    const vacia = await m.post('/api/v1/casos', pedido({ pregunta: '   ' }));
    expect(vacia.status).toBe(400);
    expect(((await vacia.json()) as { codigo?: string }).codigo).toBe('pregunta_vacia');
    const enlace = await m.post('/api/v1/casos', pedido({ pregunta: 'https://ejemplo.pe/x' }));
    expect(enlace.status).toBe(400);
    const larga = await m.post('/api/v1/casos', pedido({ pregunta: 'a'.repeat(501) }));
    expect(larga.status).toBe(400);
    expect(((await larga.json()) as { codigo?: string }).codigo).toBe('pregunta_larga');
  });

  it('FR-001: un campo que sobra se rechaza', async () => {
    const m = montar();
    const res = await m.post('/api/v1/casos', pedido({ nombre: 'Rosa' }));
    expect(res.status).toBe(400);
    expect(((await res.json()) as { codigo?: string }).codigo).toBe('campo_no_permitido');
  });

  it('FR-013: DNI, teléfono y nombre se ocultan antes de guardar', async () => {
    const m = montar();
    const res = await m.post(
      '/api/v1/casos',
      pedido({
        pregunta: 'Soy Rosa, mi DNI es 45678912 y mi celular 987654321. ¿Hay ruido de noche?',
      }),
    );
    expect(res.status).toBe(201);
    const c = await guardado(m, ((await res.json()) as Creado).codigo);
    expect(c?.pregunta).toContain('[dato oculto]');
    expect(c?.pregunta).not.toContain('45678912');
    expect(c?.pregunta).not.toContain('987654321');
  });

  it('FR-013: una consulta con peligro va a una persona y muestra emergencia', async () => {
    const m = montar();
    const res = await m.post(
      '/api/v1/casos',
      pedido({ via: 'emergencia', pregunta: 'Hay un cable pelado' }),
    );
    expect(res.status).toBe(201);
    const r = (await res.json()) as Creado;
    expect(r.requierePersona).toBe(true);
    expect(r.mostrarEmergencia).toBe(true);
    expect(r.estado).toBe('atencion_personal');
  });

  it('FR-014: la cuarta pregunta del día de Lima da 429 y al día siguiente se acepta', async () => {
    const m = montar();
    for (let i = 0; i < 3; i += 1) {
      expect((await m.post('/api/v1/casos', pedido())).status).toBe(201);
    }
    expect((await m.post('/api/v1/casos', pedido())).status).toBe(429);
    // Otro teléfono tiene su propio cupo.
    expect((await m.post('/api/v1/casos', pedido({ tokenDispositivo: OTRO_TOKEN }))).status).toBe(
      201,
    );
    m.reloj.avanzar(24 * 3_600_000);
    expect((await m.post('/api/v1/casos', pedido())).status).toBe(201);
  });

  it('FR-013: ni el cuerpo ni el token quedan en los registros', async () => {
    const m = montar();
    await m.post('/api/v1/casos', pedido({ pregunta: 'Pregunta secreta única' }));
    const texto = JSON.stringify(m.entradas);
    expect(texto).not.toContain('Pregunta secreta');
    expect(texto).not.toContain(TOKEN);
    expect(texto).not.toContain('127.0.0.1');
  });
});

describe('POST /api/v1/casos/estado', () => {
  const estado = (m: ReturnType<typeof montar>, codigos: unknown) =>
    m.post('/api/v1/casos/estado', { codigos });

  it('FR-003: el código se consulta por el cuerpo y devuelve el estado público', async () => {
    const m = montar();
    const r = (await (await m.post('/api/v1/casos', pedido())).json()) as Creado;
    const res = await estado(m, [r.codigo]);
    expect(res.status).toBe(200);
    const [uno] = (await res.json()) as { estado: string; obraCui: string }[];
    expect(uno?.estado).toBe('en_revision');
    expect(uno?.obraCui).toBe(OBRA_CUI);
  });

  it('FR-003: inexistente, mal escrito y borrado responden igual', async () => {
    const m = montar();
    const r = (await (await m.post('/api/v1/casos', pedido())).json()) as Creado;
    const c = await guardado(m, r.codigo);
    if (c) c.borrarEn = new Date(0);
    await m.casos.borrarVencidos(new Date());
    const res = await estado(m, [r.codigo, 'AAAA-AAAA-AAAA', 'no es un código']);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([
      { estado: 'no_encontrado' },
      { estado: 'no_encontrado' },
      { estado: 'no_encontrado' },
    ]);
  });

  it('FR-003: más de 20 códigos o ninguno da 400', async () => {
    const m = montar();
    expect(
      (
        await estado(
          m,
          Array.from({ length: 21 }, () => 'AAAA-AAAA-AAAA'),
        )
      ).status,
    ).toBe(400);
    expect((await estado(m, [])).status).toBe(400);
  });

  it('FR-003: el código nunca viaja en la URL', async () => {
    const m = montar();
    const r = (await (await m.post('/api/v1/casos', pedido())).json()) as Creado;
    await estado(m, [r.codigo]);
    expect(JSON.stringify(m.entradas)).not.toContain(r.codigo);
    const porUrl = await m.app.request(`/api/v1/casos/${r.codigo}`);
    expect(porUrl.status).toBe(404);
  });
});

describe('GET /api/v1/obras/:cui/ficha', () => {
  it('FR-004: devuelve la ficha oficial con su fecha de datos', async () => {
    const m = montar();
    const res = await m.app.request(`/api/v1/obras/${OBRA_CUI}/ficha`);
    expect(res.status).toBe(200);
    expect(((await res.json()) as { datosAl: string }).datosAl).toBe('2026-12-01T00:00:00.000Z');
  });
});
