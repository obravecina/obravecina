import { describe, expect, it } from 'vitest';
import type { EntradaInstantanea } from '@obravecina/ports';
import { CAP_A, CUI, OBRA_ID, prepararPublica } from './prueba-panel-publica.js';
import { PUNTO } from './prueba-apoyo.js';

/**
 * 007 FR-008, principio I: lo que sale a la web no contiene comentarios, códigos de caso, motivos
 * de propuesta, `creada_por` ni las citas de la tabla base.
 */
const COMENTARIO = 'Comentario privado del vecino sobre el polvo';
const CODIGO_CASO = 'DMX7K2P9QR';
const MOTIVO = 'Motivo interno del rechazo de la propuesta';
const CREADA_POR = 'funcionaria-interna-42';

const SIN = { base: 0, pocasOpiniones: true, promedio: null, distribucion: null, temasTop: null };

function entradaConTodo(): EntradaInstantanea {
  return {
    obra: {
      cui: CUI,
      nombre: 'Obra de demostración',
      estado: 'activa',
      municipalidad: 'Muni Demo',
    },
    ficha: null,
    resultados: {
      obra: {
        base: 25,
        pocasOpiniones: false,
        promedio: 4.2,
        distribucion: [0, 1, 2, 10, 12],
        temasTop: [{ temaId: 't1', cantidad: 9 }],
      },
      puntos: { [PUNTO.codigo]: SIN },
    },
    temas: [{ id: 't1', es: 'Ruido', en: 'Noise' }],
    puntos: [{ id: PUNTO.id, codigo: PUNTO.codigo, nombre: PUNTO.nombrePublico, estado: 'activo' }],
    fotos: [],
    respuestas: [
      {
        id: '00000000-0000-4000-8000-0000000000a1',
        publicadaEn: new Date('2026-12-10T10:00:00Z'),
        textoEs: 'Ya se riega la calle.',
        textoEn: null,
        enAprobado: false,
      },
    ],
    preguntasFrecuentes: [],
  };
}

describe('T048 privacidad de las rutas públicas (FR-008, principio I)', () => {
  it('el JSON de la obra y el de cuadros no contiene comentarios, códigos, motivos ni creada_por', async () => {
    const t = prepararPublica();
    // Todo lo privado existe en otras tablas; aquí se siembra en la opinión y en la bitácora.
    t.auditoria.push({
      municipalidad_id: 'm',
      persona_id: CREADA_POR,
      persona_nombre: CREADA_POR,
      accion: 'propuesta.rechazada',
      elemento_tipo: 'propuesta',
      elemento_id: 'x',
      motivo: MOTIVO,
      detalle: { comentario: COMENTARIO, codigo: CODIGO_CASO },
      creada_en: new Date().toISOString(),
      anonimizar_en: new Date().toISOString(),
    });
    t.paginaPublica.cambiarEntrada(OBRA_ID, entradaConTodo());
    await t.fotoPublicada(CAP_A);

    const cuerpos: string[] = [];
    for (const lang of ['es', 'en']) {
      const r = await t.app.request(`/api/v1/publica/obras/${CUI}?lang=${lang}`);
      expect(r.status).toBe(200);
      cuerpos.push(await r.text());
    }
    const cuadros = await t.app.request(
      `/api/v1/publica/obras/${CUI}/puntos/${PUNTO.codigo}/cuadros`,
    );
    cuerpos.push(await cuadros.text());

    for (const texto of cuerpos) {
      for (const privado of [COMENTARIO, CODIGO_CASO, MOTIVO, CREADA_POR]) {
        expect(texto).not.toContain(privado);
      }
      for (const campo of [
        'cita_opinion_id',
        'citaOpinionId',
        'cita_fragmento',
        'citaFragmento',
        'captura_id',
        'capturaId',
        'creada_por',
        'creadaPor',
      ]) {
        expect(texto).not.toContain(campo);
      }
    }
  });

  it('solo hay fotos aprobadas: una retirada o por aprobar no sale en los cuadros', async () => {
    const t = prepararPublica();
    await t.fotoPublicada(CAP_A);
    await t.fotoPorAprobar('00000000-0000-4000-8000-000000000a05');
    const r = await t.enviar('mod', `/fotos/${CAP_A}/retirar`, { motivo: 'Motivo' });
    expect(r.status).toBe(200);
    const vista = (await (await t.app.request(`/api/v1/publica/obras/${CUI}?lang=es`)).json()) as {
      puntos: { total: number; ultimo: unknown }[];
    };
    expect(vista.puntos[0]).toMatchObject({ total: 0, ultimo: null });
  });
});
