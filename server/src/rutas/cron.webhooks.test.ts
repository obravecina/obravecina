import { describe, expect, it, vi } from 'vitest';
import {
  RegistroCronEnMemoria,
  RelojFijo,
  RepositorioPaginaPublicaEnMemoria,
  crearMemoriaWebhooks,
} from '@obravecina/adapters-local';
import { numeroVigente } from '@obravecina/domain';
import type { ColaDeEnvios, EntradaInstantanea, PuntoActivoParaAviso } from '@obravecina/ports';
import {
  crearRutaCron,
  tareaWebhooks,
  tareaWebhooksPuntoSinFotos,
  tareaWebhooksResumenSemanal,
} from './cron.js';

/**
 * 008 T080: las tres tareas de cron de los webhooks. FR-011 (reintentos), FR-012 (`punto.sin_fotos`
 * una vez), FR-013 (`resumen.semanal` en la primera corrida de la semana) y FR-021 (limpieza de
 * contadores). Las tres son idempotentes por ventana.
 */

const MUNI = '00000000-0000-4000-8000-0000000000aa';
const OBRA = '00000000-0000-4000-8000-0000000000c1';
const OBRA_POCAS = '00000000-0000-4000-8000-0000000000c2';
const PUNTO = '00000000-0000-4000-8000-0000000000d1';
const DIA_MS = 86_400_000;
const AHORA = new Date('2026-12-19T15:00:00Z');
const ORIGEN = 'https://obravecina.example';

const punto = (extra: Partial<PuntoActivoParaAviso> = {}): PuntoActivoParaAviso => ({
  puntoId: PUNTO,
  obraId: OBRA,
  municipalidadId: MUNI,
  cui: 'DEMO-0001',
  codigo: 'K7MPQ2RX',
  nombrePublico: 'Entrada principal',
  creadoEn: new Date(AHORA.getTime() - 60 * DIA_MS),
  ultimaFotoEn: new Date(AHORA.getTime() - 20 * DIA_MS),
  avisado: false,
  avisosEmitidos: 0,
  ...extra,
});

describe('tarea webhooks (FR-011, FR-021)', () => {
  it('drena los reintentos vencidos y borra los contadores de más de un día', async () => {
    const m = crearMemoriaWebhooks({ reloj: new RelojFijo(AHORA) });
    const ayer = new Date(AHORA.getTime() - 2 * DIA_MS);
    await m.contadores.contar('aa', ayer);
    await m.contadores.contar('bb', ayer);
    await m.contadores.contar('cc', AHORA);
    const cola: ColaDeEnvios = { avisar: async () => {}, drenar: vi.fn(async () => 3) };

    const tarea = tareaWebhooks({ cola, programados: m.programados });
    expect(tarea.nombre).toBe('webhooks');
    expect(await tarea.correr(AHORA)).toBe(3 + 2);
    expect(cola.drenar).toHaveBeenCalledWith(AHORA);
    expect([...m.almacen.contadores.keys()]).toEqual([`cc|${AHORA.toISOString()}`]);

    // Idempotente: sin nada vencido ni viejo no hace nada.
    const vacia: ColaDeEnvios = { avisar: async () => {}, drenar: async () => 0 };
    expect(await tareaWebhooks({ cola: vacia, programados: m.programados }).correr(AHORA)).toBe(0);
  });

  it('sin cola (webhooks no montados) solo limpia los contadores', async () => {
    const m = crearMemoriaWebhooks({ reloj: new RelojFijo(AHORA) });
    await m.contadores.contar('aa', new Date(AHORA.getTime() - 3 * DIA_MS));
    expect(await tareaWebhooks({ programados: m.programados }).correr(AHORA)).toBe(1);
  });
});

