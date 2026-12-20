import { describe, expect, it } from 'vitest';
import {
  armarInstantanea,
  vistaPublica,
  type EntradaInstantanea,
  type InstantaneaPublica,
} from './pagina-publica.js';

/** 010 FR-017: la instantánea guarda si la municipalidad es de demostración. */

const PARAMS = { minimoPublicar: 10, rachaMinSemanas: 2 };
const AHORA = new Date('2026-12-20T15:00:00Z');

function entrada(demostracion?: boolean): EntradaInstantanea {
  return {
    obra: {
      cui: '1234567',
      nombre: 'Obra',
      estado: 'activa',
      municipalidad: 'Muni',
      ...(demostracion !== undefined && { demostracion }),
    },
    ficha: null,
    resultados: {
      obra: { base: 0, pocasOpiniones: true, promedio: null, distribucion: null, temasTop: null },
      puntos: {},
    },
    temas: [],
    puntos: [],
    fotos: [],
    respuestas: [],
    preguntasFrecuentes: [],
  };
}

describe('FR-017 demostración en la instantánea', () => {
  it('armarInstantanea copia obra.demostracion', () => {
    expect(armarInstantanea(entrada(true), AHORA, PARAMS).obra.demostracion).toBe(true);
    expect(armarInstantanea(entrada(false), AHORA, PARAMS).obra.demostracion).toBe(false);
  });

  it('vistaPublica devuelve false si la instantánea guardada antes de la 010 no trae el campo', () => {
    const vieja = armarInstantanea(entrada(), AHORA, PARAMS);
    const obraVieja: { demostracion?: boolean } = { ...vieja.obra };
    delete obraVieja.demostracion;
    const sinCampo = { ...vieja, obra: obraVieja } as InstantaneaPublica;
    expect(vistaPublica(sinCampo, 'es').obra.demostracion).toBe(false);
  });

  it('vistaPublica conserva true', () => {
    const inst = armarInstantanea(entrada(true), AHORA, PARAMS);
    expect(vistaPublica(inst, 'en').obra.demostracion).toBe(true);
  });
});
