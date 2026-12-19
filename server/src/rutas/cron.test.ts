import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import { numeroVigente } from '@obravecina/domain';
import {
  AlmacenFotosEnMemoria,
  ProveedorClavesEnMemoria,
  RepositorioPropuestasPublicoEnMemoria,
  RegistroCronEnMemoria,
  RelojFijo,
  RepositorioCapturasEnMemoria,
  RepositorioHuellasEnMemoria,
} from '@obravecina/adapters-local';
import { RESERVA_VENCE_MS } from '@obravecina/domain';
import type { NuevaCaptura } from '@obravecina/ports';
import {
  crearRutaCron,
  tareaAreaPropuestas,
  tareaClavesVencidas,
  tareaCuposPropuestaVencidos,
  tareaPropuestasVencidas,
  tareaRevisionesPropuestas,
  tareaHuellasVencidas,
  tareaReservasVencidas,
  type TareaCron,
} from './cron.js';

/**
 * T014: `/api/cron` (ADR 0009; research.md D-11). Sin el secreto correcto responde 401 y no toca
 * nada; dos llamadas en la misma ventana no repiten trabajo; hay un límite de llamadas por
 * ventana. La ventana y el límite vienen del catálogo (principio XIII).
 */

const SECRETO = 'secreto-de-prueba-que-no-es-real-0123456789';
const HORA_MS = 3_600_000;
const INTERVALO_MS = numeroVigente('cron.intervalo_horas') * HORA_MS;
const MAX_LLAMADAS = numeroVigente('cron.llamadas_max_ventana');
// 13:00 UTC: dentro de la ventana que empieza a las 12:00 si el intervalo es de 6 h.
const INICIO = new Date('2026-12-15T13:00:00Z');

function tareaContada(nombre = 'contada') {
  const corridas: Date[] = [];
  let fallar = false;
  const tarea: TareaCron = {
    nombre,
    async correr(ahora) {
      corridas.push(ahora);
      if (fallar) throw new Error('falla de prueba');
      return 1;
    },
  };
  return {
    tarea,
    corridas,
    fallar: (valor: boolean) => {
      fallar = valor;
    },
  };
}

function montar(tareas: readonly TareaCron[]) {
  const reloj = new RelojFijo(INICIO);
  const registro = new RegistroCronEnMemoria();
  const app = new Hono().route(
    '/api/cron',
    crearRutaCron({ secreto: SECRETO, reloj, registro, tareas }),
  );
  const llamar = (secreto?: string) =>
    app.request('/api/cron', {
      method: 'POST',
      headers: secreto === undefined ? {} : { 'X-Cron-Secret': secreto },
    });
  return { app, reloj, registro, llamar };
}

