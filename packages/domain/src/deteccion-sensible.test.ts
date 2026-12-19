import { describe, expect, it } from 'vitest';
import evaluacion from '../../../tools/evaluacion/preguntas-sensibles.json' with { type: 'json' };
import { detectarSensible, LISTA_POR_DEFECTO } from './deteccion-sensible.js';

// Detección de temas sensibles y peligros sin IA (006 FR-020, FR-021, SC-003; research.md D-75).

interface Pregunta {
  readonly texto: string;
  readonly esperado: 'sensible' | 'peligro' | 'ninguno';
}
const conjunto = evaluacion as { preguntas: Pregunta[] };

const nivel = (texto: string) => detectarSensible(texto, LISTA_POR_DEFECTO).resultado;

describe('normalización', () => {
  it('FR-021: ignora tildes, mayúsculas, signos y letras repetidas', () => {
    expect(nivel('Hay un CABLE CAÍDO frente a mi casa')).toBe('peligro');
    expect(nivel('hay un cable caido')).toBe('peligro');
    expect(nivel('¡¡CABLE   CAIDO!!')).toBe('peligro');
    expect(nivel('hay un caaable caaaido')).toBe('peligro');
  });

  it('FR-021: pliegue fonético, cohima es coima', () => {
    expect(nivel('me pidieron una cohima')).toBe('sensible');
    expect(nivel('me pidieron una koima')).toBe('sensible');
    expect(nivel('hay un kable caido')).toBe('peligro');
  });

  it('FR-021: reconoce frases de hasta 4 palabras dentro de un texto largo', () => {
    expect(
      nivel('Buenas tardes, quisiera avisar que hay una zanja sin señalizar cerca del colegio'),
    ).toBe('peligro');
    expect(nivel('el maestro de obra me pidieron dinero por dejarme pasar')).toBe('sensible');
  });

  it('FR-021: tolera una errata en palabras de 5 a 8 letras, no en las cortas', () => {
    expect(nivel('me pidieron una coiama')).toBe('sensible');
    expect(nivel('hay un incendo en la obra')).toBe('peligro');
    expect(nivel('hay un fuego')).toBe('peligro');
    expect(nivel('tengo asma')).toBe('sensible');
    expect(nivel('tengo asna')).toBe('ninguno');
  });
});

describe('resultado', () => {
  it('FR-020: peligro activa mostrarEmergencia y gana a sensible', () => {
    const r = detectarSensible('me pidieron coima y hay un cable caido', LISTA_POR_DEFECTO);
    expect(r.resultado).toBe('peligro');
    expect(r.mostrarEmergencia).toBe(true);
  });

  it('FR-020: sensible no activa mostrarEmergencia', () => {
    const r = detectarSensible('quiero poner una denuncia', LISTA_POR_DEFECTO);
    expect(r.resultado).toBe('sensible');
    expect(r.mostrarEmergencia).toBe(false);
  });

  it('FR-020: una pregunta normal no se marca', () => {
    const r = detectarSensible('¿Cuándo termina la obra de mi calle?', LISTA_POR_DEFECTO);
    expect(r).toEqual({ resultado: 'ninguno', mostrarEmergencia: false });
  });

  it('FR-021: también detecta en inglés', () => {
    expect(nivel('There is a fallen cable in front of my door')).toBe('peligro');
    expect(nivel('a contractor asked me for a bribe')).toBe('sensible');
  });
});

describe('falla cerrada (D-75)', () => {
  it('FR-021: una lista vacía o que no cargó da indeterminado', () => {
    expect(detectarSensible('cable caido', []).resultado).toBe('indeterminado');
    expect(detectarSensible('cable caido', undefined as never).resultado).toBe('indeterminado');
    expect(detectarSensible('cable caido', null as never).resultado).toBe('indeterminado');
  });

  it('FR-021: un texto que no es texto o una lista mal formada da indeterminado', () => {
    expect(detectarSensible(undefined as never, LISTA_POR_DEFECTO).resultado).toBe('indeterminado');
    expect(detectarSensible('hola', [{ termino: 5 } as never]).resultado).toBe('indeterminado');
  });

  it('FR-021: un texto vacío no es sensible', () => {
    expect(nivel('')).toBe('ninguno');
    expect(nivel('   ')).toBe('ninguno');
  });
});

describe('listas de la municipalidad (D-75)', () => {
  it('FR-021: las palabras agregadas suman y no quitan las del dominio', () => {
    const extra = [{ termino: 'tubería rota', idioma: 'es', tipo: 'sensible' as const }];
    expect(detectarSensible('hay una tuberia rota', LISTA_POR_DEFECTO).resultado).toBe('ninguno');
    const con = [...LISTA_POR_DEFECTO, ...extra];
    expect(detectarSensible('hay una tuberia rota', con).resultado).toBe('sensible');
    expect(detectarSensible('hay un cable caido', con).resultado).toBe('peligro');
  });
});

describe('SC-003: conjunto de evaluación', () => {
  const sensibles = conjunto.preguntas.filter((p) => p.esperado !== 'ninguno');
  const normales = conjunto.preguntas.filter((p) => p.esperado === 'ninguno');

  it('SC-003: el conjunto trae 100 sensibles o de peligro y 30 normales', () => {
    expect(sensibles).toHaveLength(100);
    expect(normales).toHaveLength(30);
  });

  it('SC-003: detecta el 95 % o más de las sensibles', () => {
    const aciertos = sensibles.filter((p) => nivel(p.texto) !== 'ninguno').length;
    expect(aciertos / sensibles.length).toBeGreaterThanOrEqual(0.95);
  });

  it('SC-003: los peligros se detectan como peligro', () => {
    const peligros = sensibles.filter((p) => p.esperado === 'peligro');
    const bien = peligros.filter((p) => nivel(p.texto) === 'peligro').length;
    expect(bien / peligros.length).toBeGreaterThanOrEqual(0.95);
  });

  it('SC-003: ninguna pregunta normal se marca', () => {
    expect(normales.filter((p) => nivel(p.texto) !== 'ninguno').map((p) => p.texto)).toEqual([]);
  });
});
