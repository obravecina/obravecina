import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { setTimeout as esperar } from 'node:timers/promises';
import { expect, test } from '@playwright/test';
import { CODIGO, SILUETA_URL, prepararApi } from './apoyo.js';

/**
 * T064 / SC-005: con red 4G simulada y CPU limitada, `/p/:codigo` con su silueta queda lista
 * en menos de 5 s. La medición usa la vista previa de la web construida: el grafo de módulos
 * de Vite en desarrollo no llega a `domcontentloaded` bajo 1,6 Mbps. El retraso de 150 ms
 * imita el RTT de 4G, porque las rutas de la API falsa no pasan por la emulación de Chromium.
 */

const LIMITE_MS = 5_000;
const RTT_4G_MS = 150;
const ORIGEN = 'http://127.0.0.1:4173';
async function construirSiFalta(): Promise<void> {
  if (existsSync('apps/web/dist/index.html')) return;
  const build = spawn('pnpm', ['--filter', '@obravecina/web', 'build'], { stdio: 'inherit' });
  const codigo = await new Promise<number>((listo) => build.on('exit', (c) => listo(c ?? 1)));
  if (codigo !== 0) throw new Error('no se pudo construir la web para SC-005');
}

async function esperarVista(vista: ChildProcess): Promise<void> {
  for (let i = 0; i < 80; i++) {
    if (vista.exitCode !== null) throw new Error('vite preview terminó antes de responder');
    try {
      const respuesta = await fetch(ORIGEN);
      if (respuesta.ok) return;
    } catch {
      // La vista previa todavía no escucha.
    }
    await esperar(100);
  }
  throw new Error('la vista previa no respondió en el puerto 4173');
}

test('SC-005: /p/:codigo con su silueta queda lista en menos de 5 s con 4G y CPU limitada', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await construirSiFalta();
  const vista = spawn(
    process.execPath,
    [
      'node_modules/vite/bin/vite.js',
      'preview',
      '--host',
      '127.0.0.1',
      '--port',
      '4173',
      '--strictPort',
    ],
    {
      cwd: 'apps/web',
      stdio: 'ignore',
    },
  );
  try {
    await esperarVista(vista);
    await prepararApi(page, { siluetaUrl: SILUETA_URL });
    await page.route('**/api/v1/puntos/*', async (r) => {
      await esperar(RTT_4G_MS);
      await r.fallback();
    });
    await page.route(`**${SILUETA_URL}`, async (r) => {
      await esperar(RTT_4G_MS);
      await r.fallback();
    });

    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: RTT_4G_MS,
      downloadThroughput: (1.6 * 1024 * 1024) / 8,
      uploadThroughput: (750 * 1024) / 8,
    });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });

    const inicio = Date.now();
    await page.goto(`${ORIGEN}/p/${CODIGO}?lang=es`, {
      waitUntil: 'domcontentloaded',
      timeout: 15_000,
    });
    await expect(page.getByRole('heading', { name: 'Esquina del parque' })).toBeVisible({
      timeout: LIMITE_MS,
    });
    const silueta = page.getByRole('img', { name: 'Silueta de la foto anterior' });
    await expect(silueta).toBeVisible({ timeout: LIMITE_MS });
    await expect
      .poll(
        async () =>
          silueta.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0),
        { timeout: LIMITE_MS },
      )
      .toBe(true);
    expect(Date.now() - inicio).toBeLessThan(LIMITE_MS);
  } finally {
    vista.kill('SIGTERM');
  }
});