describe('/api/cron (ADR 0009)', () => {
  it('sin X-Cron-Secret responde 401 y no corre ni anota nada', async () => {
    const t = tareaContada();
    const { llamar, registro } = montar([t.tarea]);
    const res = await llamar();
    expect(res.status).toBe(401);
    expect(res.headers.get('content-type')).toContain('application/problem+json');
    expect(t.corridas).toHaveLength(0);
    // Ninguna llamada quedó anotada: la siguiente de la ventana es la primera.
    expect(await registro.registrarLlamada(new Date('2026-12-15T12:00:00Z'))).toBe(1);
  });

  it.each([
    ['otro de la misma longitud', SECRETO.replace(/.$/, 'X')],
    ['más corto', SECRETO.slice(0, 8)],
    ['más largo', `${SECRETO}0`],
    ['vacío', ''],
  ])('con un secreto incorrecto (%s) responde 401', async (_caso, secreto) => {
    const t = tareaContada();
    const { llamar } = montar([t.tarea]);
    expect((await llamar(secreto)).status).toBe(401);
    expect(t.corridas).toHaveLength(0);
  });

  it('no acepta GET', async () => {
    const { app } = montar([]);
    const res = await app.request('/api/cron', { headers: { 'X-Cron-Secret': SECRETO } });
    expect(res.status).not.toBe(200);
  });

  it('con el secreto corre cada tarea y dice qué hizo', async () => {
    const t = tareaContada();
    const { llamar } = montar([t.tarea]);
    const res = await llamar(SECRETO);
    expect(res.status).toBe(200);
    const ventana = new Date(Math.floor(INICIO.getTime() / INTERVALO_MS) * INTERVALO_MS);
    expect(await res.json()).toEqual({
      ventana: ventana.toISOString(),
      tareas: [{ tarea: 'contada', estado: 'hecha', cantidad: 1 }],
    });
    expect(t.corridas).toEqual([INICIO]);
  });

  it('dos llamadas en la misma ventana no repiten trabajo', async () => {
    const t = tareaContada();
    const { llamar, reloj } = montar([t.tarea]);
    await llamar(SECRETO);
    reloj.avanzar(HORA_MS);
    const res = await llamar(SECRETO);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ tareas: [{ tarea: 'contada', estado: 'ya_hecha' }] });
    expect(t.corridas).toHaveLength(1);
  });

  it('en la ventana siguiente la tarea vuelve a correr', async () => {
    const t = tareaContada();
    const { llamar, reloj } = montar([t.tarea]);
    await llamar(SECRETO);
    reloj.avanzar(INTERVALO_MS);
    await llamar(SECRETO);
    expect(t.corridas).toHaveLength(2);
  });

  it('tiene un límite de llamadas por ventana (429 con Retry-After)', async () => {
    const t = tareaContada();
    const { llamar, reloj } = montar([t.tarea]);
    for (let i = 0; i < MAX_LLAMADAS; i++) expect((await llamar(SECRETO)).status).toBe(200);
    const res = await llamar(SECRETO);
    expect(res.status).toBe(429);
    const ventanaSiguiente = (Math.floor(INICIO.getTime() / INTERVALO_MS) + 1) * INTERVALO_MS;
    expect(Number(res.headers.get('retry-after'))).toBe(
      Math.ceil((ventanaSiguiente - INICIO.getTime()) / 1000),
    );
    // En la ventana siguiente se puede llamar otra vez.
    reloj.avanzar(INTERVALO_MS);
    expect((await llamar(SECRETO)).status).toBe(200);
  });

  it('si una tarea falla responde 500, sigue con las demás y la reintenta en la próxima llamada', async () => {
    const mala = tareaContada('mala');
    const buena = tareaContada('buena');
    mala.fallar(true);
    const { llamar } = montar([mala.tarea, buena.tarea]);

    const res = await llamar(SECRETO);
    expect(res.status).toBe(500);
    const cuerpo = await res.json();
    expect(cuerpo).toMatchObject({
      tareas: [
        { tarea: 'mala', estado: 'fallida' },
        { tarea: 'buena', estado: 'hecha', cantidad: 1 },
      ],
    });
    // El cuerpo no trae el mensaje del error.
    expect(JSON.stringify(cuerpo)).not.toContain('falla de prueba');

    mala.fallar(false);
    const otra = await llamar(SECRETO);
    expect(otra.status).toBe(200);
    expect(await otra.json()).toMatchObject({
      tareas: [
        { tarea: 'mala', estado: 'hecha' },
        { tarea: 'buena', estado: 'ya_hecha' },
      ],
    });
    expect(buena.corridas).toHaveLength(1);
  });

  it('borra el registro de las ventanas anteriores', async () => {
    const t = tareaContada();
    const { llamar, reloj, registro } = montar([t.tarea]);
    await llamar(SECRETO);
    const vieja = new Date(Math.floor(INICIO.getTime() / INTERVALO_MS) * INTERVALO_MS);
    reloj.avanzar(INTERVALO_MS);
    await llamar(SECRETO);
    expect(await registro.reservarTarea('contada', vieja)).toBe(true);
  });

  it('no se puede montar sin secreto', () => {
    expect(() =>
      crearRutaCron({
        secreto: '',
        reloj: new RelojFijo(INICIO),
        registro: new RegistroCronEnMemoria(),
        tareas: [],
      }),
    ).toThrow(/CRON_SECRET/);
  });
});

describe('tarea claves_vencidas (D-07)', () => {
  it('FR-017: borra las claves rotativas vencidas y deja las vigentes', async () => {
    const claves = new ProveedorClavesEnMemoria();
    await claves.claveDelPeriodo('captura_dia', '2026-12-13', new Date('2026-12-15T05:00:00Z'));
    await claves.claveDelPeriodo('captura_dia', '2026-12-15', new Date('2026-12-17T05:00:00Z'));
    const tarea = tareaClavesVencidas(claves);
    expect(tarea.nombre).toBe('claves_vencidas');
    expect(await tarea.correr(INICIO)).toBe(1);
    expect(await tarea.correr(INICIO)).toBe(0);
  });
});

