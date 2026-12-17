import { describe, expect, it } from 'vitest';
import { en } from '../i18n/en.js';
import { es } from '../i18n/es.js';

const AVISO = 'Esta versión puede no detectar todas las placas. Toca las que veas para cubrirlas.';

describe('FR-013 y FR-018: textos de difuminado en el catálogo', () => {
  it('FR-013: progreso, revisión y errores existen en español e inglés', () => {
    for (const catalogo of [es, en]) {
      expect(catalogo.difuminado.progreso.length).toBeGreaterThan(0);
      expect(catalogo.difuminado.revision.length).toBeGreaterThan(0);
      expect(catalogo.difuminado.enviar.length).toBeGreaterThan(0);
      expect(catalogo.difuminado.fotoProtegida.length).toBeGreaterThan(0);
      expect(catalogo.difuminado.lienzo.length).toBeGreaterThan(0);
      expect(catalogo.difuminado.zonasAyuda.length).toBeGreaterThan(0);
      expect(catalogo.difuminado.deshacer.length).toBeGreaterThan(0);
      expect(catalogo.difuminado.pendiente.length).toBeGreaterThan(0);
      expect(catalogo.difuminado.pendientesVencidas).toContain('{{n}}');
      expect(catalogo.errores.difuminado.modelo_no_carga.length).toBeGreaterThan(0);
      expect(catalogo.errores.difuminado.huella_invalida.length).toBeGreaterThan(0);
      expect(catalogo.errores.difuminado.fallo_deteccion.length).toBeGreaterThan(0);
      expect(catalogo.errores.difuminado.fallo_codificacion.length).toBeGreaterThan(0);
    }
  });

  it('FR-018: el aviso de placas bajo la meta está en es y en', () => {
    expect(es.difuminado.placasBajoMeta.aviso).toBe(AVISO);
    expect(en.difuminado.placasBajoMeta.aviso.length).toBeGreaterThan(0);
    expect(en.difuminado.placasBajoMeta.aviso).not.toBe(AVISO);
  });
});
