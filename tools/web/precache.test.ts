/** 011: el precaché no arrastra el mapa real; `uqr` entra y `.vite/manifest.json` no. */
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MANIFIESTO, verificar, type Manifiesto } from './fragmentos.js';
import { urlsDePrecache, verificarPrecache } from './precache.js';

const SW_DIST = 'apps/web/dist/sw.js';
const sw = (...urls: string[]) =>
  `Ue([${urls.map((u, i) => `{"revision":"r${i}","url":"${u}"}`).join(',')}])`;

describe('precaché del service worker', () => {
  it('lee las URLs del manifiesto inyectado', () => {
    expect(urlsDePrecache(sw('index.html', 'assets/a.js'))).toEqual(['index.html', 'assets/a.js']);
  });

  it('un precaché sano pasa y exige uqr cuando se pide', () => {
    const bueno = sw('index.html', 'assets/dist-uqr.js');
    expect(verificarPrecache(bueno, 'assets/dist-uqr.js')).toEqual([]);
    expect(verificarPrecache(sw('index.html'), 'assets/dist-uqr.js')[0]).toContain('uqr');
  });

  it('rechaza .pmtiles, .pbf y cualquier cosa bajo mapas/', () => {
    for (const url of [
      'mapas/zona.pmtiles',
      'x/y.pbf',
      'mapas/fuentes/Noto Sans Regular/0-255.pbf',
    ])
      expect(verificarPrecache(sw('index.html', url)).join(), url).toContain('archivo del mapa');
  });

  it('rechaza el manifiesto de Vite', () => {
    expect(verificarPrecache(sw('index.html', '.vite/manifest.json')).join()).toContain('Vite');
  });

  it.skipIf(!existsSync(SW_DIST) || !existsSync(MANIFIESTO))(
    'el build real cumple: sin mapa, con uqr y sin .vite/manifest.json',
    () => {
      const manifiesto = JSON.parse(readFileSync(MANIFIESTO, 'utf8')) as Manifiesto;
      const { archivoUqr } = verificar(manifiesto);
      expect(verificarPrecache(readFileSync(SW_DIST, 'utf8'), archivoUqr)).toEqual([]);
    },
  );
});
