import { describe, expect, it } from 'vitest';
import {
  ColaDeEnviosMemoria,
  crearMemoriaWebhooks,
  type AlmacenWebhooksMemoria,
} from './memoria-webhooks.js';

const MUNI_A = '00000000-0000-4000-8000-0000000000a1';
const MUNI_B = '00000000-0000-4000-8000-0000000000b1';
const HASH_A = 'aa'.repeat(32);
const HASH_B = 'bb'.repeat(32);
const OBRA = { nombre: 'Obra de demostración', avance_pct: 10 };

function mundo() {
  let ms = Date.parse('2026-12-19T15:00:00Z');
  const reloj = { ahora: () => new Date(ms) };
  const m = crearMemoriaWebhooks({ reloj, reintentosMaxHoras: 24 });
  return { ...m, reloj, avanzar: (s: number) => void (ms += s * 1000) };
}

async function claves(m: ReturnType<typeof mundo>) {
  const a = await m.claves.crear({
    municipalidadId: MUNI_A,
    nombre: 'Sistema A',
    prefijo: 'AAAAAAAA',
    hashHex: HASH_A,
    alcances: ['obras:escribir', 'webhooks:suscribir'],
    creadaPor: 'func-1',
    creadaEn: m.reloj.ahora(),
  });
  const b = await m.claves.crear({
    municipalidadId: MUNI_B,
    nombre: 'Sistema B',
    prefijo: 'BBBBBBBB',
    hashHex: HASH_B,
    alcances: ['obras:escribir'],
    creadaPor: 'func-2',
    creadaEn: m.reloj.ahora(),
  });
  return { a, b };
}

describe('RepositorioObrasApiMemoria (FR-008, FR-004, FR-005)', () => {
  it('FR-008: crea con la municipalidad de la clave; otra municipalidad con el mismo CUI es ajena', async () => {
    const m = mundo();
    await claves(m);
    const ctxA = { claveHash: HASH_A, municipalidadId: MUNI_A };
    const ctxB = { claveHash: HASH_B, municipalidadId: MUNI_B };
    expect(await m.obras.guardar(ctxA, 'DEMO-0001', OBRA, null)).toEqual({
      resultado: 'creada',
      version: 1,
    });
    expect(await m.obras.guardar(ctxB, 'DEMO-0001', OBRA, null)).toEqual({ resultado: 'ajena' });
    expect(m.obras.leer('DEMO-0001')?.municipalidadId).toBe(MUNI_A);
  });

  it('FR-008: una clave que declara otra municipalidad, revocada o sin alcance no escribe', async () => {
    const m = mundo();
    const { a } = await claves(m);
    const falsa = { claveHash: HASH_A, municipalidadId: MUNI_B };
    expect(await m.obras.guardar(falsa, 'DEMO-0002', OBRA, null)).toEqual({
      resultado: 'sin_permiso',
    });
    const desconocida = { claveHash: 'cc'.repeat(32), municipalidadId: MUNI_A };
    expect((await m.obras.guardar(desconocida, 'DEMO-0002', OBRA, null)).resultado).toBe(
      'sin_permiso',
    );
    await m.claves.revocar(MUNI_A, a.id, m.reloj.ahora());
    const ctx = { claveHash: HASH_A, municipalidadId: MUNI_A };
    expect((await m.obras.guardar(ctx, 'DEMO-0002', OBRA, null)).resultado).toBe('sin_permiso');
    expect(m.obras.leer('DEMO-0002')).toBeNull();
  });

  it('FR-005: sin cambios no sube la versión y If-Match distinto devuelve la actual', async () => {
    const m = mundo();
    await claves(m);
    const ctx = { claveHash: HASH_A, municipalidadId: MUNI_A };
    await m.obras.guardar(ctx, 'DEMO-0003', OBRA, null);
    expect(
      await m.obras.guardar(ctx, 'DEMO-0003', { avance_pct: 10, nombre: OBRA.nombre }, 1),
    ).toEqual({
      resultado: 'sin_cambios',
      version: 1,
    });
    expect(await m.obras.guardar(ctx, 'DEMO-0003', { ...OBRA, avance_pct: 50 }, 7)).toEqual({
      resultado: 'version_distinta',
      version: 1,
    });
    expect(await m.obras.guardar(ctx, 'DEMO-0003', { ...OBRA, avance_pct: 50 }, 1)).toEqual({
      resultado: 'actualizada',
      version: 2,
    });
  });
});

