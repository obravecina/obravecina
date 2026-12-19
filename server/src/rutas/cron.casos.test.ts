import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import {
  ProveedorClavesEnMemoria,
  RegistroCronEnMemoria,
  RelojFijo,
  RepositorioCasosEnMemoria,
} from '@obravecina/adapters-local';
import { numeroVigente } from '@obravecina/domain';
import type { ActorPanel } from '@obravecina/ports';
import { crearRutaCron, tareaClavesVencidas, tareaCasos } from './cron.js';

/**
 * T078: la tarea `casos` del cron (006 FR-012, FR-014, FR-026). Cierra los respondidos sin
 * reacción, borra los casos vencidos en cascada y los cupos de días anteriores.
 */

const DIA_MS = 86_400_000;
const AHORA = new Date('2026-12-18T15:00:00Z');
const OBRA = '00000000-0000-4000-8000-000000000100';
const MUNI = '00000000-0000-4000-8000-000000000001';
const ACTOR = { funcionarioId: 'f1' } as unknown as ActorPanel;
const SECRETO = 'secreto-casos-prueba-no-real-0123456789';
const SIN_REACCION = numeroVigente('caso.cierre_sin_reaccion_dias');

const respuesta = (id: string, aprobadaEn: Date) => ({
  id,
  texto: 'Respuesta aprobada.',
  idioma: 'es' as const,
  origen: 'persona' as const,
  borradorId: null,
  aprobadaPor: 'f1',
  aprobadaEn,
  reaccion: null,
});

function montar() {
  const reloj = new RelojFijo(AHORA);
  const casos = new RepositorioCasosEnMemoria({ ahora: () => reloj.ahora() });
  casos.sembrarObra({ id: OBRA, municipalidadId: MUNI, cui: '1234567', nombre: 'Obra' });
  const hace = (dias: number) => new Date(AHORA.getTime() - dias * DIA_MS);
  const respondido = (hash: string, dias: number) =>
    casos.sembrarCaso({
      obraId: OBRA,
      codigoHash: hash,
      estado: 'respondido',
      ultimaRespuestaEn: hace(dias),
      respuestas: [respuesta(`r-${hash}`, hace(dias))],
    });
  const app = new Hono().route(
    '/api/cron',
    crearRutaCron({
      secreto: SECRETO,
      reloj,
      registro: new RegistroCronEnMemoria(),
      tareas: [tareaCasos(casos)],
    }),
  );
  const llamar = () =>
    app.request('/api/cron', { method: 'POST', headers: { 'X-Cron-Secret': SECRETO } });
  return { casos, reloj, hace, respondido, llamar };
}

describe('cron casos', () => {
  it('FR-012: un respondido sin reacción pasado caso.cierre_sin_reaccion_dias se cierra y fija borrar_en', async () => {
    const t = montar();
    const viejo = t.respondido('viejo', SIN_REACCION + 1);
    const reciente = t.respondido('reciente', 1);
    await tareaCasos(t.casos).correr(AHORA);
    expect(viejo.estado).toBe('cerrado');
    expect(viejo.borrarEn).not.toBeNull();
    expect(reciente.estado).toBe('respondido');
  });

  it('FR-026: borra en cascada los casos con borrar_en vencido y el código responde no_encontrado', async () => {
    const t = montar();
    t.casos.sembrarCaso({
      obraId: OBRA,
      codigoHash: 'vencido',
      estado: 'cerrado',
      cerradoEn: t.hace(100),
      borrarEn: t.hace(1),
    });
    const vigente = t.casos.sembrarCaso({
      obraId: OBRA,
      codigoHash: 'vigente',
      estado: 'cerrado',
      cerradoEn: t.hace(1),
      borrarEn: new Date(AHORA.getTime() + DIA_MS),
    });
    await tareaCasos(t.casos).correr(AHORA);
    expect(await t.casos.estadoPorCodigos(['vencido'])).toEqual([]);
    expect(t.casos.caso(vigente.id)).toBeDefined();
  });

  it('FR-026: las preguntas frecuentes siguen cuando se borra el caso del que salieron', async () => {
    const t = montar();
    const origen = t.casos.sembrarCaso({
      obraId: OBRA,
      codigoHash: 'origen',
      estado: 'cerrado',
      respuestas: [respuesta('r-origen', t.hace(100))],
      cerradoEn: t.hace(100),
      borrarEn: t.hace(1),
    });
    const publicada = await t.casos.publicarDesdeCaso(
      ACTOR,
      origen.id,
      '¿Hasta cuándo?',
      'Fin de mes.',
    );
    expect(typeof publicada).toBe('object');
    await tareaCasos(t.casos).correr(AHORA);
    expect(t.casos.caso(origen.id)).toBeUndefined();
    expect(await t.casos.frecuentesDeObra(OBRA)).toHaveLength(1);
  });

  it('FR-014: borra los cupos de días anteriores y deja el de hoy', async () => {
    const t = montar();
    const cupo = (id: string, dia: string) => ({ idAnonimoDia: id, dia, maximo: 1 });
    await t.casos.tomarCupo(cupo('ayer', '2026-12-17'));
    await t.casos.tomarCupo(cupo('hoy', '2026-12-18'));
    await tareaCasos(t.casos).correr(AHORA);
    expect(await t.casos.tomarCupo(cupo('ayer', '2026-12-17'))).toBe(true);
    expect(await t.casos.tomarCupo(cupo('hoy', '2026-12-18'))).toBe(false);
  });

  it('cron casos: el nombre es único, una segunda llamada responde ya_hecha y correr dos veces no cambia nada', async () => {
    const t = montar();
    expect(tareaCasos(t.casos).nombre).toBe('casos');
    expect(tareaCasos(t.casos).nombre).not.toBe(
      tareaClavesVencidas(new ProveedorClavesEnMemoria()).nombre,
    );
    t.respondido('viejo', SIN_REACCION + 1);
    const primera = (
      (await (await t.llamar()).json()) as { tareas: { tarea: string; estado: string }[] }
    ).tareas;
    expect(primera).toContainEqual(expect.objectContaining({ tarea: 'casos', estado: 'hecha' }));
    const segunda = (
      (await (await t.llamar()).json()) as { tareas: { tarea: string; estado: string }[] }
    ).tareas;
    expect(segunda).toContainEqual({ tarea: 'casos', estado: 'ya_hecha' });
    expect(await tareaCasos(t.casos).correr(AHORA)).toBe(0);
  });
});
