import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { filtrarDatosPersonales } from './filtro-datos-personales.js';

/**
 * T019: filtro de datos personales (FR-008; research.md D-42).
 * Nombres, DNI y teléfonos se reemplazan por "[dato oculto]". El texto original no se guarda:
 * la función solo devuelve el texto ya filtrado.
 */

const OCULTO = '[dato oculto]';

function oculto(texto: string, idioma: 'es' | 'en' = 'es'): string {
  return filtrarDatosPersonales(texto, idioma);
}

describe('filtro de datos personales (FR-008)', () => {
  it('FR-008: el ejemplo de la especificación oculta el celular y el nombre', () => {
    expect(oculto('Llamen al 987654321, el ingeniero Juan Pérez no responde')).toBe(
      'Llamen al [dato oculto], el ingeniero [dato oculto] no responde',
    );
  });

  it('FR-008: un DNI de 8 dígitos, con o sin separadores, queda oculto', () => {
    expect(oculto('El vecino con 10023757 pide arreglar el polvo')).toBe(
      'El vecino con [dato oculto] pide arreglar el polvo',
    );
    expect(oculto('El vecino con 10.031.676 pide arreglar el polvo')).toBe(
      'El vecino con [dato oculto] pide arreglar el polvo',
    );
    expect(oculto('El vecino con 1003-9595 pide arreglar el polvo')).toBe(
      'El vecino con [dato oculto] pide arreglar el polvo',
    );
    expect(oculto('El vecino con DNI 10047514 pide arreglar el polvo')).toBe(
      'El vecino con DNI [dato oculto] pide arreglar el polvo',
    );
    expect(oculto('El vecino con D.N.I. 10 055 433 pide arreglar el polvo')).toBe(
      'El vecino con D.N.I. [dato oculto] pide arreglar el polvo',
    );
  });

  it('FR-008: celulares con +51, separadores y fijos quedan ocultos', () => {
    expect(oculto('Llamen al +51 987654321 por el polvo')).toBe(`Llamen al ${OCULTO} por el polvo`);
    expect(oculto('Llamen al +51987654321 por el polvo')).toBe(`Llamen al ${OCULTO} por el polvo`);
    expect(oculto('Llamen al 987 654 321 por el polvo')).toBe(`Llamen al ${OCULTO} por el polvo`);
    expect(oculto('El fijo 01 2000137 no contesta')).toBe(`El fijo ${OCULTO} no contesta`);
    expect(oculto('El fijo 012000000 no contesta')).toBe(`El fijo ${OCULTO} no contesta`);
    expect(oculto('El fijo de provincia 054200000 no contesta')).toBe(
      `El fijo de provincia ${OCULTO} no contesta`,
    );
  });

  it('FR-008: los tratamientos y los verbos de trato ocultan el nombre que sigue', () => {
    expect(oculto('Pregunten por el ingeniero Ana Quispe')).toBe(
      `Pregunten por el ingeniero ${OCULTO}`,
    );
    expect(oculto('Pregunten por sr. Rosa Huaman')).toBe(`Pregunten por sr. ${OCULTO}`);
    expect(oculto('Pregunten por sra. Pedro Salas')).toBe(`Pregunten por sra. ${OCULTO}`);
    expect(oculto('Pregunten por don Elena Vargas')).toBe(`Pregunten por don ${OCULTO}`);
    expect(oculto('Pregunten por doña Carlos Medina')).toBe(`Pregunten por doña ${OCULTO}`);
    expect(oculto('Llamen a Juan Pérez cuando lleguen')).toBe(`Llamen a ${OCULTO} cuando lleguen`);
  });

  it('FR-008: en inglés el reemplazo es [hidden]', () => {
    expect(filtrarDatosPersonales('Call 987654321 about the dust', 'en')).toBe(
      'Call [hidden] about the dust',
    );
  });

  it('FR-008: un DNI de 8 dígitos insertado en cualquier texto siempre se oculta', () => {
    fc.assert(
      fc.property(
        fc.stringMatching(/^[A-Za-zÁÉÍÓÚáéíóúñÑ ,.]{0,40}$/),
        fc.stringMatching(/^[A-Za-zÁÉÍÓÚáéíóúñÑ ,.]{0,40}$/),
        fc.integer({ min: 10_000_000, max: 99_999_999 }),
        (antes, despues, dni) => {
          const numero = String(dni);
          const texto = `${antes} ${numero} ${despues}`;
          const salida = oculto(texto);
          expect(salida).not.toContain(numero);
          expect(salida).toContain(OCULTO);
        },
      ),
    );
  });

  it('FR-008: un celular peruano insertado en cualquier texto siempre se oculta', () => {
    fc.assert(
      fc.property(
        fc.stringMatching(/^[A-Za-zÁÉÍÓÚáéíóúñÑ ,.]{0,40}$/),
        fc.stringMatching(/^[A-Za-zÁÉÍÓÚáéíóúñÑ ,.]{0,40}$/),
        fc.integer({ min: 900_000_000, max: 999_999_999 }),
        (antes, despues, celular) => {
          const numero = String(celular);
          const texto = `${antes} ${numero} ${despues}`;
          const salida = oculto(texto);
          expect(salida).not.toContain(numero);
          expect(salida).toContain(OCULTO);
        },
      ),
    );
  });

  it('FR-008: el texto sin datos personales no cambia', () => {
    const limpios = [
      'Hay mucho polvo en la entrada del parque de demostración.',
      'El ruido de la obra empieza muy temprano.',
      'La rampa de acceso sigue bloqueada.',
    ];
    for (const texto of limpios) expect(oculto(texto)).toBe(texto);

    fc.assert(
      fc.property(fc.stringMatching(/^[a-záéíóúñ ]{0,60}$/), (texto) => {
        expect(oculto(texto)).toBe(texto);
      }),
    );
  });
});