describe('RepositorioClavesApiMemoria (FR-023, FR-024)', () => {
  it('rota: la nueva hereda los alcances y la anterior queda revocada con su reemplazo', async () => {
    const m = mundo();
    const { a } = await claves(m);
    const nueva = await m.claves.rotar(MUNI_A, a.id, {
      nombre: 'Sistema A (rotada)',
      prefijo: 'CCCCCCCC',
      hashHex: 'dd'.repeat(32),
      creadaPor: 'func-1',
      creadaEn: m.reloj.ahora(),
    });
    expect(nueva?.alcances).toEqual(['obras:escribir', 'webhooks:suscribir']);
    const vieja = await m.claves.buscarPorHash(HASH_A);
    expect(vieja).toMatchObject({ estado: 'revocada', reemplazadaPor: nueva?.id });
    expect(
      await m.claves.rotar(MUNI_A, a.id, { ...def(nueva), creadaEn: m.reloj.ahora() }),
    ).toBeNull();
    expect(
      await m.claves.rotar(MUNI_B, def(nueva).id, { ...def(nueva), creadaEn: m.reloj.ahora() }),
    ).toBeNull();
  });

  it('revocar solo sirve a la municipalidad dueña y nunca vuelve a activar', async () => {
    const m = mundo();
    const { a } = await claves(m);
    expect(await m.claves.revocar(MUNI_B, a.id, m.reloj.ahora())).toBe(false);
    expect(await m.claves.revocar(MUNI_A, a.id, m.reloj.ahora())).toBe(true);
    expect(await m.claves.revocar(MUNI_A, a.id, m.reloj.ahora())).toBe(false);
    expect(await m.claves.listar(MUNI_B)).toHaveLength(1);
  });

  it('marcarUso anota como mucho una vez por hora', async () => {
    const m = mundo();
    const { a } = await claves(m);
    const t0 = m.reloj.ahora();
    await m.claves.marcarUso(a.id, t0);
    m.avanzar(1800);
    await m.claves.marcarUso(a.id, m.reloj.ahora());
    expect((await m.claves.buscarPorHash(HASH_A))?.ultimoUsoEn).toEqual(t0);
    m.avanzar(1800);
    await m.claves.marcarUso(a.id, m.reloj.ahora());
    expect((await m.claves.buscarPorHash(HASH_A))?.ultimoUsoEn).toEqual(m.reloj.ahora());
  });
});

async function suscribir(m: ReturnType<typeof mundo>, id: string, muni: string, claveId: string) {
  return m.webhooks.crearSuscripcion({
    id,
    municipalidadId: muni,
    claveId,
    url: 'https://receptor.example/hook',
    tipos: ['captura.aprobada'],
    secretoCifrado: `v1.nonce.${id}`,
    creadaEn: m.reloj.ahora(),
  });
}

function evento(a: AlmacenWebhooksMemoria, muni: string, clave: string) {
  return a.agregarEvento(muni, 'captura.aprobada', clave, { id: clave });
}

