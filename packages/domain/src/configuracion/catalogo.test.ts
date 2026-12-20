import { describe, expect, it } from 'vitest';
import {
  catalogo,
  numeroVigente,
  parametro,
  validarValor,
  valorVigente,
  type NivelConfigurable,
  type Parametro,
  type ParametroNumerico,
} from './catalogo.js';

/**
 * T068, principio XIII y 001/research.md D-17: reglas del catálogo. La comparación con el
 * inventario de la 009 está en tests/parametros/inventario.test.ts.
 */
function numerico(clave: string): ParametroNumerico {
  const p = parametro(clave);
  if (p.tipo === 'texto') throw new Error(`${clave} no es numérico`);
  return p;
}

function nivelDe(p: Parametro): NivelConfigurable {
  if (p.cambiaDesde === 'solo_codigo') throw new Error(`${p.clave} es solo código`);
  return p.cambiaDesde;
}

describe('catálogo de parámetros (principio XIII)', () => {
  it('no repite claves', () => {
    const claves = catalogo.map((p) => p.clave);
    expect(new Set(claves).size).toBe(claves.length);
  });

  describe.each(catalogo.map((p) => [p.clave, p] as const))('%s', (clave, p) => {
    it('tiene un defecto válido dentro de su rango o su lista', () => {
      if (p.tipo === 'texto') {
        expect(p.permitidos).toContain(p.defecto);
        return;
      }
      expect(p.min).toBeLessThanOrEqual(p.defecto);
      expect(p.defecto).toBeLessThanOrEqual(p.max);
      if (p.tipo === 'entero') expect(Number.isInteger(p.defecto)).toBe(true);
    });

    it('valorVigente devuelve el defecto si ningún nivel fija otro valor', () => {
      expect(valorVigente(clave)).toBe(p.defecto);
    });
  });

  it('FR-012 y FR-004: las claves de la 005 tienen los rangos del inventario de la 009', () => {
    const esperado: Record<string, [number, number, number, string, string?]> = {
      'propuesta.distancia_max_m': [300, 100, 1000, 'obra'],
      'propuesta.duplicado_distancia_m': [15, 5, 50, 'municipalidad'],
      'propuesta.duplicado_rumbo_grados': [30, 10, 90, 'municipalidad'],
      'propuesta.por_telefono_obra_semana': [1, 1, 3, 'municipalidad'],
      'propuesta.motivo_max_caracteres': [200, 100, 500, 'municipalidad', 'solo_bajar'],
      'propuesta.atrasada_dias': [7, 3, 14, 'municipalidad'],
      'obra.puntos_max_activos': [12, 3, 30, 'obra'],
      'propuesta.cupo_retencion_semanas': [2, 1, 2, 'instalacion', 'solo_bajar'],
      'propuesta.codigo_consulta_dias': [90, 30, 180, 'municipalidad', 'solo_bajar'],
    };
    for (const [clave, [defecto, min, max, nivel, privacidad]] of Object.entries(esperado)) {
      const p = numerico(clave);
      expect([p.defecto, p.min, p.max, p.cambiaDesde, p.privacidad]).toEqual([
        defecto,
        min,
        max,
        nivel,
        privacidad,
      ]);
    }
  });

  it('FR-001, FR-012, FR-014, FR-026 y D-79: las claves de la 006 tienen los rangos esperados', () => {
    const esperado: Record<string, [number, number, number, string, string?]> = {
      'caso.pregunta_max_caracteres': [500, 200, 1000, 'municipalidad', 'solo_bajar'],
      'caso.preguntas_por_telefono_dia': [3, 1, 10, 'municipalidad'],
      'caso.cierre_sin_reaccion_dias': [14, 7, 30, 'municipalidad'],
      'caso.retencion_dias': [90, 30, 180, 'municipalidad', 'solo_bajar'],
      'caso.respuesta_objetivo_dias': [3, 1, 10, 'municipalidad'],
      'ia.tope_mensual_usd': [10, 0, 100, 'municipalidad'],
    };
    for (const [clave, [defecto, min, max, nivel, privacidad]] of Object.entries(esperado)) {
      const p = numerico(clave);
      expect([p.defecto, p.min, p.max, p.cambiaDesde, p.privacidad]).toEqual([
        defecto,
        min,
        max,
        nivel,
        privacidad,
      ]);
    }
    expect(numerico('ia.tope_mensual_usd').unidad).toBe('usd');
  });

  it('FR-009, FR-010 y FR-018: las claves de la 007 tienen los rangos esperados', () => {
    const esperado: Record<string, [number, number, number, string, string?]> = {
      'publica.actualizacion_max_min': [5, 1, 15, 'instalacion'],
      'publica.racha_min_semanas': [2, 2, 12, 'municipalidad'],
      'publica.reducida_ancho_px': [480, 480, 480, 'solo_codigo'],
      'publica.ampliada_ancho_px': [1280, 1280, 1280, 'solo_codigo'],
      'publica.webp_calidad': [70, 70, 70, 'solo_codigo'],
      'publica.reducidas_por_corrida': [200, 50, 500, 'instalacion'],
    };
    for (const [clave, [defecto, min, max, nivel, privacidad]] of Object.entries(esperado)) {
      const p = numerico(clave);
      expect([p.defecto, p.min, p.max, p.cambiaDesde, p.privacidad]).toEqual([
        defecto,
        min,
        max,
        nivel,
        privacidad,
      ]);
    }
    expect(numerico('publica.actualizacion_max_min').unidad).toBe('minutos');
    expect(numerico('publica.racha_min_semanas').unidad).toBe('semanas');
    expect(numerico('publica.reducida_ancho_px').unidad).toBe('pixeles');
    expect(numerico('publica.webp_calidad').unidad).toBe('cantidad');
  });

  it('008 D-127: las ocho claves de la API y los webhooks', () => {
    const esperado: Record<string, [number, number, number, string, string | undefined]> = {
      'webhook.timeout_envio_seg': [10, 2, 10, 'instalacion', undefined],
      'obra.area_max_vertices': [500, 4, 2000, 'instalacion', undefined],
      'obra.area_max_km2': [25, 0.01, 500, 'instalacion', undefined],
      'webhook.reintentos_max_horas': [24, 1, 72, 'municipalidad', undefined],
      'webhook.rotacion_secreto_horas': [24, 1, 72, 'municipalidad', undefined],
      'webhook.tolerancia_marca_tiempo_min': [5, 1, 10, 'instalacion', 'solo_bajar'],
      'api.limite_sin_clave_por_min': [60, 10, 300, 'instalacion', undefined],
      'api.limite_con_clave_por_min': [600, 60, 3000, 'municipalidad', undefined],
    };
    for (const [clave, [defecto, min, max, nivel, privacidad]] of Object.entries(esperado)) {
      const p = numerico(clave);
      expect([p.defecto, p.min, p.max, p.cambiaDesde, p.privacidad]).toEqual([
        defecto,
        min,
        max,
        nivel,
        privacidad,
      ]);
    }
    expect(numerico('obra.area_max_km2').tipo).toBe('decimal');
    expect(numerico('obra.area_max_km2').unidad).toBe('km2');
    expect(numerico('webhook.timeout_envio_seg').unidad).toBe('segundos');
    expect(validarValor('webhook.timeout_envio_seg', 11, 'instalacion').ok).toBe(false);
    expect(validarValor('webhook.tolerancia_marca_tiempo_min', 6, 'instalacion').ok).toBe(false);
  });

  it('FR-018: las de solo código de la 007 no aceptan otro valor', () => {
    for (const clave of [
      'publica.reducida_ancho_px',
      'publica.ampliada_ancho_px',
      'publica.webp_calidad',
    ]) {
      const p = numerico(clave);
      expect(validarValor(clave, p.defecto, 'obra')).toEqual({ ok: false, motivo: 'solo_codigo' });
      expect(validarValor(clave, p.defecto + 1, 'instalacion').ok).toBe(false);
      expect(valorVigente(clave, { instalacion: p.defecto + 1 })).toBe(p.defecto);
    }
  });

  it('rechaza un valor fuera de rango', () => {
    const p = numerico('captura.radio_validacion_m');
    expect(validarValor(p.clave, p.max + 1, 'obra').ok).toBe(false);
    expect(validarValor(p.clave, p.min - 1, 'obra').ok).toBe(false);
    expect(validarValor(p.clave, p.min, 'obra').ok).toBe(true);
  });

  it('rechaza un valor en contra del sentido de privacidad', () => {
    const bajar = numerico('captura.envio_pendiente_max_horas');
    expect(bajar.privacidad).toBe('solo_bajar');
    // Un plazo más largo que el de arriba nunca se acepta.
    expect(validarValor(bajar.clave, bajar.min + 1, nivelDe(bajar), bajar.min).ok).toBe(false);
    expect(validarValor(bajar.clave, bajar.min, nivelDe(bajar), bajar.min).ok).toBe(true);

    const subir = numerico('opinion.minimo_publicar');
    expect(subir.privacidad).toBe('solo_subir');
    // Un mínimo de opiniones más bajo que el de arriba nunca se acepta (principio V).
    expect(validarValor(subir.clave, subir.max - 1, nivelDe(subir), subir.max).ok).toBe(false);
    expect(validarValor(subir.clave, subir.max, nivelDe(subir), subir.max).ok).toBe(true);
  });

  it('rechaza cambiar un parámetro "solo código" desde cualquier nivel', () => {
    const p = numerico('opinion.por_telefono_punto_semana');
    expect(p.cambiaDesde).toBe('solo_codigo');
    for (const nivel of ['pais', 'instalacion', 'municipalidad', 'obra'] as const) {
      expect(validarValor(p.clave, p.defecto, nivel).ok).toBe(false);
    }
  });

  it('rechaza un valor fijado más abajo del nivel que lo puede cambiar', () => {
    const p = numerico('captura.envio_pendiente_max_horas');
    expect(p.cambiaDesde).toBe('instalacion');
    expect(validarValor(p.clave, p.min, 'municipalidad').ok).toBe(false);
    expect(validarValor(p.clave, p.min, 'instalacion').ok).toBe(true);
  });

  it('rechaza un modelo de IA fuera de la lista permitida, y cualquier perfil global.*', () => {
    expect(
      validarValor('ia.modelo_bedrock', 'global.amazon.nova-2-lite-v1:0', 'instalacion').ok,
    ).toBe(false);
    expect(validarValor('ia.modelo_vertex', 'modelo-inventado', 'instalacion').ok).toBe(false);
  });

  it('hereda: rige el valor válido del nivel más bajo que lo fijó', () => {
    const p = numerico('opinion.minimo_publicar');
    const alto = p.defecto + 5;
    const masAlto = p.defecto + 10;
    expect(numeroVigente(p.clave, { instalacion: alto })).toBe(alto);
    expect(numeroVigente(p.clave, { instalacion: alto, municipalidad: masAlto })).toBe(masAlto);
    // Más abajo no puede bajar el mínimo de opiniones (principio V): se ignora.
    expect(numeroVigente(p.clave, { instalacion: alto, municipalidad: p.defecto })).toBe(alto);
  });

  it('numeroVigente falla con un parámetro de texto', () => {
    expect(() => numeroVigente('ia.modelo_bedrock')).toThrow();
  });

  it('FR-019 y D-142: las claves de conservación y de nombre de punto de la 009 tienen los rangos esperados', () => {
    const cierre = numerico('fotos.aprobadas_tras_cierre_dias');
    expect([cierre.defecto, cierre.min, cierre.max, cierre.cambiaDesde, cierre.privacidad]).toEqual(
      [1825, 365, 1825, 'municipalidad', 'solo_bajar'],
    );
    expect(cierre.tipo).toBe('entero');
    expect(cierre.unidad).toBe('dias');
    expect(validarValor(cierre.clave, 1826, 'municipalidad').ok).toBe(false);
    expect(validarValor(cierre.clave, 364, 'municipalidad').ok).toBe(false);
    expect(validarValor(cierre.clave, 730, 'municipalidad').ok).toBe(true);

    const nombre = numerico('punto.nombre_max_caracteres');
    expect([nombre.defecto, nombre.min, nombre.max, nombre.cambiaDesde, nombre.privacidad]).toEqual(
      [60, 30, 80, 'solo_codigo', undefined],
    );
    expect(nombre.tipo).toBe('entero');
    expect(nombre.unidad).toBe('caracteres');
    expect(validarValor(nombre.clave, 50, 'municipalidad')).toEqual({
      ok: false,
      motivo: 'solo_codigo',
    });
  });

  it('parametro() falla con una clave que no existe', () => {
    expect(() => parametro('no.existe')).toThrow();
  });

  it('T001 D-58: panel.nota_rechazo_max_caracteres está en el catálogo', () => {
    const p = numerico('panel.nota_rechazo_max_caracteres');
    expect(p.defecto).toBe(280);
    expect(p.min).toBe(0);
    expect(p.max).toBe(500);
    expect(p.unidad).toBe('caracteres');
    expect(p.cambiaDesde).toBe('municipalidad');
    expect(p.privacidad).toBe('solo_bajar');
    expect(validarValor(p.clave, p.defecto + 1, 'municipalidad', p.defecto).ok).toBe(false);
    expect(validarValor(p.clave, p.min, 'municipalidad', p.defecto).ok).toBe(true);
  });

  it('T001 D-58: panel.respuesta_max_caracteres está en el catálogo', () => {
    const p = numerico('panel.respuesta_max_caracteres');
    expect(p.defecto).toBe(1000);
    expect(p.min).toBe(280);
    expect(p.max).toBe(2000);
    expect(p.unidad).toBe('caracteres');
    expect(p.cambiaDesde).toBe('municipalidad');
    expect(p.privacidad).toBe('solo_bajar');
    expect(validarValor(p.clave, p.defecto + 1, 'municipalidad', p.defecto).ok).toBe(false);
    expect(validarValor(p.clave, p.min, 'municipalidad', p.defecto).ok).toBe(true);
  });
});