describe('tarea reservas_vencidas (T047)', () => {
  const captura = (n: number, enviadaEn: Date): NuevaCaptura => ({
    puntoId: '00000000-0000-4000-8000-000000000101',
    capturadaEn: enviadaEn,
    modoGuia: 'completa',
    capturaManual: false,
    ubicacionImprecisa: false,
    idAnonimoDia: `id-${n}`,
    objeto: `cuarentena/objeto-${n}`,
    enviadaDesdeCola: false,
    enviadaEn,
  });

  it('pasa a vencida solo las reservas sin confirmar de hace más de 15 min', async () => {
    const capturas = new RepositorioCapturasEnMemoria();
    const vieja = await capturas.reservar(
      captura(1, new Date(INICIO.getTime() - RESERVA_VENCE_MS - 1)),
    );
    const nueva = await capturas.reservar(
      captura(2, new Date(INICIO.getTime() - RESERVA_VENCE_MS + 60_000)),
    );
    const confirmada = await capturas.reservar(captura(3, new Date(INICIO.getTime() - 3_600_000)));
    if (!vieja.ok || !nueva.ok || !confirmada.ok) throw new Error('reserva');
    await capturas.cambiarEstado(confirmada.captura.id, 'reservada', 'en_cuarentena');

    const tarea = tareaReservasVencidas(capturas);
    expect(tarea.nombre).toBe('reservas_vencidas');
    expect(await tarea.correr(INICIO)).toBe(1);
    expect((await capturas.obtener(vieja.captura.id))?.estado).toBe('vencida');
    expect((await capturas.obtener(nueva.captura.id))?.estado).toBe('reservada');
    expect((await capturas.obtener(confirmada.captura.id))?.estado).toBe('en_cuarentena');
    expect(await tarea.correr(INICIO)).toBe(0);
  });
});

describe('tarea huellas_vencidas (FR-019)', () => {
  it('FR-019 SC-008: borra huellas y claves del día cuando el reloj pasa el plazo', async () => {
    const huellas = new RepositorioHuellasEnMemoria();
    const claves = new ProveedorClavesEnMemoria();
    const horas = numeroVigente('opinion.huella_red_horas');
    const opinionId = '00000000-0000-4000-8000-0000000000aa';
    await huellas.guardar({
      opinionId,
      huellaRed: 'huella-sin-ip-ccccccccccccccccccccccc',
      idAnonimoSemana: 'id-semanal-ddddddddddddddddddddddddddd',
      borrarDespuesDe: new Date(INICIO.getTime() + horas * HORA_MS),
    });
    await claves.claveDelPeriodo(
      'huella_red_dia',
      '2026-12-15',
      new Date(INICIO.getTime() + horas * HORA_MS),
    );
    const tarea = tareaHuellasVencidas(huellas, claves);
    expect(await tarea.correr(INICIO)).toBe(0);
    expect(await huellas.obtener(opinionId)).toBeDefined();
    const despues = new Date(INICIO.getTime() + horas * HORA_MS + 1000);
    expect(await tarea.correr(despues)).toBe(1);
    expect(await huellas.obtener(opinionId)).toBeUndefined();
    expect(await claves.borrarVencidas(despues)).toBe(0);
  });
});

