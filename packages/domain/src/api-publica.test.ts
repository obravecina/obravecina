import { describe, expect, expectTypeOf, it } from 'vitest';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormatsModulo from 'ajv-formats';
import contrato from '../../../server/src/contrato/openapi.v1.json' with { type: 'json' };
import { resumenApi, timeLapseApi, type ResumenObraApi, type TimeLapseApi } from './api-publica.js';
import {
  armarInstantanea,
  type EntradaInstantanea,
  type FotoEntrada,
  type InstantaneaPublica,
} from './pagina-publica.js';

/**
 * FR-004, FR-005, D-120: la proyección pública de la API sale de la instantánea de 007 y valida con
 * `ResumenObra` y `TimeLapse` del contrato.
 */

const AHORA = new Date('2026-12-19T15:00:00Z');
const PARAMETROS = { minimoPublicar: 10, rachaMinSemanas: 2 };
const BASE = 'https://demo.obravecina.example';
const DIA = 86_400_000;
const clave = (n: number) => String(n).padStart(22, 'A');

const addFormats =
  (addFormatsModulo as unknown as { default?: typeof addFormatsModulo }).default ??
  addFormatsModulo;
const ajv = new Ajv2020({ strict: false, allErrors: true });
addFormats(ajv);
ajv.addSchema({ ...contrato, $id: 'contrato' });
const validar = (esquema: 'ResumenObra' | 'TimeLapse', cuerpo: unknown) => {
  const v = ajv.compile({ $ref: `contrato#/components/schemas/${esquema}` });
  expect(v(cuerpo), JSON.stringify(v.errors)).toBe(true);
};

function foto(puntoId: string, dias: number, n: number): FotoEntrada {
  return { puntoId, clave: clave(n), capturadaEn: new Date(AHORA.getTime() - dias * DIA) };
}

function instantanea(base: number, fotos: readonly FotoEntrada[] = []): InstantaneaPublica {
  const con = base >= PARAMETROS.minimoPublicar;
  const entrada: EntradaInstantanea = {
    obra: { cui: 'DEMO-0001', nombre: 'Obra', estado: 'activa', municipalidad: 'Muni Demo' },
    ficha: {
      queSeConstruye: 'Parque',
      ejecutor: 'Consorcio Demo',
      monto: 1000,
      moneda: 'PEN',
      plazoInicio: '2026-01-01',
      plazoFin: '2026-12-31',
      avancePct: 40,
      fuente: 'Demostración',
      datosAl: AHORA,
    },
    resultados: {
      obra: {
        base,
        pocasOpiniones: !con,
        promedio: con ? 3.5 : null,
        distribucion: con ? [1, 2, 3, 2, 2] : null,
        temasTop: con ? [{ temaId: 't1', cantidad: 4 }] : null,
      },
      puntos: {},
    },
    temas: [{ id: 't1', es: 'Ruido', en: 'Noise' }],
    puntos: [
      { id: 'p1', codigo: 'K7MPQ2RX', nombre: 'Entrada', estado: 'activo' },
      { id: 'p2', codigo: 'H4TWN8CE', nombre: 'Esquina', estado: 'inactivo' },
    ],
    fotos,
    respuestas: [
      {
        id: 'r1',
        publicadaEn: AHORA,
        textoEs: 'Gracias',
        textoEn: null,
        enAprobado: false,
      },
    ],
    preguntasFrecuentes: [],
  };
  return armarInstantanea(entrada, AHORA, PARAMETROS);
}

const RESPUESTA = { texto: '', idioma: 'es', publicada_en: '' } as const;
const PUNTO_API = { codigo: '', nombre_publico: '' };
const FOTO_API = { fecha: '', reducida: '', completa: '' };
const TIME_LAPSE_VACIO = { cui: '', punto: PUNTO_API, fotos: [] };

