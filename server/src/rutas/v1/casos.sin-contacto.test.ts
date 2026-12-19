import { describe, expect, it } from 'vitest';
import { hashCodigoCaso, normalizarCodigoCaso } from '@obravecina/domain';
import type { ActorPanel } from '@obravecina/ports';
import { montar, OBRA_CUI, TOKEN } from './prueba-apoyo.js';

/** T075: ningún contacto en el flujo; el caso se sigue solo con el código (006 FR-011, SC-005). */

const pedido = (extra: Record<string, unknown> = {}) => ({
  obraCui: OBRA_CUI,
  via: 'consulta',
  pregunta: '¿Hasta cuándo estará cerrada la calle?',
  tokenDispositivo: TOKEN,
  ...extra,
});

describe('sin contacto', () => {
  it.each(['correo', 'celular', 'telefono', 'contacto', 'email', 'nombre', 'otraCosa'])(
    'FR-011 SC-005: un cuerpo con "%s" responde 400 campo_no_permitido y no guarda nada',
    async (clave) => {
      const m = montar();
      const r = await m.post('/api/v1/casos', pedido({ [clave]: 'valor@example.test' }));
      expect(r.status).toBe(400);
      expect(((await r.json()) as { codigo?: string }).codigo).toBe('campo_no_permitido');
      expect(m.casos.totalCasos()).toBe(0);
    },
  );

  it('FR-011: la reacción tampoco acepta contacto', async () => {
    const m = montar();
    const r = await m.post('/api/v1/casos/reaccion', {
      codigo: 'ABCD-EFGH-JKMN',
      reaccion: 'me_sirvio',
      correo: 'a@example.test',
    });
    expect(r.status).toBe(400);
  });

  it('SC-005: con solo el código se ve la respuesta aprobada, sin ningún dato de contacto', async () => {
    const m = montar();
    const creado = (await (await m.post('/api/v1/casos', pedido())).json()) as { codigo: string };
    const normal = normalizarCodigoCaso(creado.codigo);
    const caso = m.casos.casoPorHash(await hashCodigoCaso(normal ?? ''));
    if (!caso) throw new Error('caso no creado');
    await m.casos.responder({ funcionarioId: 'f1' } as unknown as ActorPanel, caso.id, {
      texto: 'Hasta fin de mes.',
      idioma: 'es',
      origen: 'persona',
      borradorId: null,
    });
    const r = await m.post('/api/v1/casos/estado', { codigos: [creado.codigo] });
    const [vista] = (await r.json()) as { estado: string; respuesta?: { texto: string } }[];
    expect(vista?.estado).toBe('respondido');
    expect(vista?.respuesta?.texto).toBe('Hasta fin de mes.');
    expect(JSON.stringify(caso)).not.toMatch(/correo|celular|telefono|email/i);
  });
});