describe('RepositorioWebhooksMemoria (D-111, D-118, FR-009, FR-011)', () => {
  it('expande un envío por suscripción activa de la municipalidad del evento y no repite', async () => {
    const m = mundo();
    const { a, b } = await claves(m);
    await suscribir(m, 's-a1', MUNI_A, a.id);
    await suscribir(m, 's-a2', MUNI_A, a.id);
    await suscribir(m, 's-b1', MUNI_B, b.id);
    const e = evento(m.almacen, MUNI_A, 'captura:1:aprobada');
    expect(await m.webhooks.expandir(10)).toBe(1);
    expect(await m.webhooks.expandir(10)).toBe(0);
    expect(
      m.webhooks
        .enviosDe(e.id)
        .map((x) => x.suscripcionId)
        .sort(),
    ).toEqual(['s-a1', 's-a2']);
  });

  it('un tipo que la suscripción no pidió no genera envío', async () => {
    const m = mundo();
    const { a } = await claves(m);
    await suscribir(m, 's-a1', MUNI_A, a.id);
    const e = m.almacen.agregarEvento(MUNI_A, 'resumen.semanal', 'resumen:1', {});
    await m.webhooks.expandir(10);
    expect(m.webhooks.enviosDe(e.id)).toHaveLength(0);
  });

  it('la clave de idempotencia es única, como en la base', () => {
    const m = mundo();
    evento(m.almacen, MUNI_A, 'captura:1:aprobada');
    expect(() => evento(m.almacen, MUNI_A, 'captura:1:aprobada')).toThrow(/duplicada/);
  });

  it('tomar arrienda: una segunda llamada no recibe lo ya tomado hasta que vence el arriendo', async () => {
    const m = mundo();
    const { a } = await claves(m);
    await suscribir(m, 's-a1', MUNI_A, a.id);
    const e = evento(m.almacen, MUNI_A, 'captura:1:aprobada');
    await m.webhooks.expandir(10);
    const lease = new Date(m.reloj.ahora().getTime() + 10_000);
    const primera = await m.webhooks.tomar(10, lease);
    expect(primera).toHaveLength(1);
    expect(primera[0]).toMatchObject({ eventoId: e.id, claveIdempotencia: 'captura:1:aprobada' });
    expect(await m.webhooks.tomar(10, lease)).toHaveLength(0);
    m.avanzar(11);
    expect(await m.webhooks.tomar(10, new Date(m.reloj.ahora().getTime() + 10_000))).toHaveLength(
      1,
    );
  });

  it('tomar con eventoIds solo toma los de esos eventos', async () => {
    const m = mundo();
    const { a } = await claves(m);
    await suscribir(m, 's-a1', MUNI_A, a.id);
    const e1 = evento(m.almacen, MUNI_A, 'captura:1:aprobada');
    evento(m.almacen, MUNI_A, 'captura:2:aprobada');
    await m.webhooks.expandir(10);
    const tomados = await m.webhooks.tomar(10, m.reloj.ahora(), [e1.id]);
    expect(tomados.map((t) => t.eventoId)).toEqual([e1.id]);
  });

  it('cerrar: 2xx entrega; un fallo reprograma; pasadas las horas máximas queda fallido', async () => {
    const m = mundo();
    const { a } = await claves(m);
    await suscribir(m, 's-a1', MUNI_A, a.id);
    const e = evento(m.almacen, MUNI_A, 'captura:1:aprobada');
    await m.webhooks.expandir(10);
    const [envio] = await m.webhooks.tomar(1, m.reloj.ahora());
    const proximo = new Date(m.reloj.ahora().getTime() + 60_000);
    expect(
      await m.webhooks.cerrar(def(envio).id, {
        entregado: false,
        codigo: 500,
        motivo: 'http_500',
        proximo,
      }),
    ).toBe('pendiente');
    expect(m.webhooks.enviosDe(e.id)[0]).toMatchObject({ intentos: 1, ultimoMotivo: 'http_500' });
    m.avanzar(24 * 3600 + 1);
    expect(
      await m.webhooks.cerrar(def(envio).id, {
        entregado: false,
        codigo: null,
        motivo: 'tiempo',
        proximo,
      }),
    ).toBe('fallido');
    expect(m.webhooks.enviosDe(e.id)[0]?.ultimoMotivo).toBe('plazo_vencido');
    expect(
      await m.webhooks.cerrar(def(envio).id, {
        entregado: true,
        codigo: 200,
        motivo: null,
        proximo,
      }),
    ).toBeNull();
    expect(await m.webhooks.fallidos(MUNI_B, 10)).toHaveLength(0);
    expect(await m.webhooks.fallidos(MUNI_A, 10)).toHaveLength(1);
  });

  it('desactivar una suscripción pasa sus pendientes a fallido y reintentar los devuelve a pendiente', async () => {
    const m = mundo();
    const { a } = await claves(m);
    await suscribir(m, 's-a1', MUNI_A, a.id);
    const e = evento(m.almacen, MUNI_A, 'captura:1:aprobada');
    await m.webhooks.expandir(10);
    expect(await m.webhooks.desactivarSuscripcion(MUNI_B, 's-a1')).toBe(false);
    expect(await m.webhooks.desactivarSuscripcion(MUNI_A, 's-a1')).toBe(true);
    const envio = def(m.webhooks.enviosDe(e.id)[0]);
    expect(envio).toMatchObject({ estado: 'fallido', ultimoMotivo: 'suscripcion_desactivada' });
    expect(await m.webhooks.reintentar(MUNI_B, envio.id, m.reloj.ahora())).toBe(false);
    expect(await m.webhooks.reintentar(MUNI_A, envio.id, m.reloj.ahora())).toBe(true);
    expect(m.webhooks.enviosDe(e.id)[0]?.estado).toBe('pendiente');
  });

  it('rotar guarda el secreto anterior hasta la hora indicada y proximoIntentoEn mira los pendientes', async () => {
    const m = mundo();
    const { a } = await claves(m);
    await suscribir(m, 's-a1', MUNI_A, a.id);
    const hasta = new Date(m.reloj.ahora().getTime() + 86_400_000);
    expect(await m.webhooks.rotarSecreto(MUNI_A, 's-a1', 'v1.nuevo', hasta)).toBe(true);
    expect((await m.webhooks.obtenerSuscripcion(MUNI_A, 's-a1'))?.secretoAnteriorHasta).toEqual(
      hasta,
    );
    expect(await m.webhooks.proximoIntentoEn()).toBeNull();
    evento(m.almacen, MUNI_A, 'captura:1:aprobada');
    await m.webhooks.expandir(10);
    const [t] = await m.webhooks.tomar(1, m.reloj.ahora());
    expect(t?.secretos).toMatchObject({
      secretoCifrado: 'v1.nuevo',
      secretoAnteriorCifrado: 'v1.nonce.s-a1',
    });
    expect(await m.webhooks.proximoIntentoEn()).toEqual(m.reloj.ahora());
  });

  it('desactivarDeClave desactiva solo las suscripciones de esa clave', async () => {
    const m = mundo();
    const { a, b } = await claves(m);
    await suscribir(m, 's-a1', MUNI_A, a.id);
    await suscribir(m, 's-b1', MUNI_B, b.id);
    expect(await m.webhooks.desactivarDeClave(a.id)).toBe(1);
    expect((await m.webhooks.obtenerSuscripcion(MUNI_B, 's-b1'))?.estado).toBe('activa');
  });
});

