import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { COLUMNAS_CSV, TAMANO_TRAMO_CSV } from '@obravecina/domain';
import { MUNICIPALIDAD_ID } from './prueba-apoyo.js';
import { montarPanelIntegracion } from './prueba-panel-integracion.js';

/**
 * 008 T091: carga de obras por CSV en el panel, por tramos. FR-016 (cada fila con las reglas de la
 * API), FR-017 (plantilla), FR-021 (solo administración), FR-022 (errores con fila, es/en).
 */

const RUTA = '/api/v1/panel/integracion/cargas-csv';
const OTRA_MUNICIPALIDAD = 'd0000000-0000-4000-8000-0000000000ff';

const AREA_OK =
  '{"type":"Polygon","coordinates":[[[-77.032,-12.102],[-77.031,-12.102],[-77.031,-12.103],[-77.032,-12.103],[-77.032,-12.102]]]}';
const AREA_ABIERTA =
  '{"type":"Polygon","coordinates":[[[-77.032,-12.102],[-77.031,-12.102],[-77.031,-12.103],[-77.032,-12.103]]]}';

const celda = (v: string) => `"${v.replaceAll('"', '""')}"`;
function fila(cui: string, area = AREA_OK): string {
  const v: Record<(typeof COLUMNAS_CSV)[number], string> = {
    cui,
    nombre: `Obra ${cui}`,
    descripcion: 'Obra de demostración, con coma y "comillas"',
    ejecutor: 'Ejecutora de demostración',
    monto: '1000.50',
    moneda: 'PEN',
    plazo_inicio: '2026-06-01',
    plazo_fin: '2027-01-31',
    avance_pct: '15',
    estado: 'activa',
    area_geojson: area,
  };
  return COLUMNAS_CSV.map((c) => celda(v[c])).join(',');
}
const cui = (n: number) => `DEMO-${String(1000 + n)}`;
const archivo = (...filas: string[]) => [COLUMNAS_CSV.join(','), ...filas].join('\n') + '\n';
const demo = (n: number, desde = 0) => Array.from({ length: n }, (_, i) => fila(cui(desde + i)));

interface Informe {
  id: string;
  estado: string;
  filas_total: number;
  filas_procesadas: number;
  aceptadas: number;
  sin_cambios: number;
  rechazos: {
    fila: number;
    codigo: string;
    status: number;
    title: string;
    errors?: { puntero: string; codigo: string; detalle: string }[];
  }[];
}

function montar() {
  const m = montarPanelIntegracion();
  async function pedir(id: string, ruta: string, init: RequestInit = {}) {
    const cookie = await m.cookieDe(id);
    return m.app.request(`${RUTA}${ruta}`, {
      ...init,
      headers: { cookie, ...(init.headers as Record<string, string> | undefined) },
    });
  }
  const subir = (id: string, texto: string, cabeceras: Record<string, string> = {}) =>
    pedir(id, '?nombre=obras.csv', {
      method: 'POST',
      headers: { 'content-type': 'text/csv', ...cabeceras },
      body: texto,
    });
  const continuar = (id: string, carga: string) =>
    pedir(id, `/${carga}/continuar`, { method: 'POST' });
  /** Sube y sigue llamando a `continuar` hasta que la carga termina. */
  async function cargarTodo(id: string, texto: string, cabeceras: Record<string, string> = {}) {
    const primera = await subir(id, texto, cabeceras);
    expect(primera.status).toBe(201);
    let informe = (await primera.json()) as Informe;
    let tramos = 1;
    while (informe.estado === 'procesando') {
      const r = await continuar(id, informe.id);
      expect(r.status).toBe(200);
      informe = (await r.json()) as Informe;
      tramos += 1;
    }
    return { informe, tramos };
  }
  return { ...m, pedir, subir, continuar, cargarTodo };
}