describe('tarea webhooks_punto_sin_fotos (FR-012)', () => {
  const dias = () => numeroVigente('panel.punto_sin_fotos_dias');

  it('emite una sola vez por punto activo que cumple panel.punto_sin_fotos_dias sin fotos', async () => {
    const m = crearMemoriaWebhooks({ reloj: new RelojFijo(AHORA) });
    m.almacen.puntosActivos.set(PUNTO, punto());
    // Uno con foto reciente y uno que apenas cumple el plazo menos un día: no emiten.
    m.almacen.puntosActivos.set(
      'p-reciente',
      punto({
        puntoId: 'p-reciente',
        codigo: 'AAAAAAA2',
        ultimaFotoEn: new Date(AHORA.getTime() - 2 * DIA_MS),
      }),
    );
    m.almacen.puntosActivos.set(
      'p-casi',
      punto({
        puntoId: 'p-casi',
        codigo: 'AAAAAAA3',
        ultimaFotoEn: new Date(AHORA.getTime() - (dias() - 1) * DIA_MS),
      }),
    );

    const tarea = tareaWebhooksPuntoSinFotos({ programados: m.programados, origen: ORIGEN });
    expect(tarea.nombre).toBe('webhooks_punto_sin_fotos');
    expect(await tarea.correr(AHORA)).toBe(1);

    const [evento] = [...m.almacen.eventos.values()];
    expect(evento).toMatchObject({
      tipo: 'punto.sin_fotos',
      clave: `punto:${PUNTO}:sin_fotos:1`,
      municipalidadId: MUNI,
    });
    expect(evento?.cuerpo).toMatchObject({
      schema_version: 1,
      tipo: 'punto.sin_fotos',
      cui: 'DEMO-0001',
      punto: { codigo: 'K7MPQ2RX', nombre_publico: 'Entrada principal' },
      datos: { dias_sin_fotos: 20, ultima_foto_en: '2026-11-29T15:00:00.000Z' },
      enlace: `${ORIGEN}/api/v1/obras/DEMO-0001/puntos/K7MPQ2RX/time-lapse`,
    });

    // La siguiente corrida (y las de las ventanas que sigan) no repite.
    expect(await tarea.correr(AHORA)).toBe(0);
    expect(await tarea.correr(new Date(AHORA.getTime() + 6 * 3_600_000))).toBe(0);
    expect(m.almacen.eventos.size).toBe(1);
  });

  it('un punto que nunca tuvo fotos se mide desde que se creó', async () => {
    const m = crearMemoriaWebhooks({ reloj: new RelojFijo(AHORA) });
    m.almacen.puntosActivos.set(PUNTO, punto({ ultimaFotoEn: null }));
    const tarea = tareaWebhooksPuntoSinFotos({ programados: m.programados, origen: ORIGEN });
    expect(await tarea.correr(AHORA)).toBe(1);
    expect([...m.almacen.eventos.values()][0]?.cuerpo).toMatchObject({
      datos: { dias_sin_fotos: 60, ultima_foto_en: null },
    });
  });

  it('vuelve a emitir tras una aprobación y otro periodo sin fotos, con otro número de aviso', async () => {
    const reloj = new RelojFijo(AHORA);
    const m = crearMemoriaWebhooks({ reloj });
    m.almacen.puntosActivos.set(PUNTO, punto());
    const tarea = tareaWebhooksPuntoSinFotos({ programados: m.programados, origen: ORIGEN });
    expect(await tarea.correr(AHORA)).toBe(1);

    // Una funcionaria aprueba una foto: el aviso del punto se borra.
    m.almacen.sembrarCapturaRevisada('cap-1', MUNI, PUNTO);
    expect(
      await m.hechos.aprobarCapturaConEvento(
        { funcionarioId: 'mod-1' },
        { id: 'cap-1', objeto: 'aprobadas/cap-1.webp', moderadaEn: AHORA },
        { municipalidadId: MUNI, clave: 'captura:cap-1:aprobada', cuerpo: { schema_version: 1 } },
      ),
    ).toBe(true);
    // Sin otro periodo cumplido, no emite.
    expect(await tarea.correr(new Date(AHORA.getTime() + 2 * DIA_MS))).toBe(0);
    // Pasado otro periodo sin fotos, avisa una vez más.
    const luego = new Date(AHORA.getTime() + (dias() + 1) * DIA_MS);
    expect(await tarea.correr(luego)).toBe(1);
    expect(await tarea.correr(luego)).toBe(0);
    expect(
      [...m.almacen.eventos.values()]
        .filter((e) => e.tipo === 'punto.sin_fotos')
        .map((e) => e.clave),
    ).toEqual([`punto:${PUNTO}:sin_fotos:1`, `punto:${PUNTO}:sin_fotos:2`]);
  });
});

