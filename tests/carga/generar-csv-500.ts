/**
 * Genera `csv-500.csv`: 500 obras de demostración `DEMO-1000` a `DEMO-1499` (008 T092, SC-006).
 * Cada obra es un cuadrado de unos 50 m en una cuadrícula de Lima, con datos inventados.
 * Uso: `pnpm exec tsx tests/carga/generar-csv-500.ts` (reescribe `tests/carga/csv-500.csv`).
 */
import { writeFileSync } from 'node:fs';
import { COLUMNAS_CSV } from '../../packages/domain/src/csv-obras.js';

export const TOTAL_OBRAS_CSV_500 = 500;
export const PRIMER_CUI_CSV_500 = 1000;

const celda = (v: string) => `"${v.replaceAll('"', '""')}"`;

export function generarCsv500(): string {
  const filas = [COLUMNAS_CSV.join(',')];
  for (let i = 0; i < TOTAL_OBRAS_CSV_500; i++) {
    const cui = `DEMO-${PRIMER_CUI_CSV_500 + i}`;
    const lon = -77.05 + (i % 25) * 0.001;
    const lat = -12.05 - Math.floor(i / 25) * 0.001;
    const d = 0.0005;
    const anillo = [
      [lon, lat],
      [lon + d, lat],
      [lon + d, lat - d],
      [lon, lat - d],
      [lon, lat],
    ].map(([x, y]) => `[${(x as number).toFixed(4)},${(y as number).toFixed(4)}]`);
    const area = `{"type":"Polygon","coordinates":[[${anillo.join(',')}]]}`;
    const v: Record<(typeof COLUMNAS_CSV)[number], string> = {
      cui,
      nombre: `Obra de demostración ${cui}`,
      descripcion: `Obra de ejemplo número ${i + 1}, con veredas y luminarias`,
      ejecutor: 'Constructora Ejemplo S. A. C. (demostración)',
      monto: (100000 + i * 1000).toFixed(2),
      moneda: 'PEN',
      plazo_inicio: '2026-06-01',
      plazo_fin: '2027-06-30',
      avance_pct: String(i % 101),
      estado: 'activa',
      area_geojson: area,
    };
    filas.push(COLUMNAS_CSV.map((c) => celda(v[c])).join(','));
  }
  return filas.join('\n') + '\n';
}

if (process.argv[1]?.endsWith('generar-csv-500.ts')) {
  writeFileSync(new URL('./csv-500.csv', import.meta.url), generarCsv500());
}