describe('cargas CSV en el panel (T091)', () => {
  it('FR-016: valida la cabecera y rechaza el archivo entero antes de procesar filas', async () => {
    const m = montar();
    const r = await m.subir('demo', `cui,nombre\nDEMO-1000,x\n`);
    expect(r.status).toBe(400);
    expect(((await r.json()) as { codigo: string }).codigo).toBe('cabecera_invalida');
    expect(m.memoria.almacen.cargas.size).toBe(0);
    expect(m.memoria.almacen.obras.size).toBe(0);
  });

  it('FR-016: un archivo sin filas de datos o con otro tipo no se admite', async () => {
    const m = montar();
    expect((await m.subir('demo', archivo())).status).toBe(422);
    const json = await m.pedir('demo', '', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    });
    expect(json.status).toBe(415);
  });

  it('D-125: procesa 100 filas por pedido y termina en `continuar`, borrando el archivo', async () => {
    const m = montar();
    const primera = await m.subir('demo', archivo(...demo(250)));
    expect(primera.status).toBe(201);
    const a = (await primera.json()) as Informe;
    expect(a).toMatchObject({
      estado: 'procesando',
      filas_total: 250,
      filas_procesadas: TAMANO_TRAMO_CSV,
      aceptadas: 100,
    });
    expect(m.memoria.almacen.obras.size).toBe(100);
    expect(m.memoria.almacen.cargas.get(a.id)?.contenido).not.toBeNull();

    const b = (await (await m.continuar('demo', a.id)).json()) as Informe;
    expect(b).toMatchObject({ estado: 'procesando', filas_procesadas: 200, aceptadas: 200 });

    const c = (await (await m.continuar('demo', a.id)).json()) as Informe;
    expect(c).toMatchObject({
      estado: 'terminada',
      filas_procesadas: 250,
      aceptadas: 250,
      sin_cambios: 0,
      rechazos: [],
    });
    expect(m.memoria.almacen.obras.size).toBe(250);
    // FR-017 (datos): el archivo se borra al terminar.
    expect(m.memoria.almacen.cargas.get(a.id)?.contenido).toBeNull();

    // Llamar otra vez no procesa nada: devuelve el informe final.
    const d = (await (await m.continuar('demo', a.id)).json()) as Informe;
    expect(d).toEqual(c);
    expect(m.memoria.almacen.obras.size).toBe(250);
  });

  it('FR-021: la auditoría deja carga_csv.terminada con los totales y nunca el archivo', async () => {
    const m = montar();
    const { informe } = await m.cargarTodo('demo', archivo(...demo(3)));
    const terminadas = m.auditoria.filter((a) => a.accion === 'carga_csv.terminada');
    expect(terminadas).toHaveLength(1);
    expect(terminadas[0]).toMatchObject({
      municipalidad_id: MUNICIPALIDAD_ID,
      elemento_id: informe.id,
      detalle: { filas: 3, aceptadas: 3, sinCambios: 0, rechazadas: 0 },
    });
    expect(JSON.stringify(m.auditoria)).not.toContain('Ejecutora de demostración');
  });

  it('FR-016, FR-022: el informe trae los rechazos con su fila (desde 1) y el motivo por campo', async () => {
    const m = montar();
    const texto = archivo(
      fila(cui(0)),
      fila(cui(1)),
      fila(cui(2), AREA_ABIERTA),
      fila(cui(3)),
      fila(cui(1)), // repetida en el archivo
      fila('no-es-un-cui'),
    );
    const { informe } = await m.cargarTodo('demo', texto);
    expect(informe).toMatchObject({ estado: 'terminada', filas_total: 6, aceptadas: 3 });
    expect(informe.rechazos.map((r) => r.fila)).toEqual([3, 5, 6]);
    expect(informe.rechazos[0]).toMatchObject({ status: 422, codigo: 'datos_invalidos' });
    expect(informe.rechazos[0]?.errors?.[0]).toMatchObject({
      puntero: '/area/coordinates/0',
      codigo: 'poligono_abierto',
    });
    expect(informe.rechazos[1]?.errors?.[0]).toMatchObject({
      puntero: '/cui',
      codigo: 'cui_repetido_en_archivo',
    });
    expect(informe.rechazos[2]?.errors?.[0]).toMatchObject({ codigo: 'cui_invalido' });
    // Las filas válidas no se frenan por las rechazadas.
    expect([...m.memoria.almacen.obras.keys()].sort()).toEqual([cui(0), cui(1), cui(3)]);
  });

  it('FR-022: los motivos salen en el idioma del pedido', async () => {
    const m = montar();
    const en = await m.subir('demo', archivo(fila(cui(0), AREA_ABIERTA)), {
      'accept-language': 'en',
    });
    const informe = (await en.json()) as Informe;
    expect(informe.rechazos[0]?.title).toBe('Invalid data');
    expect(informe.rechazos[0]?.errors?.[0]?.detalle).toMatch(/not closed/i);
  });

  it('FR-016: subir el mismo archivo otra vez no duplica obras: todas salen como sin_cambios', async () => {
    const m = montar();
    const texto = archivo(...demo(120));
    await m.cargarTodo('demo', texto);
    expect(m.memoria.almacen.obras.size).toBe(120);
    const { informe } = await m.cargarTodo('demo', texto);
    expect(informe).toMatchObject({
      estado: 'terminada',
      aceptadas: 0,
      sin_cambios: 120,
      rechazos: [],
    });
    expect(m.memoria.almacen.obras.size).toBe(120);
    // Una fila cambiada sí se actualiza y sube la versión.
    const cambiada = texto.replace('Obra DEMO-1005', 'Obra DEMO-1005 corregida');
    const { informe: tercero } = await m.cargarTodo('demo', cambiada);
    expect(tercero).toMatchObject({ aceptadas: 1, sin_cambios: 119 });
    expect(m.memoria.almacen.obras.get(cui(5))?.version).toBe(2);
  });

  it('D-113.6: un CUI de otra municipalidad sale como no_encontrado, igual que uno inexistente', async () => {
    const m = montar();
    m.memoria.almacen.obras.set(cui(1), {
      municipalidadId: OTRA_MUNICIPALIDAD,
      version: 1,
      hash: 'x',
      datos: {},
    });
    const { informe } = await m.cargarTodo('demo', archivo(fila(cui(0)), fila(cui(1))));
    expect(informe).toMatchObject({ aceptadas: 1 });
    expect(informe.rechazos).toEqual([
      expect.objectContaining({ fila: 2, status: 404, codigo: 'no_encontrado' }),
    ]);
    // No se tocó la obra ajena.
    expect(m.memoria.almacen.obras.get(cui(1))?.municipalidadId).toBe(OTRA_MUNICIPALIDAD);
  });

  it('FR-016: una municipalidad real solo acepta CUI del país (7 dígitos)', async () => {
    const m = montar();
    const { informe } = await m.cargarTodo('admin', archivo(fila('1234567'), fila(cui(0))));
    expect(informe).toMatchObject({ aceptadas: 1 });
    expect(informe.rechazos[0]).toMatchObject({ fila: 2, codigo: 'datos_invalidos' });
    expect(informe.rechazos[0]?.errors?.[0]?.codigo).toBe('cui_invalido');
  });

  it('GET /:id devuelve el informe de la carga; otra carga o un id raro, 404', async () => {
    const m = montar();
    const { informe } = await m.cargarTodo('demo', archivo(...demo(2)));
    const r = await m.pedir('demo', `/${informe.id}`);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual(informe);
    expect((await m.pedir('demo', `/${crypto.randomUUID()}`)).status).toBe(404);
    expect((await m.pedir('demo', '/no-es-uuid')).status).toBe(404);
    expect((await m.continuar('demo', crypto.randomUUID())).status).toBe(404);
  });

  it('FR-017: GET /plantilla devuelve la plantilla del contrato como text/csv', async () => {
    const m = montar();
    const r = await m.pedir('demo', '/plantilla');
    expect(r.status).toBe(200);
    expect(r.headers.get('content-type')).toMatch(/^text\/csv/);
    expect(r.headers.get('content-disposition')).toContain('plantilla-obras.csv');
    const esperada = readFileSync(
      new URL('../../contrato/plantilla-obras.csv', import.meta.url),
      'utf8',
    );
    expect(await r.text()).toBe(esperada);
  });

  it('FR-021: solo administración; moderación y lectura reciben 403 en todas las rutas', async () => {
    const m = montar();
    const { informe } = await m.cargarTodo('demo', archivo(...demo(1)));
    for (const id of ['mod', 'lect']) {
      expect((await m.subir(id, archivo(...demo(1)))).status).toBe(403);
      expect((await m.pedir(id, '/plantilla')).status).toBe(403);
      expect((await m.pedir(id, `/${informe.id}`)).status).toBe(403);
      expect((await m.continuar(id, informe.id)).status).toBe(403);
    }
    // Y sin sesión, ni siquiera llega.
    const sin = await m.app.request(`${RUTA}/plantilla`);
    expect(sin.status).toBe(401);
  });
});