describe('tarea webhooks_resumen_semanal (FR-013)', () => {
  // Lunes 21 de diciembre de 2026, 05:30 en Lima: ya pasó el lunes 00:00 de Lima.
  const LUNES = new Date('2026-12-21T10:30:00Z');

  function entrada(cui: string, base: number): EntradaInstantanea {
    return {
      obra: { cui, nombre: `Obra ${cui}`, estado: 'activa', municipalidad: 'Muni' },
      ficha: null,
      resultados: {
        obra: {
          base,
          pocasOpiniones: base < numeroVigente('opinion.minimo_publicar'),
          promedio: 3.4,
          distribucion: [1, 2, 4, 6, 2],
          temasTop: null,
        },
        puntos: {},
      },
      temas: [],
      puntos: [{ id: PUNTO, codigo: 'K7MPQ2RX', nombre: 'Entrada principal', estado: 'activo' }],
      fotos: [
        // Dentro de la semana 14–20 de diciembre (hora de Lima) y dos fuera.
        { puntoId: PUNTO, clave: 'a'.repeat(22), capturadaEn: new Date('2026-12-15T15:00:00Z') },
        { puntoId: PUNTO, clave: 'b'.repeat(22), capturadaEn: new Date('2026-12-21T06:00:00Z') },
        { puntoId: PUNTO, clave: 'c'.repeat(22), capturadaEn: new Date('2026-12-10T15:00:00Z') },
      ],
      respuestas: [
        {
          id: 'r1',
          publicadaEn: new Date('2026-12-16T15:00:00Z'),
          textoEs: 'Hola',
          textoEn: null,
          enAprobado: false,
        },
        {
          id: 'r2',
          publicadaEn: new Date('2026-12-02T15:00:00Z'),
          textoEs: 'Antes',
          textoEn: null,
          enAprobado: false,
        },
      ],
      preguntasFrecuentes: [],
    };
  }

  function preparar() {
    const reloj = new RelojFijo(LUNES);
    const m = crearMemoriaWebhooks({ reloj });
    const paginaPublica = new RepositorioPaginaPublicaEnMemoria();
    paginaPublica.sembrarObra(OBRA, 'DEMO-0001', 'activa', entrada('DEMO-0001', 25));
    paginaPublica.sembrarObra(OBRA_POCAS, 'DEMO-0002', 'activa', entrada('DEMO-0002', 3));
    m.almacen.obrasVisibles.push(
      { obraId: OBRA, municipalidadId: MUNI, cui: 'DEMO-0001' },
      { obraId: OBRA_POCAS, municipalidadId: MUNI, cui: 'DEMO-0002' },
    );
    const tarea = tareaWebhooksResumenSemanal({
      programados: m.programados,
      paginaPublica,
      reloj,
      origen: ORIGEN,
    });
    return { m, tarea };
  }

  it('emite un evento por obra visible con la semana anterior y la clave resumen:<obra>:<año>-W<semana>', async () => {
    const { m, tarea } = preparar();
    expect(tarea.nombre).toBe('webhooks_resumen_semanal');
    expect(await tarea.correr(LUNES)).toBe(2);

    const eventos = [...m.almacen.eventos.values()];
    expect(eventos.map((e) => e.clave).sort()).toEqual([
      `resumen:${OBRA}:2026-W51`,
      `resumen:${OBRA_POCAS}:2026-W51`,
    ]);
    const con = eventos.find((e) => e.clave.includes(OBRA) && !e.clave.includes(OBRA_POCAS));
    expect(con?.cuerpo).toMatchObject({
      schema_version: 1,
      tipo: 'resumen.semanal',
      cui: 'DEMO-0001',
      punto: null,
      enlace: `${ORIGEN}/api/v1/obras/DEMO-0001/resumen`,
      datos: {
        semana: '2026-W51',
        desde: '2026-12-14',
        hasta: '2026-12-20',
        fotos_aprobadas: 1,
        respuestas_publicadas: 1,
        animo: { base: 25, pocas_opiniones: false, promedio: 3.4 },
      },
    });
  });

  it('principio V: con menos de opinion.minimo_publicar opiniones el resumen no lleva cifras', async () => {
    const { m, tarea } = preparar();
    await tarea.correr(LUNES);
    const poca = [...m.almacen.eventos.values()].find((e) => e.clave.includes(OBRA_POCAS));
    const animo = (poca?.cuerpo['datos'] as { animo: Record<string, unknown> }).animo;
    expect(animo).toMatchObject({
      base: 3,
      pocas_opiniones: true,
      promedio: null,
      distribucion: null,
    });
  });

  it('no repite en la misma semana y vuelve a emitir al empezar la siguiente', async () => {
    const { m, tarea } = preparar();
    expect(await tarea.correr(LUNES)).toBe(2);
    expect(await tarea.correr(new Date(LUNES.getTime() + 6 * 3_600_000))).toBe(0);
    expect(await tarea.correr(new Date(LUNES.getTime() + 3 * DIA_MS))).toBe(0);
    expect(m.almacen.eventos.size).toBe(2);
    expect(await tarea.correr(new Date(LUNES.getTime() + 7 * DIA_MS))).toBe(2);
    expect([...m.almacen.eventos.values()].some((e) => e.clave.endsWith('2026-W52'))).toBe(true);
  });
});