describe('Hechos con evento, CSV, contadores y cola (D-110, D-125)', () => {
  it('aprobar una captura escribe el evento una sola vez; sin captura revisada no escribe nada', async () => {
    const m = mundo();
    const actor = { funcionarioId: 'func-1' };
    const evento = { municipalidadId: MUNI_A, clave: 'captura:c1:aprobada', cuerpo: { id: 'e' } };
    const captura = { id: 'c1', objeto: 'fotos/c1.jpg', moderadaEn: m.reloj.ahora() };
    expect(await m.hechos.aprobarCapturaConEvento(actor, captura, evento)).toBe(false);
    expect(m.almacen.eventos.size).toBe(0);
    m.almacen.sembrarCapturaRevisada('c1', MUNI_A);
    expect(await m.hechos.aprobarCapturaConEvento(actor, captura, evento)).toBe(true);
    expect(await m.hechos.aprobarCapturaConEvento(actor, captura, evento)).toBe(false);
    expect(m.almacen.eventos.size).toBe(1);
  });

  it('el lote de CSV devuelve un resultado por fila y respeta la municipalidad', async () => {
    const m = mundo();
    await m.obras
      .guardar({ claveHash: HASH_B, municipalidadId: MUNI_B }, 'DEMO-0009', OBRA, null)
      .catch(() => undefined);
    const actor = { funcionarioId: 'func-1' };
    const res = await m.cargas.guardarLote(actor, MUNI_A, [
      { cui: 'DEMO-0010', datos: OBRA },
      { cui: 'DEMO-0010', datos: OBRA },
    ]);
    expect(res.map((r) => r.resultado)).toEqual(['creada', 'sin_cambios']);
  });

  it('la carga avanza por tramos, acumula rechazos y borra el contenido al terminar', async () => {
    const m = mundo();
    const t = m.reloj.ahora();
    await m.cargas.crear({
      id: 'carga-1',
      municipalidadId: MUNI_A,
      creadaPor: 'func-1',
      nombreArchivo: 'obras.csv',
      contenido: 'a,b\n1,2\n',
      filasTotal: 2,
      creadaEn: t,
    });
    expect(await m.cargas.contenido(MUNI_A, 'carga-1')).toBe('a,b\n1,2\n');
    expect(await m.cargas.obtener(MUNI_B, 'carga-1')).toBeNull();
    const rechazo = { fila: 2, problema: { type: 'x' } };
    await m.cargas.avanzar(MUNI_A, 'carga-1', {
      filasProcesadas: 2,
      aceptadas: 1,
      sinCambios: 0,
      rechazos: [rechazo],
    });
    expect(await m.cargas.terminar(MUNI_A, 'carga-1', 'terminada', t)).toBe(true);
    expect(await m.cargas.contenido(MUNI_A, 'carga-1')).toBeNull();
    expect(
      await m.cargas.avanzar(MUNI_A, 'carga-1', {
        filasProcesadas: 1,
        aceptadas: 1,
        sinCambios: 0,
        rechazos: [],
      }),
    ).toBe(false);
    expect(await m.cargas.obtener(MUNI_A, 'carga-1')).toMatchObject({
      estado: 'terminada',
      aceptadas: 1,
      rechazos: [rechazo],
    });
  });

  it('el contador suma por sujeto y ventana', async () => {
    const m = mundo();
    const v1 = new Date('2026-12-19T15:00:00Z');
    const v2 = new Date('2026-12-19T15:01:00Z');
    expect(await m.contadores.contar('aa', v1)).toBe(1);
    expect(await m.contadores.contar('aa', v1)).toBe(2);
    expect(await m.contadores.contar('aa', v2)).toBe(1);
    expect(await m.contadores.contar('bb', v1)).toBe(1);
  });

  it('ColaDeEnviosMemoria drena de forma síncrona en avisar', async () => {
    const llamadas: unknown[] = [];
    const cola = new ColaDeEnviosMemoria(
      async (p) => {
        llamadas.push(p);
        return 3;
      },
      { presupuestoMs: 10_000, reloj: { ahora: () => new Date('2026-12-19T15:00:00Z') } },
    );
    await cola.avisar(['e1']);
    expect(llamadas).toEqual([
      { eventoIds: ['e1'], hasta: new Date('2026-12-19T15:00:00Z'), presupuestoMs: 10_000 },
    ]);
    expect(await cola.drenar(new Date('2026-12-19T16:00:00Z'))).toBe(3);
  });
});

/** Falla la prueba con un mensaje claro si falta el valor (en lugar de `!`). */
function def<T>(valor: T | null | undefined): T {
  if (valor === null || valor === undefined)
    throw new Error('Falta un valor que la prueba esperaba');
  return valor;
}