describe('resumenApi (FR-004, FR-005)', () => {
  it('valida con ResumenObra y arma los enlaces con la base', () => {
    const inst = instantanea(12, [foto('p1', 3, 1), foto('p1', 10, 2)]);
    const r = resumenApi(inst, BASE);
    validar('ResumenObra', r);
    expect(r.cui).toBe('DEMO-0001');
    expect(r.ficha?.descripcion).toBe('Parque');
    expect(r.animo).toEqual({
      base: 12,
      pocas_opiniones: false,
      promedio: 3.5,
      distribucion: [1, 2, 3, 2, 2],
    });
    expect(r.temas).toEqual([{ texto: 'Ruido', menciones: 4 }]);
    const punto = r.puntos[0];
    expect(punto?.time_lapse).toBe(`${BASE}/api/v1/obras/DEMO-0001/puntos/K7MPQ2RX/time-lapse`);
    expect(punto?.ultima_foto?.fecha).toBe(new Date(AHORA.getTime() - 3 * DIA).toISOString());
    expect(punto?.ultima_foto?.reducida).toBe(
      `${BASE}/api/v1/publica/imagenes/${clave(1)}-480.webp`,
    );
    expect(punto?.ultima_foto?.completa).toBe(
      `${BASE}/api/v1/publica/imagenes/${clave(1)}-1280.webp`,
    );
    expect(r.puntos[1]?.ultima_foto).toBeNull();
    expect(r.respuestas).toEqual([
      { texto: 'Gracias', idioma: 'es', publicada_en: AHORA.toISOString() },
    ]);
  });

  it('una base con barra final no duplica la barra', () => {
    const r = resumenApi(instantanea(12), `${BASE}/`);
    expect(r.puntos[0]?.time_lapse.startsWith(`${BASE}/api/`)).toBe(true);
  });

  it('con menos de opinion.minimo_publicar opiniones: pocas_opiniones y ninguna cifra', () => {
    const r = resumenApi(instantanea(9), BASE);
    validar('ResumenObra', r);
    expect(r.animo.pocas_opiniones).toBe(true);
    expect(r.animo.promedio).toBeNull();
    expect(r.animo.distribucion).toBeNull();
    expect(r.temas).toEqual([]);
  });

  it('aunque la instantánea traiga cifras con base corta, no salen (regla de 10)', () => {
    const inst = instantanea(12);
    const manipulada: InstantaneaPublica = { ...inst, resultado: { ...inst.resultado, base: 4 } };
    const r = resumenApi(manipulada, BASE);
    expect(r.animo).toMatchObject({ pocas_opiniones: true, promedio: null, distribucion: null });
    expect(r.temas).toEqual([]);
  });

  it('el idioma elige los temas y las metas; sin traducción aprobada, la respuesta sale en es', () => {
    const inst = instantanea(12, [foto('p1', 1, 1)]);
    const en = resumenApi(inst, BASE, 'en');
    expect(en.temas[0]?.texto).toBe('Noise');
    expect(en.respuestas[0]).toMatchObject({ texto: 'Gracias', idioma: 'es' });
    expect(resumenApi(inst, BASE, 'es').temas[0]?.texto).toBe('Ruido');
  });

  it('no tiene campos para comentarios, códigos de caso, contactos ni funcionarios', () => {
    expectTypeOf<ResumenObraApi>().not.toHaveProperty('comentarios');
    expectTypeOf<ResumenObraApi>().not.toHaveProperty('casos');
    expectTypeOf<ResumenObraApi>().not.toHaveProperty('contacto');
    expectTypeOf<ResumenObraApi>().not.toHaveProperty('funcionarios');
    expectTypeOf<TimeLapseApi>().not.toHaveProperty('comentarios');
    expectTypeOf<TimeLapseApi['fotos'][number]>().not.toHaveProperty('captura_id');
    // Un campo de más en un literal es un error de tipos: la salida no tiene dónde ponerlo.
    // @ts-expect-error la salida no admite un comentario
    const _a: ResumenObraApi['respuestas'][number] = { ...RESPUESTA, comentario: 'x' };
    // @ts-expect-error la salida no admite un código de caso
    const _b: TimeLapseApi = { ...TIME_LAPSE_VACIO, codigo_caso: 'x' };
    // @ts-expect-error la salida no admite un contacto
    const _c: TimeLapseApi['punto'] = { ...PUNTO_API, contacto: 'x' };
    // @ts-expect-error la salida no admite un dato de funcionario
    const _d: TimeLapseApi['fotos'][number] = { ...FOTO_API, funcionario: 'x' };
    void [_a, _b, _c, _d];
  });
});

describe('timeLapseApi (FR-004, D-120)', () => {
  it('trae las fotos de la más antigua a la más nueva y valida con TimeLapse', () => {
    const inst = instantanea(12, [
      foto('p1', 3, 1),
      foto('p1', 20, 2),
      foto('p1', 10, 3),
      foto('p2', 1, 4),
    ]);
    const t = timeLapseApi(inst, 'K7MPQ2RX', BASE);
    expect(t).toBeDefined();
    validar('TimeLapse', t);
    expect(t?.cui).toBe('DEMO-0001');
    expect(t?.punto).toEqual({ codigo: 'K7MPQ2RX', nombre_publico: 'Entrada' });
    expect(t?.fotos.map((f) => f.reducida.split('/').pop())).toEqual([
      `${clave(2)}-480.webp`,
      `${clave(3)}-480.webp`,
      `${clave(1)}-480.webp`,
    ]);
    const fechas = t?.fotos.map((f) => Date.parse(f.fecha)) ?? [];
    expect([...fechas].sort((a, b) => a - b)).toEqual(fechas);
    expect(t?.fotos[0]?.completa).toBe(`${BASE}/api/v1/publica/imagenes/${clave(2)}-1280.webp`);
  });

  it('un punto sin fotos da una lista vacía y un código que no es de la obra, undefined', () => {
    const inst = instantanea(12);
    const t = timeLapseApi(inst, 'H4TWN8CE', BASE);
    validar('TimeLapse', t);
    expect(t?.fotos).toEqual([]);
    expect(timeLapseApi(inst, 'ZZZZZZZZ', BASE)).toBeUndefined();
  });
});
