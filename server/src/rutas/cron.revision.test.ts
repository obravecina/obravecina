import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import {
  AlmacenFotosEnMemoria,
  RegistroCronEnMemoria,
  RelojFijo,
  RepositorioCapturasEnMemoria,
} from '@obravecina/adapters-local';
import type { NuevaCaptura } from '@obravecina/ports';
import { crearRutaCron, LIMITE_REVISION_MS, tareaRevisionesPendientes } from './cron.js';

/**
 * T032: reintento de revisiones pendientes (002 FR-009; D-38). Las capturas que quedaron
 * en cuarentena sin revisar se reintentan en lotes que caben en 50 s. Ninguna pasa a
 * moderación sin revisar.
 */

const SECRETO = 'secreto-de-prueba-que-no-es-real-0123456789';
const INICIO = new Date('2026-12-15T13:00:00Z');
const MS_POR_FOTO = 20_000;

function captura(n: number): NuevaCaptura {
  return {
    puntoId: '00000000-0000-4000-8000-000000000101',
    capturadaEn: INICIO,
    modoGuia: 'completa',
    capturaManual: false,
    ubicacionImprecisa: false,
    idAnonimoDia: `id-revision-${n}`.padEnd(43, 'x'),
    objeto: `cuarentena/objeto-revision-${n}`,
    enviadaDesdeCola: false,
    enviadaEn: INICIO,
  };
}

describe('FR-009: el cron reintenta las capturas en cuarentena sin revisar', () => {
  it('FR-009: las capturas en cuarentena sin revisar se reintentan en lotes que caben en 50 s', async () => {
    expect(LIMITE_REVISION_MS).toBe(50_000);

    const reloj = new RelojFijo(INICIO);
    const capturas = new RepositorioCapturasEnMemoria();
    const almacen = new AlmacenFotosEnMemoria();
    const ids: string[] = [];
    for (let n = 1; n <= 4; n++) {
      const r = await capturas.reservar(captura(n));
      if (!r.ok) throw new Error('reserva');
      await capturas.cambiarEstado(r.captura.id, 'reservada', 'en_cuarentena');
      ids.push(r.captura.id);
    }

    const revisadas: string[] = [];
    const tarea = tareaRevisionesPendientes({
      capturas,
      almacen,
      reloj,
      revisar: async (id) => {
        revisadas.push(id);
        reloj.avanzar(MS_POR_FOTO);
        await capturas.cambiarEstado(id, 'en_cuarentena', 'revisada');
      },
    });

    const app = new Hono().route(
      '/api/cron',
      crearRutaCron({
        secreto: SECRETO,
        reloj,
        registro: new RegistroCronEnMemoria(),
        tareas: [tarea],
      }),
    );

    const res = await app.request('/api/cron', {
      method: 'POST',
      headers: { 'X-Cron-Secret': SECRETO },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      tareas: [{ tarea: 'revisiones_pendientes', estado: 'hecha', cantidad: 3 }],
    });
    // Empieza en 0, 20 y 40 s; a los 60 s ya no cabe otra foto en el lote de 50 s.
    expect(revisadas).toEqual(ids.slice(0, 3));
    expect((await capturas.obtener(ids[0] ?? ''))?.estado).toBe('revisada');
    expect((await capturas.obtener(ids[1] ?? ''))?.estado).toBe('revisada');
    expect((await capturas.obtener(ids[2] ?? ''))?.estado).toBe('revisada');
    expect((await capturas.obtener(ids[3] ?? ''))?.estado).toBe('en_cuarentena');
    expect((await capturas.obtener(ids[3] ?? ''))?.revisadaEn).toBeUndefined();

    reloj.avanzar(6 * 3_600_000);
    const otra = await app.request('/api/cron', {
      method: 'POST',
      headers: { 'X-Cron-Secret': SECRETO },
    });
    expect(otra.status).toBe(200);
    expect(revisadas).toEqual(ids);
    expect((await capturas.obtener(ids[3] ?? ''))?.estado).toBe('revisada');
  });

  it('FR-009: una captura ya revisada no se vuelve a procesar', async () => {
    const reloj = new RelojFijo(INICIO);
    const capturas = new RepositorioCapturasEnMemoria();
    const r = await capturas.reservar(captura(9));
    if (!r.ok) throw new Error('reserva');
    await capturas.cambiarEstado(r.captura.id, 'reservada', 'en_cuarentena');
    await capturas.cambiarEstado(r.captura.id, 'en_cuarentena', 'revisada');

    let llamadas = 0;
    const tarea = tareaRevisionesPendientes({
      capturas,
      almacen: new AlmacenFotosEnMemoria(),
      reloj,
      revisar: async () => {
        llamadas += 1;
      },
    });
    expect(await tarea.correr(INICIO)).toBe(0);
    expect(llamadas).toBe(0);
  });
});