describe('las tres tareas por la ruta del cron (idempotentes por ventana)', () => {
  it('cada tarea corre una vez por ventana y los enlaces usan el origen del pedido', async () => {
    const reloj = new RelojFijo(AHORA);
    const m = crearMemoriaWebhooks({ reloj });
    m.almacen.puntosActivos.set(PUNTO, punto());
    const cola: ColaDeEnvios = { avisar: async () => {}, drenar: vi.fn(async () => 0) };
    const app = crearRutaCron({
      secreto: 'secreto-de-prueba',
      reloj,
      registro: new RegistroCronEnMemoria(),
      tareas: [
        tareaWebhooksPuntoSinFotos({ programados: m.programados }),
        tareaWebhooks({ cola, programados: m.programados }),
      ],
    });
    const llamar = () =>
      app.request('http://obravecina.example/', {
        method: 'POST',
        headers: { 'X-Cron-Secret': 'secreto-de-prueba' },
      });

    const primera = (await (await llamar()).json()) as {
      tareas: { tarea: string; estado: string }[];
    };
    expect(primera.tareas.map((t) => [t.tarea, t.estado])).toEqual([
      ['webhooks_punto_sin_fotos', 'hecha'],
      ['webhooks', 'hecha'],
    ]);
    expect([...m.almacen.eventos.values()][0]?.cuerpo['enlace']).toBe(
      'http://obravecina.example/api/v1/obras/DEMO-0001/puntos/K7MPQ2RX/time-lapse',
    );
    const segunda = (await (await llamar()).json()) as { tareas: { estado: string }[] };
    expect(segunda.tareas.map((t) => t.estado)).toEqual(['ya_hecha', 'ya_hecha']);
    expect(cola.drenar).toHaveBeenCalledTimes(1);
  });
});
