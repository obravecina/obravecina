import { describe, expect, it } from 'vitest';
import { AlmacenFotosEnMemoria } from './memoria.js';
import { RepositorioReducidasEnMemoria } from './memoria-publica.js';
import { MemoriaOperacion } from './memoria-operacion.js';
import {
  probarRepositorioConfiguracion,
  probarRepositorioConservacion,
  probarRepositorioOperacion,
} from './operacion.contrato.js';

/**
 * T045: la batería de contrato de 009 sobre los repositorios en memoria. Los mismos casos corren
 * contra PostgREST (`docker.test.ts`) y contra la Data API del stack local de Amplify.
 */
function nueva() {
  const almacen = new AlmacenFotosEnMemoria();
  const reducidas = new RepositorioReducidasEnMemoria();
  const memoria = new MemoriaOperacion({ almacen, reducidas });
  return { almacen, reducidas, memoria };
}

probarRepositorioOperacion('memoria', async () => {
  const { memoria } = nueva();
  return { operacion: memoria, puntos: memoria, siembra: memoria.siembra };
});

probarRepositorioConfiguracion('memoria', async () => {
  const { memoria } = nueva();
  return { operacion: memoria, configuracion: memoria, siembra: memoria.siembra };
});

probarRepositorioConservacion('memoria', async () => {
  const { memoria, almacen, reducidas } = nueva();
  return {
    operacion: memoria,
    siembra: memoria.siembra,
    conservacion: memoria,
    almacen,
    reducidas,
    siembraConservacion: memoria.siembraConservacion,
  };
});

describe('MemoriaOperacion', () => {
  it('registrarBorrado exige una cantidad mayor que cero', async () => {
    const { memoria } = nueva();
    await expect(
      memoria.registrarBorrado(crypto.randomUUID(), 'cuarentena', 0, new Date()),
    ).rejects.toThrow();
    await memoria.registrarBorrado(crypto.randomUUID(), 'cuarentena', 2, new Date());
    expect(memoria.borrados).toHaveLength(1);
  });
});
