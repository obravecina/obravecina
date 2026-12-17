import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

const escena = readFileSync(
  join(
    dirname(fileURLToPath(import.meta.url)),
    '../../packages/edge-blur/src/__fixtures__/escena-caras-y-placa.png',
  ),
);

test('SC-003: con la CPU limitada 4x, el 90% de 20 fotos sintéticas termina en menos de 4 s', async ({
  page,
}) => {
  test.setTimeout(180_000);
  await page.goto('/?lang=es');
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });

  const tiempos = await page.evaluate(async (pngBase64) => {
    const modulo = (await import('/src/difuminado/cliente.ts')) as {
      procesarFotoTelefono: (foto: Blob) => Promise<{ estado: string }>;
    };
    const binario = Uint8Array.from(atob(pngBase64), (c) => c.charCodeAt(0));
    const foto = new Blob([binario], { type: 'image/png' });
    await modulo.procesarFotoTelefono(foto);
    const medidos: number[] = [];
    for (let i = 0; i < 20; i++) {
      const inicio = performance.now();
      const resultado = await modulo.procesarFotoTelefono(foto);
      if (resultado.estado !== 'ok') throw new Error('el difuminado no terminó bien');
      medidos.push(performance.now() - inicio);
    }
    return medidos;
  }, escena.toString('base64'));

  const bajoMeta = tiempos.filter((ms) => ms < 4000).length;
  expect(bajoMeta / tiempos.length).toBeGreaterThanOrEqual(0.9);
});
