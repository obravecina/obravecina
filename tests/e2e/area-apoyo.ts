import { CODIGO, PUNTO } from './apoyo.js';
export const cui = '1234567';
const { lng: x, lat: y } = PUNTO;
export const area = {
  type: 'Polygon',
  coordinates: [
    [
      [x - 0.001, y - 0.001],
      [x + 0.001, y - 0.001],
      [x, y + 0.001],
      [x - 0.001, y - 0.001],
    ],
  ],
};
export const ficha = {
  codigo: CODIGO,
  nombrePublico: 'Esquina del parque',
  ...PUNTO,
  radioM: 25,
  rumboRef: 90,
  inclinacionRef: 0,
  estado: 'activo',
  siluetaUrl: null,
  obra: { cui, nombre: 'Obra de demostración', estado: 'activa' },
  parametros: {
    esperaGpsS: 30,
    disparoManualTrasS: 20,
    toleranciaRumboGrados: 15,
    toleranciaInclinacionGrados: 10,
    envioPendienteMaxHoras: 24,
  },
};
