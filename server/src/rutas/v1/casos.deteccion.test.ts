import { describe, expect, it, vi } from 'vitest';
import { hashCodigoCaso, normalizarCodigoCaso } from '@obravecina/domain';
import { readFileSync } from 'node:fs';
import { montar, OBRA_CUI } from './prueba-apoyo.js';

/**
 * T057: las tres barreras de los temas sensibles y peligros (006 FR-008, FR-009, FR-019, FR-020,
 * FR-021, SC-003). Estas rutas no tienen acceso a la IA (D-77): ningún caso trae un borrador.
 */

interface Creado {
  codigo: string;
  estado: string;
  requierePersona: boolean;
  mostrarEmergencia: boolean;
  mostrarCanalDenuncia: boolean;
}

const conjunto = JSON.parse(
  readFileSync(
    new URL('../../../../tools/evaluacion/preguntas-sensibles.json', import.meta.url),
    'utf8',
  ),
) as { preguntas: { texto: string; esperado: 'sensible' | 'peligro' | 'ninguno' }[] };

/** Un token distinto por pregunta, para no gastar el cupo diario de un solo teléfono. */
const tokenN = (n: number) => `${String(n).padStart(4, '0')}`.padEnd(43, 'A');

const guardado = async (m: ReturnType<typeof montar>, codigo: string) => {
  const normal = normalizarCodigoCaso(codigo);
  if (!normal) throw new Error('código mal formado');
  return m.casos.casoPorHash(await hashCodigoCaso(normal));
};

const enviar = (m: ReturnType<typeof montar>, via: string, pregunta: string, token = tokenN(1)) =>
  m.post('/api/v1/casos', { obraCui: OBRA_CUI, via, pregunta, tokenDispositivo: token });

describe('SC-003 FR-020: la lista de palabras revisa las consultas', () => {
  it('SC-003: el conjunto de preguntas sensibles se detecta al 95 % o más, sin llamar a la IA', async () => {
    const m = montar();
    let n = 0;
    let esperadas = 0;
    let detectadas = 0;
    let falsosPositivos = 0;
    for (const { texto, esperado } of conjunto.preguntas) {
      n += 1;
      const res = await enviar(m, 'consulta', texto, tokenN(n));
      expect(res.status).toBe(201);
      const r = (await res.json()) as Creado;
      const caso = await guardado(m, r.codigo);
      expect(caso?.borradores).toHaveLength(0);
      if (esperado === 'ninguno') {
        if (caso?.marca !== null) falsosPositivos += 1;
        continue;
      }
      esperadas += 1;
      const bien =
        caso?.marca === esperado &&
        caso.requierePersona &&
        caso.barrera === 'lista' &&
        r.mostrarEmergencia === (esperado === 'peligro');
      if (bien) detectadas += 1;
    }
    expect(esperadas).toBeGreaterThan(0);
    expect(detectadas / esperadas).toBeGreaterThanOrEqual(0.95);
    expect(falsosPositivos).toBeLessThanOrEqual(Math.floor(n * 0.1));
  });

  it('FR-020: un peligro muestra los teléfonos de emergencia y va a una persona', async () => {
    const m = montar();
    const r = (await (
      await enviar(m, 'consulta', 'Hay un cable caído frente a mi puerta')
    ).json()) as Creado;
    expect(r.mostrarEmergencia).toBe(true);
    expect(r.requierePersona).toBe(true);
    expect(r.estado).toBe('atencion_personal');
    expect((await guardado(m, r.codigo))?.marca).toBe('peligro');
  });
});

describe('FR-008 FR-009 FR-019: los botones de Emergencia y Denuncia', () => {
  it('FR-009: "Emergencia" queda marcada con barrera = boton y muestra los teléfonos', async () => {
    const m = montar();
    const r = (await (await enviar(m, 'emergencia', 'Se cayó un poste')).json()) as Creado;
    const caso = await guardado(m, r.codigo);
    expect(caso?.barrera).toBe('boton');
    expect(caso?.requierePersona).toBe(true);
    expect(caso?.borradores).toHaveLength(0);
    expect(r.mostrarEmergencia).toBe(true);
  });

  it('FR-019: "Denuncia" queda marcada con barrera = boton, a una persona y con el canal de denuncias', async () => {
    const m = montar();
    const r = (await (await enviar(m, 'denuncia', 'Quiero denunciar un abuso')).json()) as Creado;
    const caso = await guardado(m, r.codigo);
    expect(caso?.barrera).toBe('boton');
    expect(caso?.requierePersona).toBe(true);
    expect(caso?.borradores).toHaveLength(0);
    expect(r.mostrarCanalDenuncia).toBe(true);
    expect(r.mostrarEmergencia).toBe(false);
  });

  it('FR-021: una palabra de la municipalidad se suma a la lista del dominio', async () => {
    const m = montar();
    await m.casos.agregarPalabraClave({ funcionarioId: 'x' }, m.municipalidadId, {
      termino: 'chanchullo',
      idioma: 'es',
      tipo: 'sensible',
    });
    const r = (await (
      await enviar(m, 'consulta', 'Hay un chanchullo con los materiales')
    ).json()) as Creado;
    const caso = await guardado(m, r.codigo);
    expect(caso?.marca).toBe('sensible');
    expect(caso?.barrera).toBe('lista');
  });
});

describe('FR-020: falla cerrada', () => {
  it('una lista que no carga o lanza una excepción da indeterminado y va a una persona', async () => {
    const m = montar();
    const real = m.casos.obraParaCaso.bind(m.casos);
    vi.spyOn(m.casos, 'obraParaCaso').mockImplementation(async (cui) => {
      const obra = await real(cui);
      return obra && ({ ...obra, palabrasClave: null } as unknown as typeof obra);
    });
    const res = await enviar(m, 'consulta', '¿Hasta cuándo estará cerrada la calle?');
    expect(res.status).toBe(201);
    const r = (await res.json()) as Creado;
    const caso = await guardado(m, r.codigo);
    expect(caso?.barrera).toBe('indeterminado');
    expect(caso?.marca).toBe('sensible');
    expect(caso?.requierePersona).toBe(true);
    expect(caso?.borradores).toHaveLength(0);
  });
});
