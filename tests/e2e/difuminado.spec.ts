import { expect, test } from '@playwright/test';
import { abrirCamara, orientar, prepararApi, RUMBO_REF } from './apoyo.js';

test('FR-004 FR-012: el progreso se anuncia, la interfaz responde y la foto original no sale', async ({
  page,
}) => {
  const api = await prepararApi(page);
  const cuerpos: Buffer[] = [];
  page.on('request', (pedido) => {
    const datos = pedido.postDataBuffer();
    if (datos) cuerpos.push(datos);
  });

  await abrirCamara(page);
  const jpegOriginal = await page.locator('video').evaluate(async (video: HTMLVideoElement) => {
    const lienzo = document.createElement('canvas');
    lienzo.width = video.videoWidth;
    lienzo.height = video.videoHeight;
    lienzo.getContext('2d')?.drawImage(video, 0, 0);
    const blob = await new Promise<Blob | null>((listo) => lienzo.toBlob(listo, 'image/jpeg', 0.9));
    if (!blob) return '';
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let texto = '';
    for (const b of bytes) texto += String.fromCharCode(b);
    return texto;
  });

  await orientar(page, RUMBO_REF);
  const progreso = page.getByRole('progressbar');
  await expect(progreso).toBeVisible();
  await expect(progreso).toHaveAttribute('aria-valuetext', /.+/);

  await page.getByRole('button', { name: 'English' }).click();
  await expect(page.getByRole('button', { name: 'English' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  await expect(page.getByRole('button', { name: /Send|Enviar/ })).toBeVisible({ timeout: 30_000 });
  expect(api.capturas).toHaveLength(0);

  await page.getByRole('button', { name: /Send|Enviar/ }).click();
  await expect(page.getByText(/Photo sent|Foto enviada/)).toBeVisible();
  expect(api.capturas).toHaveLength(1);
  expect(api.capturas[0]).toMatchObject({
    versionDetectoresTel: expect.stringContaining('caras-'),
  });

  const subidas = cuerpos.filter((c) => c.includes(Buffer.from('Content-Type')));
  expect(subidas.length).toBeGreaterThan(0);
  for (const cuerpo of subidas) {
    expect(cuerpo.includes(Buffer.from(jpegOriginal, 'latin1'))).toBe(false);
  }
  expect(jpegOriginal.startsWith('\xff\xd8')).toBe(true);
});
