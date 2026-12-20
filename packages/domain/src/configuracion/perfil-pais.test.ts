import { describe, expect, it } from 'vitest';
import peJson from '../../../../config/paises/pe.json' with { type: 'json' };
import { modelosVigentes } from '../../../edge-blur/src/manifiesto.js';
import { catalogo, type CambiaDesde, type Parametro } from './catalogo.js';
import {
  validarPerfilPais,
  type DetectorManifiesto,
  type MotivoPerfil,
  type PerfilPais,
} from './perfil-pais.js';

/**
 * 009 T013 (research.md D-141; FR-015, FR-016, FR-017): `validarPerfilPais` acepta el perfil de
 * Perú y rechaza cada perfil roto con su motivo.
 */
const detectores: readonly DetectorManifiesto[] = modelosVigentes.map((m) => ({
  nombre: m.nombre,
  version: m.version,
  sha256: m.sha256,
}));

function leerPe(): PerfilPais {
  return JSON.parse(JSON.stringify(peJson)) as PerfilPais;
}

/** Perfil de Perú con `parametros` cambiados para la prueba. */
function conParametros(parametros: PerfilPais['parametros']): PerfilPais {
  return { ...leerPe(), parametros };
}

function motivos(perfil: PerfilPais, cat: readonly Parametro[] = catalogo, archivo = 'pe') {
  const r = validarPerfilPais(perfil, cat, detectores, archivo);
  return r.ok ? [] : r.problemas.map((p) => p.motivo);
}

