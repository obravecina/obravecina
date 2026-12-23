import { expect, it, vi } from 'vitest';
import { montar } from './prueba-apoyo.js';

it('FR-004 FR-005 FR-019 SC-002 lista solo los seis campos públicos sin sesión ni ubicación', async () => {
  const { app, puntos } = montar();
  const ruta = '/api/v1/mapa/zonas';
  const vacia = await app.request(ruta);
  expect(vacia.status).toBe(200);
  expect(await vacia.json()).toEqual([]);
  const zona = {
    municipalidadId: crypto.randomUUID(),
    nombre: 'Prueba',
    pmtilesUrl: '/mapas/demo-1.pmtiles',
    bbox: [0, 0, 2, 2],
    bytes: 20,
    version: 1,
  } as const;
  const interna = { ...zona, correo: 'privado@demo.example', operadorId: 'op' };
  const leer = vi.spyOn(puntos, 'zonasMapa').mockResolvedValue([interna]);
  const r = await app.request(ruta);
  expect(r.status).toBe(200);
  expect(r.headers.get('Cache-Control')).toBe('public, max-age=300');
  expect(await r.json()).toEqual([zona]);
  expect(leer).toHaveBeenCalledWith();
});
