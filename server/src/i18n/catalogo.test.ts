import { describe, expect, it } from 'vitest';
import { codigosDePaises, perfilDe, problema } from '@obravecina/domain';
import { catalogo, idiomaDeAccept } from './index.js';
import { en } from './en.js';
import { es } from './es.js';
import openapi from '../contrato/openapi.v1.json' with { type: 'json' };

// FR-022: cada código de error tiene su texto en español y en inglés, y los dos catálogos
// tienen las mismas claves.

const schemas = (openapi as { components: { schemas: Record<string, unknown> } }).components
  .schemas as {
  Problema: { properties: { codigo: { examples: string[] } } };
  ErrorCampo: { properties: { codigo: { examples: string[] } } };
};

describe('catálogo de errores de la API (FR-022)', () => {
  it('cada servicio de emergencia de los perfiles de país tiene nombre en es y en (009 FR-015)', () => {
    for (const codigo of codigosDePaises()) {
      for (const e of perfilDe(codigo).emergencias) {
        expect(es.servicios[e.servicio], e.servicio).toBeTruthy();
        expect(en.servicios[e.servicio], e.servicio).toBeTruthy();
      }
    }
  });

  it('es y en tienen las mismas claves, sin textos vacíos', () => {
    expect(Object.keys(en.problemas).sort()).toEqual(Object.keys(es.problemas).sort());
    expect(Object.keys(en.campos).sort()).toEqual(Object.keys(es.campos).sort());
    expect(Object.keys(en.servicios).sort()).toEqual(Object.keys(es.servicios).sort());
    for (const cat of [es, en]) {
      for (const t of Object.values(cat.problemas)) {
        expect(t.title.trim()).not.toBe('');
        expect(t.detalle.trim()).not.toBe('');
      }
      for (const d of Object.values(cat.campos)) expect(d.trim()).not.toBe('');
    }
  });

  it('cubre todos los codigo de Problema y de ErrorCampo del contrato', () => {
    for (const codigo of schemas.Problema.properties.codigo.examples) {
      expect(es.problemas, codigo).toHaveProperty(codigo);
    }
    for (const codigo of schemas.ErrorCampo.properties.codigo.examples) {
      expect(es.campos, codigo).toHaveProperty(codigo);
    }
  });

  it('los title coinciden con los del dominio en los dos idiomas', () => {
    for (const idioma of ['es', 'en'] as const) {
      for (const [codigo, texto] of Object.entries(catalogo(idioma).problemas)) {
        expect(problema(codigo, 400, idioma).title, `${idioma}/${codigo}`).toBe(texto.title);
      }
    }
  });

  it('Accept-Language: español si empieza por es, inglés si no', () => {
    expect(idiomaDeAccept('es-PE,es;q=0.9')).toBe('es');
    expect(idiomaDeAccept('ES')).toBe('es');
    expect(idiomaDeAccept('en-US,en;q=0.9')).toBe('en');
    expect(idiomaDeAccept('fr-FR,es;q=0.8')).toBe('en');
    expect(idiomaDeAccept(undefined)).toBe('es');
    expect(idiomaDeAccept('')).toBe('es');
  });
});