describe('validarPerfilPais (D-141)', () => {
  it('FR-017: acepta el perfil de Perú', () => {
    expect(validarPerfilPais(leerPe(), catalogo, detectores, 'pe')).toEqual({ ok: true });
  });

  it('FR-017: el perfil de Perú trae los datos de Perú', () => {
    const pe = leerPe();
    expect(pe.codigo).toBe('pe');
    expect(pe.leyDatos).toBe('Ley 29733');
    expect(pe.emergencias.map((e) => e.numero)).toEqual(['105', '116', '106']);
    expect(pe.identificadorObra).toEqual({ nombre: 'CUI', patron: '^[0-9]{7}$' });
    expect(pe.zonaHoraria).toBe('America/Lima');
    expect(pe.idioma).toBe('es');
    const placas = modelosVigentes.find((m) => m.nombre === 'placas');
    expect(pe.detectorPlacas.sha256).toBe(placas?.sha256);
  });

  it('FR-016: acepta un valor del país dentro del rango y hacia más privacidad', () => {
    // umbral_caras: país, solo bajar, defecto 0,35 (rango 0,20–0,50).
    const perfil = conParametros({ 'difuminado.umbral_caras': { valor: 0.3 } });
    expect(validarPerfilPais(perfil, catalogo, detectores, 'pe')).toEqual({ ok: true });
  });

  it('FR-016: acepta un rangoAbajo dentro del rango del código que contiene el valor', () => {
    const perfil = conParametros({
      'opinion.huella_red_horas': { valor: 36, rangoAbajo: { min: 30, max: 48 } },
    });
    expect(validarPerfilPais(perfil, catalogo, detectores, 'pe')).toEqual({ ok: true });
  });

  it('rechaza una clave que no existe (clave_desconocida)', () => {
    const perfil = conParametros({ 'no.existe': { valor: 1 } });
    expect(motivos(perfil)).toEqual(['clave_desconocida' satisfies MotivoPerfil]);
  });

  it('rechaza una clave solo_codigo (solo_codigo)', () => {
    const perfil = conParametros({ 'opinion.por_telefono_punto_semana': { valor: 1 } });
    expect(motivos(perfil)).toEqual(['solo_codigo']);
  });

  it('rechaza un nivel país no permitido: clave cuyo nivel más bajo queda sobre el país (nivel_no_permitido)', () => {
    const sintetico: Parametro = {
      clave: 'sintetico.solo_arriba',
      tipo: 'entero',
      unidad: 'cantidad',
      defecto: 5,
      min: 1,
      max: 10,
      // El tipo no tiene un nivel sobre el país distinto de solo_codigo; el validador igual lo
      // defiende con el orden de NIVELES (código antes que país).
      cambiaDesde: 'codigo' as unknown as CambiaDesde,
    };
    const perfil = conParametros({ 'sintetico.solo_arriba': { valor: 6 } });
    expect(motivos(perfil, [...catalogo, sintetico])).toEqual(['nivel_no_permitido']);
  });

  it('rechaza un valor fuera del rango del código (fuera_de_rango)', () => {
    expect(motivos(conParametros({ 'difuminado.umbral_caras': { valor: 0.1 } }))).toEqual([
      'fuera_de_rango',
    ]);
    expect(motivos(conParametros({ 'opinion.huella_red_horas': { valor: 100 } }))).toEqual([
      'fuera_de_rango',
    ]);
  });

  it('rechaza un valor de otro tipo o no entero (tipo) y un texto no permitido (valor_no_permitido)', () => {
    expect(motivos(conParametros({ 'opinion.huella_red_horas': { valor: 36.5 } }))).toEqual([
      'tipo',
    ]);
    expect(motivos(conParametros({ 'opinion.huella_red_horas': { valor: 'x' } }))).toEqual([
      'tipo',
    ]);
    expect(
      motivos(conParametros({ 'ia.modelo_bedrock': { valor: 'global.otro-modelo' } })),
    ).toEqual(['valor_no_permitido']);
  });

  it('rechaza un valor hacia menos privacidad (menos_privado)', () => {
    // solo_bajar: 0,45 > 0,35.
    expect(motivos(conParametros({ 'difuminado.umbral_caras': { valor: 0.45 } }))).toEqual([
      'menos_privado',
    ]);
    // solo_subir: ninguna clave real deja espacio bajo su defecto, así que se usa una sintética.
    const sube: Parametro = {
      clave: 'sintetico.solo_subir',
      tipo: 'entero',
      unidad: 'cantidad',
      defecto: 10,
      min: 1,
      max: 50,
      cambiaDesde: 'pais',
      privacidad: 'solo_subir',
    };
    const perfil = conParametros({ 'sintetico.solo_subir': { valor: 5 } });
    expect(motivos(perfil, [...catalogo, sube])).toEqual(['menos_privado']);
  });

  it('rechaza un rangoAbajo fuera del rango del código o que no contiene el valor (rango_abajo_fuera_de_rango)', () => {
    const fuera = conParametros({
      'opinion.huella_red_horas': { valor: 36, rangoAbajo: { min: 10, max: 48 } },
    });
    expect(motivos(fuera)).toEqual(['rango_abajo_fuera_de_rango']);
    const invertido = conParametros({
      'opinion.huella_red_horas': { valor: 36, rangoAbajo: { min: 40, max: 30 } },
    });
    expect(motivos(invertido)).toEqual(['rango_abajo_fuera_de_rango']);
    const sinValor = conParametros({
      'opinion.huella_red_horas': { valor: 26, rangoAbajo: { min: 30, max: 48 } },
    });
    expect(motivos(sinValor)).toEqual(['rango_abajo_fuera_de_rango']);
  });

  it('rechaza un detector inexistente (detector_desconocido)', () => {
    const pe = leerPe();
    const perfil: PerfilPais = { ...pe, detectorPlacas: { ...pe.detectorPlacas, id: 'otro' } };
    expect(motivos(perfil)).toEqual(['detector_desconocido']);
  });

  it('rechaza un detector con sha256 distinto del manifiesto (detector_huella_distinta)', () => {
    const pe = leerPe();
    const perfil: PerfilPais = {
      ...pe,
      detectorPlacas: { ...pe.detectorPlacas, sha256: '0'.repeat(64) },
    };
    expect(motivos(perfil)).toEqual(['detector_huella_distinta']);
  });

  it('rechaza un código que no coincide con el nombre del archivo (codigo_no_coincide)', () => {
    expect(motivos(leerPe(), catalogo, 'co')).toEqual(['codigo_no_coincide']);
  });

  it('cada rechazo trae su motivo, la ruta y un detalle legible', () => {
    const r = validarPerfilPais(
      conParametros({ 'difuminado.umbral_caras': { valor: 0.45 } }),
      catalogo,
      detectores,
      'pe',
    );
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.problemas).toHaveLength(1);
    expect(r.problemas[0]?.ruta).toBe('parametros.difuminado.umbral_caras');
    expect(r.problemas[0]?.detalle.length).toBeGreaterThan(0);
  });

  it('junta varios problemas en una sola respuesta', () => {
    const perfil = conParametros({
      'no.existe': { valor: 1 },
      'difuminado.umbral_caras': { valor: 0.45 },
    });
    expect(motivos(perfil).sort()).toEqual(['clave_desconocida', 'menos_privado']);
  });
});
