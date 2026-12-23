import { readFileSync } from 'node:fs';
import { CODIGO, PUNTO } from './apoyo.js';
export const origen = process.env.OBRAVECINA_E2E_URL ?? 'http://localhost:4174';
export const archivo = readFileSync('apps/web/public/mapas/demostracion.pmtiles');
export const zona = {
  municipalidadId: 'a',
  nombre: 'Zona A',
  bbox: [-78, -13, -76, -11],
  version: 1,
  bytes: archivo.length,
  pmtilesUrl: '/mapas/a.pmtiles',
};
export const fichaMapa = {
  codigo: CODIGO,
  nombrePublico: 'Esquina del parque',
  ...PUNTO,
  radioM: 25,
  rumboRef: 90,
  inclinacionRef: 0,
  estado: 'activo',
  siluetaUrl: null,
  obra: { nombre: 'Obra de demostración', estado: 'activa', cui: '1234567' },
  parametros: {
    esperaGpsS: 30,
    disparoManualTrasS: 20,
    toleranciaRumboGrados: 15,
    toleranciaInclinacionGrados: 10,
    envioPendienteMaxHoras: 24,
  },
};
