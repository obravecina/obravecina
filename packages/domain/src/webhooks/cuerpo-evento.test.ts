import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormatsModulo from 'ajv-formats';
import { describe, expect, expectTypeOf, it } from 'vitest';
import esquema from '../../../../server/src/contrato/eventos.v1.schema.json' with { type: 'json' };
import {
  cuerpoEvento,
  TIPOS_EVENTO,
  type EntradaEvento,
  type TipoEvento,
} from './cuerpo-evento.js';

const ajv = new Ajv2020({ allErrors: true, strict: false });
const addFormats =
  (addFormatsModulo as unknown as { default?: typeof addFormatsModulo }).default ??
  addFormatsModulo;
addFormats(ajv);
const validar = ajv.compile(esquema);

const BASE = {
  id: '7f1c2c7e-1d7e-4c37-9a51-3f0b8f3c2a10',
  creadoEn: '2026-12-19T12:00:00Z',
  cui: 'DEMO-0001',
  enlace: 'https://obravecina.example/api/v1/obras/DEMO-0001/puntos/K7MPQ2RX/time-lapse',
};
const PUNTO = { codigo: 'K7MPQ2RX', nombre_publico: 'Entrada principal del parque' };

const entradas: { [T in TipoEvento]: EntradaEvento<T> } = {
  'captura.aprobada': {
    ...BASE,
    punto: PUNTO,
    foto: {
      fecha: '2026-12-19T10:00:00-05:00',
      reducida: 'https://obravecina.example/api/v1/publica/imagenes/r-1.webp',
      completa: 'https://obravecina.example/api/v1/publica/imagenes/a-1.webp',
    },
  },
  'punto.actualizado': { ...BASE, punto: PUNTO, cambio: 'creado', estado: 'activo' },
  'resumen.semanal': {
    ...BASE,
    semana: '2026-W51',
    desde: '2026-12-14',
    hasta: '2026-12-20',
    animo: { base: 24, promedio: 3.8, distribucion: [1, 2, 6, 10, 5] },
    minimoPublicar: 10,
    fotos_aprobadas: 12,
    respuestas_publicadas: 3,
  },
  'respuesta.publicada': {
    ...BASE,
    punto: PUNTO,
    respuesta: {
      texto: 'Terminamos el viernes.',
      idioma: 'es',
      publicada_en: '2026-12-19T11:00:00Z',
    },
  },
  'punto.sin_fotos': {
    ...BASE,
    punto: PUNTO,
    dias_sin_fotos: 14,
    ultima_foto_en: '2026-12-05T10:00:00Z',
  },
};

describe('cuerpoEvento (D-117, FR-014, FR-026, FR-027, SC-007)', () => {
  it.each(TIPOS_EVENTO)('%s valida contra el esquema de eventos v1', (tipo) => {
    const cuerpo = cuerpoEvento(tipo, entradas[tipo] as never);
    const ok = validar(cuerpo);
    expect(validar.errors, JSON.stringify(validar.errors)).toBeNull();
    expect(ok).toBe(true);
    expect(cuerpo.schema_version).toBe(1);
    expect(cuerpo.tipo).toBe(tipo);
  });

  it('cubre los cinco tipos del contrato', () => {
    expect([...TIPOS_EVENTO].sort()).toEqual([
      'captura.aprobada',
      'punto.actualizado',
      'punto.sin_fotos',
      'respuesta.publicada',
      'resumen.semanal',
    ]);
  });

  it('el sobre común lleva id, creado_en, cui, punto, datos y enlace', () => {
    const c = cuerpoEvento('punto.actualizado', entradas['punto.actualizado']);
    expect(c).toEqual({
      id: BASE.id,
      schema_version: 1,
      tipo: 'punto.actualizado',
      creado_en: BASE.creadoEn,
      cui: 'DEMO-0001',
      punto: PUNTO,
      datos: { cambio: 'creado', estado: 'activo' },
      enlace: BASE.enlace,
    });
  });

  it('resumen.semanal y respuestas sin punto llevan punto null', () => {
    expect(cuerpoEvento('resumen.semanal', entradas['resumen.semanal']).punto).toBeNull();
    const r = cuerpoEvento('respuesta.publicada', {
      ...entradas['respuesta.publicada'],
      punto: null,
    });
    expect(r.punto).toBeNull();
    expect(validar(r)).toBe(true);
  });

  it('resumen.semanal con menos de opinion.minimo_publicar opiniones no lleva cifras', () => {
    const c = cuerpoEvento('resumen.semanal', {
      ...entradas['resumen.semanal'],
      animo: { base: 9, promedio: 4.2, distribucion: [0, 0, 1, 4, 4] },
    });
    expect(c.datos).toMatchObject({
      animo: { base: 9, pocas_opiniones: true, promedio: null, distribucion: null },
    });
    expect(validar(c)).toBe(true);
    const justo = cuerpoEvento('resumen.semanal', {
      ...entradas['resumen.semanal'],
      animo: { base: 10, promedio: 4.2, distribucion: [0, 0, 1, 4, 5] },
    });
    expect(justo.datos).toMatchObject({ animo: { pocas_opiniones: false, promedio: 4.2 } });
  });

  it('solo copia los campos públicos: un objeto con campos de más no los filtra al cuerpo', () => {
    const sucia = {
      ...entradas['captura.aprobada'],
      comentario: 'texto de un vecino',
      codigoCaso: 'ABC123',
      contacto: 'vecino@example.test',
      funcionario: 'Ana',
      ip: '10.0.0.1',
      fotoSinAprobar: 'x',
    } as never;
    const texto = JSON.stringify(cuerpoEvento('captura.aprobada', sucia));
    for (const prohibido of [
      'texto de un vecino',
      'ABC123',
      'vecino@example.test',
      'Ana',
      '10.0.0.1',
      '"x"',
    ])
      expect(texto).not.toContain(prohibido);
  });

  it('un tipo desconocido falla', () => {
    expect(() => cuerpoEvento('otro.tipo' as TipoEvento, {} as never)).toThrow();
  });

  it('las entradas no admiten comentario, código de caso, contacto, funcionario, captura sin aprobar ni IP', () => {
    type Todas = EntradaEvento<TipoEvento>;
    for (const prohibido of [
      'comentario',
      'codigoCaso',
      'contacto',
      'funcionario',
      'ip',
      'capturaSinAprobar',
    ] as const)
      expectTypeOf<Todas>().not.toHaveProperty(prohibido);

    // Un campo privado en un literal no compila.
    cuerpoEvento('captura.aprobada', {
      ...entradas['captura.aprobada'],
      // @ts-expect-error — `comentario` no existe en la entrada
      comentario: 'x',
    });
    cuerpoEvento('punto.sin_fotos', {
      ...entradas['punto.sin_fotos'],
      // @ts-expect-error — `ip` no existe en la entrada
      ip: '1.1.1.1',
    });
    cuerpoEvento('respuesta.publicada', {
      ...entradas['respuesta.publicada'],
      // @ts-expect-error — `funcionario` no existe en la entrada
      funcionario: 'Ana',
    });
  });
});
