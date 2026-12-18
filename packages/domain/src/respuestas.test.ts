import { describe, expect, it } from 'vitest';
import {
  ESTADOS_RESPUESTA,
  aplicarEdicionTexto,
  claveIdempotenciaRespuesta,
  cuerpoEventoRespuestaPublicada,
  emiteEventoRespuestaPublicada,
  esVisibleEnPaginaPublica,
  textoPublicoRespuesta,
  transicionRespuesta,
  validarMotivoRetiro,
  validarTextoRespuesta,
} from './respuestas.js';

/**
 * T041 (US5): respuestas «nos dijeron, hicimos» (FR-012, FR-030, FR-036; research.md D-53).
 * Un borrador no es público; publicar escribe el evento una sola vez; editar y retirar no piden
 * otro; `retirada` no vuelve a borrador.
 */
const ID = '00000000-0000-4000-8000-000000000a01';

describe('FR-012 FR-036: estados y transiciones de una respuesta', () => {
  it('FR-012: hay tres estados y solo `publicada` es pública', () => {
    expect([...ESTADOS_RESPUESTA]).toEqual(['borrador', 'publicada', 'retirada']);
    expect(esVisibleEnPaginaPublica('borrador')).toBe(false);
    expect(esVisibleEnPaginaPublica('publicada')).toBe(true);
    expect(esVisibleEnPaginaPublica('retirada')).toBe(false);
  });

  it('FR-012: borrador → publicada → retirada, y nada más', () => {
    expect(transicionRespuesta('borrador', 'editar')).toBe('borrador');
    expect(transicionRespuesta('borrador', 'publicar')).toBe('publicada');
    expect(transicionRespuesta('borrador', 'retirar')).toBeNull();
    expect(transicionRespuesta('publicada', 'editar')).toBe('publicada');
    expect(transicionRespuesta('publicada', 'retirar')).toBe('retirada');
    expect(transicionRespuesta('publicada', 'publicar')).toBeNull();
  });

  it('FR-012: `retirada` no vuelve a borrador ni a publicada', () => {
    for (const accion of ['editar', 'publicar', 'retirar'] as const) {
      expect(transicionRespuesta('retirada', accion)).toBeNull();
    }
  });

  it('FR-036: solo publicar un borrador escribe `respuesta.publicada`; editar y retirar no', () => {
    expect(emiteEventoRespuestaPublicada('borrador', 'publicar')).toBe(true);
    expect(emiteEventoRespuestaPublicada('borrador', 'editar')).toBe(false);
    expect(emiteEventoRespuestaPublicada('publicada', 'editar')).toBe(false);
    expect(emiteEventoRespuestaPublicada('publicada', 'retirar')).toBe(false);
    expect(emiteEventoRespuestaPublicada('publicada', 'publicar')).toBe(false);
    expect(emiteEventoRespuestaPublicada('retirada', 'publicar')).toBe(false);
  });

  it('FR-036: la clave de idempotencia es una por respuesta', () => {
    expect(claveIdempotenciaRespuesta(ID)).toBe(`respuesta:${ID}:publicada`);
  });
});

describe('FR-012 FR-030: edición y versión en inglés', () => {
  const base = { textoEs: 'Se riega la calle.', textoEn: 'The street is watered.' } as const;

  it('FR-012: editar un borrador no lo marca como editado', () => {
    const r = aplicarEdicionTexto(
      'borrador',
      { ...base, textoEnEstado: 'propuesta' },
      { textoEs: 'Se riega dos veces al día.' },
    );
    expect(r.editada).toBe(false);
  });

  it('FR-030: editar el español de una publicada marca `editada` y borra el inglés anterior', () => {
    const r = aplicarEdicionTexto(
      'publicada',
      { ...base, textoEnEstado: 'aprobada' },
      { textoEs: 'Ahora se riega dos veces al día.' },
    );
    expect(r).toEqual({
      textoEs: 'Ahora se riega dos veces al día.',
      textoEn: null,
      textoEnEstado: 'ausente',
      editada: true,
    });
  });

  it('FR-030: corregir el inglés de una publicada exige aprobarlo otra vez', () => {
    const r = aplicarEdicionTexto(
      'publicada',
      { ...base, textoEnEstado: 'aprobada' },
      { textoEn: 'The street is watered twice a day.' },
    );
    expect(r.textoEnEstado).toBe('propuesta');
    expect(r.textoEn).toBe('The street is watered twice a day.');
    expect(r.editada).toBe(true);
  });

  it('FR-012: una edición idéntica no cambia nada', () => {
    const r = aplicarEdicionTexto(
      'publicada',
      { ...base, textoEnEstado: 'aprobada' },
      { textoEs: base.textoEs },
    );
    expect(r).toEqual({ ...base, textoEnEstado: 'aprobada', editada: false });
  });
});