describe('tareas de las propuestas de punto (005 T034)', () => {
  const OBRA = '00000000-0000-4000-8000-000000000100';
  const AREA = {
    type: 'Polygon',
    coordinates: [
      [
        [-77.0301, -12.1001],
        [-77.0299, -12.1001],
        [-77.0299, -12.0999],
        [-77.0301, -12.0999],
        [-77.0301, -12.1001],
      ],
    ],
  };
  const nuevaPropuesta = (objeto: string, lat = -12.1, lng = -77.027) => ({
    obraId: OBRA,
    codigoHash: `h${objeto}`.padEnd(43, 'x'),
    secretoSubidaHash: 's'.repeat(43),
    lat,
    lng,
    rumbo: 90,
    rumboOrigen: 'mapa' as const,
    inclinacion: null,
    motivo: 'm',
    capturadaEn: INICIO,
    objeto,
  });
  const repo = (ahora: () => Date) =>
    new RepositorioPropuestasPublicoEnMemoria(
      [{ id: OBRA, municipalidadId: 'm', cui: '1234567', estado: 'activa', area: AREA }],
      ahora,
    );

  it('D-67: propuestas_vencidas borra la reserva y su foto, y no toca las confirmadas', async () => {
    let reloj = new Date(INICIO.getTime() - 2 * RESERVA_VENCE_MS);
    const propuestas = repo(() => reloj);
    const almacen = new AlmacenFotosEnMemoria();
    const vieja = await propuestas.reservar(nuevaPropuesta('cuarentena/vieja'));
    await almacen.guardar('cuarentena/vieja', new Uint8Array([1]), 'image/webp');
    reloj = INICIO;
    const nueva = await propuestas.reservar(nuevaPropuesta('cuarentena/nueva'));
    const tarea = tareaPropuestasVencidas(propuestas, almacen);
    expect(tarea.nombre).toBe('propuestas_vencidas');
    expect(await tarea.correr(INICIO)).toBe(1);
    expect(await propuestas.obtener(vieja.id)).toBeUndefined();
    expect(await almacen.existe('cuarentena/vieja')).toBe(false);
    expect(await propuestas.obtener(nueva.id)).toBeDefined();
    expect(await tarea.correr(INICIO)).toBe(0);
  });

  it('D-61 FR-019: cupos_propuesta_vencidos borra los cupos más viejos que la retención', async () => {
    const propuestas = repo(() => INICIO);
    // INICIO es martes 2026-12-15: el lunes es el 14. Con 2 semanas de retención, el límite es el 30/11.
    propuestas.sembrarCupo('a'.repeat(43), OBRA, '2026-11-23');
    propuestas.sembrarCupo('b'.repeat(43), OBRA, '2026-11-30');
    propuestas.sembrarCupo('c'.repeat(43), OBRA, '2026-12-14');
    const tarea = tareaCuposPropuestaVencidos(propuestas);
    expect(tarea.nombre).toBe('cupos_propuesta_vencidos');
    expect(await tarea.correr(INICIO)).toBe(1);
    expect(
      propuestas
        .cupos()
        .map((c) => c.semana)
        .sort(),
    ).toEqual(['2026-11-30', '2026-12-14']);
    expect(await tarea.correr(INICIO)).toBe(0);
  });

  it('FR-024 D-68: propuestas_area_revisada recalcula lo marcado y no rechaza', async () => {
    const propuestas = repo(() => INICIO);
    const lejos = await propuestas.reservar(nuevaPropuesta('cuarentena/lejos', -12.1, -77.02));
    const dentro = await propuestas.reservar(nuevaPropuesta('cuarentena/dentro', -12.1, -77.03));
    const bien = await propuestas.reservar(nuevaPropuesta('cuarentena/bien', -12.1, -77.0297));
    for (const [i, p] of [lejos, dentro, bien].entries()) {
      await propuestas.confirmar(
        p.id,
        { idAnonimoSemana: String(i).repeat(43), obraId: OBRA, semana: '2026-12-14' },
        [],
      );
    }
    propuestas.marcarAreaRevisar(OBRA);
    const tarea = tareaAreaPropuestas(propuestas);
    expect(tarea.nombre).toBe('propuestas_area_revisada');
    expect(await tarea.correr(INICIO)).toBe(3);
    const filas = new Map(propuestas.filas().map((f) => [f.id, f]));
    expect(filas.get(lejos.id)).toMatchObject({
      areaNoCumple: 'lejos',
      areaRevisar: false,
      estado: 'en_revision',
    });
    expect(filas.get(dentro.id)).toMatchObject({ areaNoCumple: 'dentro', estado: 'en_revision' });
    expect(filas.get(bien.id)).toMatchObject({ areaNoCumple: null, estado: 'en_revision' });
    expect(await tarea.correr(INICIO)).toBe(0);
  });

  it('FR-002: revisiones_propuestas reintenta las fotos que siguen en la cuarentena', async () => {
    const propuestas = repo(() => INICIO);
    const p = await propuestas.reservar(nuevaPropuesta('cuarentena/foto'));
    await propuestas.confirmar(
      p.id,
      { idAnonimoSemana: 'z'.repeat(43), obraId: OBRA, semana: '2026-12-14' },
      [],
    );
    const revisadas: string[] = [];
    const tarea = tareaRevisionesPropuestas({
      propuestas,
      almacen: new AlmacenFotosEnMemoria(),
      reloj: new RelojFijo(INICIO),
      revisar: async (id, objeto) => {
        revisadas.push(objeto);
        return propuestas.guardarRevision(id, 'revisadas/foto.webp');
      },
    });
    expect(tarea.nombre).toBe('revisiones_propuestas');
    expect(await tarea.correr(INICIO)).toBe(1);
    expect(revisadas).toEqual(['cuarentena/foto']);
    expect(await tarea.correr(INICIO)).toBe(0);
  });

  it('D-11: los nombres de las tareas nuevas son únicos entre sí', () => {
    const propuestas = repo(() => INICIO);
    const nombres = [
      tareaPropuestasVencidas(propuestas, new AlmacenFotosEnMemoria()).nombre,
      tareaCuposPropuestaVencidos(propuestas).nombre,
      tareaAreaPropuestas(propuestas).nombre,
      tareaRevisionesPropuestas({
        propuestas,
        almacen: new AlmacenFotosEnMemoria(),
        reloj: new RelojFijo(INICIO),
      }).nombre,
      tareaReservasVencidas(new RepositorioCapturasEnMemoria()).nombre,
      tareaClavesVencidas(new ProveedorClavesEnMemoria()).nombre,
    ];
    expect(new Set(nombres).size).toBe(nombres.length);
  });
});
