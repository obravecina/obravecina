// 015 SC-003. La misma tabla de entradas hostiles en dominio, API y operación.
export const rutasInvalidas = [
  'https://h/x.pmtiles',
  '//h/x.pmtiles',
  '/mapas/../x.pmtiles',
  '/mapas/A.pmtiles',
  '/otra/x.pmtiles',
  '/mapas/x.pmtiles?v=1',
  '/mapas/x.pmtiles#x',
  '/mapas/x/y.pmtiles',
  '/mapas/-x.pmtiles',
  '/mapas/' + 'a'.repeat(64) + '.pmtiles',
] as const;
