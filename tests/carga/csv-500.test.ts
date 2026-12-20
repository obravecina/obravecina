import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  RepositorioCargasCsvPostgrest,
  jwtServicio,
  opcionesPostgrestDesdeEntorno,
} from '../../packages/adapters-local/src/index.js';
import type { PerfilPanel } from '../../packages/ports/src/index.js';
import { perfil } from '../../server/src/rutas/v1/prueba-panel-casos.js';
import { montarPanelIntegracion } from '../../server/src/rutas/v1/prueba-panel-integracion.js';
import { generarCsv500, TOTAL_OBRAS_CSV_500 } from './generar-csv-500.js';

/**
 * 008 T092 (SC-006): 500 obras `DEMO-1000` a `DEMO-1499` por CSV, todos los tramos, en menos de
 * 2 minutos. Con PostgREST (`pnpm test:docker`) la carga pasa por `guardar_obras_lote` como la
 * funcionaria; sin él, la misma ruta corre sobre memoria y solo comprueba que el archivo y el
 * recorrido por tramos están bien.
 */

const LIMITE_MS = 2 * 60 * 1000;
const RUTA = '/api/v1/panel/integracion/cargas-csv';
const MUNI_DEMO = 'd0000000-0000-4000-8000-000000000001';

const entorno = process.env;
const conPostgrest = Boolean(entorno['OBRAVECINA_POSTGREST_URL'] && entorno['PGRST_JWT_SECRET']);

interface Informe {
  id: string;
  estado: string;
  filas_total: number;
  aceptadas: number;
  sin_cambios: number;
  rechazos: unknown[];
}

async function cargarTodo(m: ReturnType<typeof montarPanelIntegracion>, id: string, csv: string) {
  const cookie = await m.cookieDe(id);
  const pedir = (ruta: string, init: RequestInit) =>
    m.app.request(`${RUTA}${ruta}`, { ...init, headers: { cookie, ...init.headers } });
  const primera = await pedir('?nombre=csv-500.csv', {
    method: 'POST',
    headers: { 'content-type': 'text/csv' },
    body: csv,
  });
  expect(primera.status).toBe(201);
  let informe = (await primera.json()) as Informe;
  let tramos = 1;
  while (informe.estado === 'procesando') {
    const r = await pedir(`/${informe.id}/continuar`, { method: 'POST' });
    expect(r.status).toBe(200);
    informe = (await r.json()) as Informe;
    tramos += 1;
  }
  return { informe, tramos };
}

describe('tests/carga/csv-500.csv', () => {
  it('el archivo de la carga es el que genera generar-csv-500.ts', () => {
    const guardado = readFileSync(new URL('./csv-500.csv', import.meta.url), 'utf8');
    expect(guardado).toBe(generarCsv500());
    expect(guardado.trim().split('\n')).toHaveLength(TOTAL_OBRAS_CSV_500 + 1);
  });
});

describe('SC-006: carga de 500 obras por CSV', () => {
  const csv = readFileSync(new URL('./csv-500.csv', import.meta.url), 'utf8');

  it('en memoria: cinco tramos, 500 aceptadas y ninguna rechazada', async () => {
    const m = montarPanelIntegracion();
    const { informe, tramos } = await cargarTodo(m, 'demo', csv);
    expect(tramos).toBe(5);
    expect(informe).toMatchObject({ estado: 'terminada', aceptadas: 500, sin_cambios: 0 });
    expect(informe.rechazos).toEqual([]);
    expect(m.memoria.almacen.obras.size).toBe(500);
  });

  it.skipIf(!conPostgrest)(
    'con PostgREST: la carga completa termina en menos de 2 minutos',
    async () => {
      const opciones = opcionesPostgrestDesdeEntorno();
      const funcionario = `csv500-${randomBytes(6).toString('hex')}`;
      // La funcionaria de la prueba es administradora de la municipalidad de demostración.
      const rol = await fetch(`${opciones.url}/roles_funcionario`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${jwtServicio(opciones.secretoJwt)}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          funcionario_id: funcionario,
          municipalidad_id: MUNI_DEMO,
          rol: 'administracion',
        }),
      });
      expect(rol.status).toBe(201);

      const perfilCsv: PerfilPanel = {
        ...perfil(funcionario, 'administracion'),
        municipalidadId: MUNI_DEMO,
        municipioDemo: true,
      };
      const m = montarPanelIntegracion({
        perfiles: { [funcionario]: perfilCsv },
        cargasCsv: () => new RepositorioCargasCsvPostgrest(opciones),
      });

      const inicio = performance.now();
      const { informe } = await cargarTodo(m, funcionario, csv);
      const ms = performance.now() - inicio;

      expect(informe).toMatchObject({ estado: 'terminada', filas_total: 500 });
      expect(informe.aceptadas + informe.sin_cambios).toBe(500);
      expect(informe.rechazos).toEqual([]);
      expect(ms).toBeLessThan(LIMITE_MS);
    },
    LIMITE_MS + 30_000,
  );
});