describe('FR-012 FR-030 FR-036: texto público y cuerpo del evento', () => {
  const publicada = {
    estado: 'publicada',
    textoEs: 'Se riega la calle.',
    textoEn: 'The street is watered.',
    textoEnEstado: 'aprobada',
  } as const;

  it('FR-030: el inglés aprobado se muestra con la etiqueta de traducción automática aprobada', () => {
    expect(textoPublicoRespuesta(publicada, 'en', true)).toEqual({
      texto: 'The street is watered.',
      idioma: 'en',
      etiqueta: 'traduccion_aprobada',
    });
  });

  it('FR-030: sin inglés aprobado, o con la opción apagada, sale el español con «Published in Spanish»', () => {
    expect(textoPublicoRespuesta({ ...publicada, textoEnEstado: 'propuesta' }, 'en', true)).toEqual(
      { texto: 'Se riega la calle.', idioma: 'es', etiqueta: 'publicado_en_espanol' },
    );
    expect(textoPublicoRespuesta(publicada, 'en', false)).toEqual({
      texto: 'Se riega la calle.',
      idioma: 'es',
      etiqueta: 'publicado_en_espanol',
    });
  });

  it('FR-030: en español no hay etiqueta', () => {
    expect(textoPublicoRespuesta(publicada, 'es', true)).toEqual({
      texto: 'Se riega la calle.',
      idioma: 'es',
      etiqueta: null,
    });
  });

  it('FR-012: un borrador o una retirada no tienen texto público', () => {
    expect(textoPublicoRespuesta({ ...publicada, estado: 'borrador' }, 'es', true)).toBeNull();
    expect(textoPublicoRespuesta({ ...publicada, estado: 'retirada' }, 'en', true)).toBeNull();
  });

  it('FR-036: el cuerpo lleva solo datos públicos, `schema_version` 1 y el inglés solo si estaba aprobado', () => {
    const fecha = new Date('2026-12-18T15:00:00Z');
    const aprobado = cuerpoEventoRespuestaPublicada({
      respuestaId: ID,
      obraCui: 'DEMO-0001',
      publicadaEn: fecha,
      textoEs: publicada.textoEs,
      textoEn: publicada.textoEn,
      textoEnEstado: 'aprobada',
    });
    expect(aprobado).toEqual({
      schema_version: 1,
      respuesta_id: ID,
      obra_cui: 'DEMO-0001',
      publicada_en: '2026-12-18T15:00:00.000Z',
      texto_es: 'Se riega la calle.',
      texto_en: 'The street is watered.',
    });
    const propuesto = cuerpoEventoRespuestaPublicada({
      respuestaId: ID,
      obraCui: 'DEMO-0001',
      publicadaEn: fecha,
      textoEs: publicada.textoEs,
      textoEn: publicada.textoEn,
      textoEnEstado: 'propuesta',
    });
    expect(propuesto).not.toHaveProperty('texto_en');
    expect(JSON.stringify(propuesto)).not.toMatch(/creada_por|funcionario|nombre/i);
  });
});

describe('FR-012: límites de texto', () => {
  it('el texto va de 1 al tope del catálogo, sin contar los espacios de los bordes', () => {
    expect(validarTextoRespuesta('  ', 1000)).toBe(false);
    expect(validarTextoRespuesta('a', 1000)).toBe(true);
    expect(validarTextoRespuesta('a'.repeat(1000), 1000)).toBe(true);
    expect(validarTextoRespuesta('a'.repeat(1001), 1000)).toBe(false);
  });

  it('el motivo del retiro va de 1 a 280 caracteres', () => {
    expect(validarMotivoRetiro('')).toBe(false);
    expect(validarMotivoRetiro('Error de datos')).toBe(true);
    expect(validarMotivoRetiro('a'.repeat(281))).toBe(false);
  });
});
