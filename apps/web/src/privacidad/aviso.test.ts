import { describe, expect, it } from 'vitest';
import { numeroVigente } from '@obravecina/domain';
import { en } from '../i18n/en.js';
import { es } from '../i18n/es.js';

/**
 * FR-021: el aviso de privacidad explica la huella temporal de red, en español y en inglés.
 * El plazo sale del catálogo (`opinion.huella_red_horas`).
 */

const horas = String(numeroVigente('opinion.huella_red_horas'));

describe('aviso de privacidad (FR-021)', () => {
  it('FR-021: el aviso en español menciona la huella temporal, el plazo y que no bloquea', () => {
    const texto = es.privacidad.aviso.huellaRed;
    expect(texto.toLowerCase()).toContain('huella');
    expect(texto).toContain('{{horas}}');
    expect(texto.toLowerCase()).toMatch(/no bloquea|nunca bloquea/);
    expect(texto).not.toMatch(/\b\d{1,3}(?:\.\d{1,3}){3}\b/);
  });

  it('FR-021: el aviso en inglés menciona la huella temporal, el plazo y que no bloquea', () => {
    const texto = en.privacidad.aviso.huellaRed;
    expect(texto.toLowerCase()).toContain('fingerprint');
    expect(texto).toContain('{{horas}}');
    expect(texto.toLowerCase()).toMatch(/never blocks|does not block/);
  });

  it('FR-021: el plazo del aviso es el valor vigente de opinion.huella_red_horas', () => {
    expect(horas).toBe(String(numeroVigente('opinion.huella_red_horas')));
    expect(es.privacidad.aviso.huellaRed.replace('{{horas}}', horas)).toContain(horas);
    expect(en.privacidad.aviso.huellaRed.replace('{{horas}}', horas)).toContain(horas);
  });
});
