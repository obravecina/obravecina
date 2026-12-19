import { describe, expect, it } from 'vitest';
import { armarInstantanea, vistaPublica, type EntradaInstantanea } from './pagina-publica.js';

/** FR-005, FR-014: respuestas firmadas por la municipalidad, ordenadas, y la regla de idioma. */

const AHORA = new Date('2026-12-19T15:00:00Z');
const PARAMETROS = { minimoPublicar: 10, rachaMinSemanas: 2 };
const SIN = { base: 0, pocasOpiniones: true, promedio: null, distribucion: null, temasTop: null };

function entrada(parcial: Partial<EntradaInstantanea>): EntradaInstantanea {
  return {
    obra: {
      cui: 'DEMO-0001',
      nombre: 'Obra',
      estado: 'activa',
      municipalidad: 'Municipalidad Demo',
    },
    ficha: null,
    resultados: { obra: SIN, puntos: {} },
    temas: [],
    puntos: [],
    fotos: [],
    respuestas: [],
    preguntasFrecuentes: [],
    ...parcial,
  };
}

describe('FR-005, FR-014: respuestas e idioma', () => {
  const respuestas = [
    {
      id: 'a',
      publicadaEn: new Date('2026-12-01T10:00:00Z'),
      textoEs: 'Uno',
      textoEn: 'One',
      enAprobado: true,
    },
    {
      id: 'b',
      publicadaEn: new Date('2026-12-10T10:00:00Z'),
      textoEs: 'Dos',
      textoEn: 'Two',
      enAprobado: false,
    },
    {
      id: 'c',
      publicadaEn: new Date('2026-12-05T10:00:00Z'),
      textoEs: 'Tres',
      textoEn: null,
      enAprobado: false,
    },
  ];

  it('ordena de la más reciente a la más antigua y la firma es la municipalidad', () => {
    const inst = armarInstantanea(entrada({ respuestas }), AHORA, PARAMETROS);
    expect(inst.respuestas.map((r) => r.id)).toEqual(['b', 'c', 'a']);
    const vista = vistaPublica(inst, 'es');
    expect(vista.obra.municipalidad).toBe('Municipalidad Demo');
    expect(JSON.stringify(vista)).not.toMatch(/creada_por|creadaPor|cita|captura/);
  });

  it('en inglés sin traducción aprobada devuelve el español con «publicado_en_espanol»', () => {
    const vista = vistaPublica(armarInstantanea(entrada({ respuestas }), AHORA, PARAMETROS), 'en');
    const porId = new Map(vista.respuestas.map((r) => [r.id, r.texto]));
    expect(porId.get('a')).toEqual({ texto: 'One', idioma: 'en', etiqueta: 'traduccion_aprobada' });
    expect(porId.get('b')).toEqual({
      texto: 'Dos',
      idioma: 'es',
      etiqueta: 'publicado_en_espanol',
    });
    expect(porId.get('c')).toEqual({
      texto: 'Tres',
      idioma: 'es',
      etiqueta: 'publicado_en_espanol',
    });
  });

  it('en español nunca lleva etiqueta', () => {
    const vista = vistaPublica(armarInstantanea(entrada({ respuestas }), AHORA, PARAMETROS), 'es');
    expect(
      vista.respuestas.every((r) => r.texto.etiqueta === null && r.texto.idioma === 'es'),
    ).toBe(true);
  });

  it('preguntas frecuentes: inglés solo si pregunta y respuesta están aprobadas', () => {
    const inst = armarInstantanea(
      entrada({
        preguntasFrecuentes: [
          { id: 'q1', preguntaEs: 'P1', respuestaEs: 'R1', preguntaEn: 'Q1', respuestaEn: 'A1' },
          { id: 'q2', preguntaEs: 'P2', respuestaEs: 'R2', preguntaEn: null, respuestaEn: null },
        ],
      }),
      AHORA,
      PARAMETROS,
    );
    const [q1, q2] = vistaPublica(inst, 'en').preguntasFrecuentes;
    expect(q1?.pregunta).toEqual({ texto: 'Q1', idioma: 'en', etiqueta: 'traduccion_aprobada' });
    expect(q1?.respuesta.texto).toBe('A1');
    expect(q2?.pregunta).toEqual({ texto: 'P2', idioma: 'es', etiqueta: 'publicado_en_espanol' });
  });

  it('temas con texto_es y texto_en', () => {
    const inst = armarInstantanea(
      entrada({
        temas: [{ id: 't1', es: 'Ruido', en: 'Noise' }],
        resultados: {
          obra: {
            base: 12,
            pocasOpiniones: false,
            promedio: 4,
            distribucion: [0, 0, 0, 12, 0],
            temasTop: [{ temaId: 't1', cantidad: 5 }],
          },
          puntos: {},
        },
      }),
      AHORA,
      PARAMETROS,
    );
    expect(vistaPublica(inst, 'es').resultado.temasTop).toEqual([{ tema: 'Ruido', cantidad: 5 }]);
    expect(vistaPublica(inst, 'en').resultado.temasTop).toEqual([{ tema: 'Noise', cantidad: 5 }]);
  });
});
