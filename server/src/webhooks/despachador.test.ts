import { crearMemoriaWebhooks } from '@obravecina/adapters-local';
import {
  cifrarSecreto,
  esperaAntesDeIntento,
  firmar,
  generarSecretoWebhook,
  numeroVigente,
  verificarFirma,
} from '@obravecina/domain';
import type {
  EmisorWebhook,
  EntradaAuditoriaNueva,
  PedidoEnvioWebhook,
  ResolvedorDns,
  ResultadoEnvioWebhook,
} from '@obravecina/ports';
import { describe, expect, it } from 'vitest';
import { despachar, type DependenciasDespachador } from './despachador.js';

/**
 * FR-009, FR-010, FR-011, FR-015, D-111, D-114: el despachador con la memoria, un resolvedor y un
 * emisor falsos. No hay interruptores de entorno: la validación SSRF corre en todas las pruebas.
 */

const MUNI = '00000000-0000-4000-8000-0000000000a1';
const CLAVE_CIFRADO = new Uint8Array(32).fill(7);
const T0 = Date.parse('2026-12-19T15:00:00Z');

async function mundo(opciones: { resultados?: ResultadoEnvioWebhook[]; ips?: string[] } = {}) {
  let ahora = T0;
  const reloj = { ahora: () => new Date(ahora) };
  const m = crearMemoriaWebhooks({ reloj });
  const clave = await m.claves.crear({
    municipalidadId: MUNI,
    nombre: 'Sistema',
    prefijo: 'AAAAAAAA',
    hashHex: 'aa'.repeat(32),
    alcances: ['webhooks:suscribir'],
    creadaPor: 'func-1',
    creadaEn: reloj.ahora(),
  });
  const secreto = generarSecretoWebhook();
  await m.webhooks.crearSuscripcion({
    id: 'sus-1',
    municipalidadId: MUNI,
    claveId: clave.id,
    url: 'https://receptor.example:8443/hook?a=1',
    tipos: ['captura.aprobada'],
    secretoCifrado: await cifrarSecreto(CLAVE_CIFRADO, 'sus-1', secreto),
    creadaEn: reloj.ahora(),
  });
  const evento = m.almacen.agregarEvento(MUNI, 'captura.aprobada', 'captura:c1:aprobada', {
    id: 'ev-1',
    tipo: 'captura.aprobada',
  });

  const llamadasDns: string[] = [];
  const enviados: PedidoEnvioWebhook[] = [];
  const resultados = [...(opciones.resultados ?? [])];
  const dns: ResolvedorDns = {
    resolver: async (host) => {
      llamadasDns.push(host);
      return opciones.ips ?? ['93.184.216.34'];
    },
  };
  const emisor: EmisorWebhook = {
    enviar: async (p) => {
      enviados.push(p);
      return resultados.shift() ?? { codigo: 200 };
    },
  };
  const auditoria: EntradaAuditoriaNueva[] = [];
  const deps: DependenciasDespachador = {
    webhooks: m.webhooks,
    dns,
    emisor,
    claveCifrado: CLAVE_CIFRADO,
    reloj,
    azar: () => 0.5,
    auditar: async (e) => void auditoria.push(e),
    parametros: {
      timeoutEnvioSeg: numeroVigente('webhook.timeout_envio_seg'),
      reintentosMaxHoras: numeroVigente('webhook.reintentos_max_horas'),
      conservacionAuditoriaAnios: numeroVigente('auditoria.conservacion_anios'),
    },
  };
  return {
    ...m,
    deps,
    evento,
    secreto,
    reloj,
    llamadasDns,
    enviados,
    auditoria,
    avanzar: (s: number) => void (ahora += s * 1000),
    cuerpoEnviado: (i = 0) => enviados[i]?.cuerpo ?? '',
  };
}

const pedido = (w: { reloj: { ahora(): Date } }, extra = {}) => ({
  hasta: w.reloj.ahora(),
  presupuestoMs: 60_000,
  ...extra,
});

describe('despachar (FR-009, FR-010, D-111)', () => {
  it('expande, toma, resuelve, firma y envía con los encabezados del contrato; cierra entregado', async () => {
    const w = await mundo();
    expect(await despachar(w.deps, pedido(w))).toBe(1);

    expect(w.llamadasDns).toEqual(['receptor.example']);
    expect(w.enviados).toHaveLength(1);
    const e = def(w.enviados[0]);
    expect(e).toMatchObject({
      ip: '93.184.216.34',
      host: 'receptor.example',
      puerto: 8443,
      ruta: '/hook?a=1',
      tiempoMaxS: 10,
    });
    expect(e.encabezados).toMatchObject({
      'Content-Type': 'application/json',
      'ObraVecina-Evento': 'captura.aprobada',
      'ObraVecina-Evento-Id': w.evento.id,
      'Idempotency-Key': 'captura:c1:aprobada',
    });
    // El `id` del cuerpo es siempre el del evento (el mismo del encabezado), aunque el cuerpo
    // guardado traiga otro valor de relleno (008 US3).
    expect(JSON.parse(e.cuerpo)).toEqual({ id: w.evento.id, tipo: 'captura.aprobada' });
    expect(w.webhooks.enviosDe(w.evento.id)[0]).toMatchObject({
      estado: 'entregado',
      intentos: 1,
      ultimoCodigo: 200,
    });
  });

  it('FR-010: la firma cubre la marca de tiempo y los bytes exactos del cuerpo (el receptor la verifica)', async () => {
    const w = await mundo();
    await despachar(w.deps, pedido(w));
    const e = def(w.enviados[0]);
    const encabezado = def(e.encabezados['ObraVecina-Firma']);
    expect(encabezado).toMatch(/^t=\d+,v1=[0-9a-f]{64}$/);
    expect(
      await verificarFirma({
        encabezado,
        secretos: [w.secreto],
        cuerpo: e.cuerpo,
        ahoraSeg: T0 / 1000,
        toleranciaMin: numeroVigente('webhook.tolerancia_marca_tiempo_min'),
      }),
    ).toEqual({ ok: true });
    expect(
      await verificarFirma({
        encabezado,
        secretos: [w.secreto],
        cuerpo: `${e.cuerpo} `,
        ahoraSeg: T0 / 1000,
        toleranciaMin: 5,
      }),
    ).toMatchObject({ ok: false });
  });

  it('FR-015: con un secreto anterior vigente firma con los dos; vencido el plazo, solo con el nuevo', async () => {
    const w = await mundo();
    const viejo = w.secreto;
    const nuevo = generarSecretoWebhook();
    await w.webhooks.rotarSecreto(
      MUNI,
      'sus-1',
      await cifrarSecreto(CLAVE_CIFRADO, 'sus-1', nuevo),
      new Date(T0 + 3_600_000),
    );
    // la rotación deja el secreto vigente como anterior: se cifró con el id, así que sirve
    await despachar(w.deps, pedido(w));
    const dos = def(def(w.enviados[0]).encabezados['ObraVecina-Firma']);
    expect(dos.match(/v1=/g)).toHaveLength(2);
    expect(dos).toBe(
      await firmar([nuevo, viejo], Number(def(/t=(\d+)/.exec(dos))[1]), w.cuerpoEnviado()),
    );

    // un segundo evento, ya vencido el plazo de rotación
    w.avanzar(2 * 3600);
    w.almacen.agregarEvento(MUNI, 'captura.aprobada', 'captura:c2:aprobada', { id: 'ev-2' });
    await despachar(w.deps, pedido(w));
    const uno = def(def(w.enviados[1]).encabezados['ObraVecina-Firma']);
    expect(uno.match(/v1=/g)).toHaveLength(1);
  });

  it('D-114: una IP privada → destino_no_permitido sin llamar al emisor', async () => {
    for (const ip of ['10.0.0.5', '169.254.169.254', '127.0.0.1', '::1', '::ffff:192.168.0.1']) {
      const w = await mundo({ ips: ['93.184.216.34', ip] });
      await despachar(w.deps, pedido(w));
      expect(w.enviados).toHaveLength(0);
      expect(w.webhooks.enviosDe(w.evento.id)[0]).toMatchObject({
        estado: 'pendiente',
        ultimoMotivo: 'destino_no_permitido',
        intentos: 1,
      });
    }
  });

  it('D-114: se vuelve a resolver el DNS en cada envío (no se guarda la IP)', async () => {
    const w = await mundo({ resultados: [{ codigo: 500 }, { codigo: 200 }] });
    await despachar(w.deps, pedido(w));
    w.avanzar(3600);
    await despachar(w.deps, pedido(w));
    expect(w.llamadasDns).toEqual(['receptor.example', 'receptor.example']);
  });

  it('un DNS que no resuelve cuenta como fallo de red y reintenta', async () => {
    const w = await mundo();
    w.deps.dns.resolver = async () => {
      throw new Error('ENOTFOUND');
    };
    await despachar(w.deps, pedido(w));
    expect(w.enviados).toHaveLength(0);
    expect(w.webhooks.enviosDe(w.evento.id)[0]).toMatchObject({
      estado: 'pendiente',
      ultimoMotivo: 'red',
    });
  });

  it('si la primera IP no conecta (red), prueba la siguiente; un 5xx no cambia de IP', async () => {
    const w = await mundo({
      ips: ['2606:4700:4700::1111', '93.184.216.34'],
      resultados: [{ fallo: 'red' }, { codigo: 204 }],
    });
    await despachar(w.deps, pedido(w));
    expect(w.enviados.map((e) => e.ip)).toEqual(['2606:4700:4700::1111', '93.184.216.34']);
    expect(w.webhooks.enviosDe(w.evento.id)[0]?.estado).toBe('entregado');

    const x = await mundo({
      ips: ['93.184.216.34', '93.184.216.35'],
      resultados: [{ codigo: 503 }],
    });
    await despachar(x.deps, pedido(x));
    expect(x.enviados).toHaveLength(1);
  });
});

describe('reintentos (FR-011, D-118, D-119)', () => {
  it.each([
    [{ codigo: 500 }, 'http_500'],
    [{ codigo: 429 }, 'http_429'],
    [{ fallo: 'tiempo' }, 'tiempo'],
    [{ fallo: 'red' }, 'red'],
    [{ fallo: 'redireccion' }, 'redireccion'],
  ] as const)(
    'un fallo %j reprograma con la curva y deja el motivo %s',
    async (resultado, motivo) => {
      const w = await mundo({ resultados: [resultado] });
      await despachar(w.deps, pedido(w));
      const espera = esperaAntesDeIntento(
        2,
        { timeoutEnvioSeg: 10, reintentosMaxHoras: 24 },
        () => 0.5,
      );
      expect(w.webhooks.enviosDe(w.evento.id)[0]).toMatchObject({
        estado: 'pendiente',
        intentos: 1,
        ultimoMotivo: motivo,
        proximoIntentoEn: new Date(T0 + espera * 1000),
      });
      expect(w.auditoria).toHaveLength(0);
    },
  );

  it('el reintento lleva la misma Idempotency-Key y el mismo evento', async () => {
    const w = await mundo({ resultados: [{ codigo: 502 }, { codigo: 200 }] });
    await despachar(w.deps, pedido(w));
    // antes de la espera no hay nada que tomar
    expect(await despachar(w.deps, pedido(w))).toBe(0);
    w.avanzar(3600);
    expect(await despachar(w.deps, pedido(w))).toBe(1);
    expect(w.enviados.map((e) => e.encabezados['Idempotency-Key'])).toEqual([
      'captura:c1:aprobada',
      'captura:c1:aprobada',
    ]);
    expect(w.webhooks.enviosDe(w.evento.id)[0]).toMatchObject({ estado: 'entregado', intentos: 2 });
  });

  it('al vencer webhook.reintentos_max_horas pasa a fallido y deja la entrada envio.fallido', async () => {
    const w = await mundo({ resultados: [{ codigo: 500 }, { codigo: 500 }] });
    await despachar(w.deps, pedido(w));
    w.avanzar(24 * 3600 + 1);
    await despachar(w.deps, pedido(w));
    expect(w.webhooks.enviosDe(w.evento.id)[0]).toMatchObject({
      estado: 'fallido',
      ultimoMotivo: 'plazo_vencido',
    });
    expect(w.auditoria).toHaveLength(1);
    expect(w.auditoria[0]).toMatchObject({
      municipalidad_id: MUNI,
      persona_id: 'sistema',
      accion: 'envio.fallido',
      detalle: { eventoId: w.evento.id, tipo: 'captura.aprobada', ultimoIntento: 'http_500' },
    });
    expect(JSON.stringify(w.auditoria[0])).not.toContain('receptor.example');
    // un fallido no se vuelve a tomar
    w.avanzar(3600);
    expect(await despachar(w.deps, pedido(w))).toBe(0);
  });

  it('una suscripción desactivada entre intentos termina en fallido sin enviar', async () => {
    const w = await mundo();
    await w.webhooks.expandir(10);
    await w.webhooks.desactivarSuscripcion(MUNI, 'sus-1');
    expect(await despachar(w.deps, pedido(w))).toBe(0);
    expect(w.enviados).toHaveLength(0);
    expect(w.webhooks.enviosDe(w.evento.id)[0]?.ultimoMotivo).toBe('suscripcion_desactivada');
  });
});

describe('presupuesto y alcance', () => {
  it('con eventoIds solo envía los de esos eventos', async () => {
    const w = await mundo();
    const otro = w.almacen.agregarEvento(MUNI, 'captura.aprobada', 'captura:c9:aprobada', {
      id: 'x',
    });
    await despachar(w.deps, pedido(w, { eventoIds: [otro.id] }));
    expect(w.enviados).toHaveLength(1);
    expect(w.enviados[0]?.encabezados['ObraVecina-Evento-Id']).toBe(otro.id);
    expect(w.webhooks.enviosDe(w.evento.id)[0]?.estado).toBe('pendiente');
  });

  it('respeta un presupuesto total: no toma otro lote cuando se agotó', async () => {
    const w = await mundo();
    for (let i = 0; i < 5; i++)
      w.almacen.agregarEvento(MUNI, 'captura.aprobada', `captura:m${i}:aprobada`, { id: `m${i}` });
    // cada envío "tarda" 4 s en el reloj de la prueba; lotes de 2; presupuesto de 5 s
    const lento: EmisorWebhook = {
      enviar: async (p) => {
        w.enviados.push(p);
        w.avanzar(4);
        return { codigo: 200 };
      },
    };
    const cerrados = await despachar(
      { ...w.deps, emisor: lento, tamanoLote: 2 },
      { hasta: w.reloj.ahora(), presupuestoMs: 5000 },
    );
    // lote 1 (2 envíos, 4 s en paralelo → 8 s de reloj de prueba) agota el presupuesto
    expect(cerrados).toBe(2);
    expect(w.enviados).toHaveLength(2);
  });

  it('el tiempo máximo de cada envío nunca supera lo que queda del presupuesto', async () => {
    const w = await mundo();
    await despachar(w.deps, { hasta: w.reloj.ahora(), presupuestoMs: 3000 });
    expect(w.enviados[0]?.tiempoMaxS).toBe(3);
  });

  it('drenar dos veces seguidas es idempotente: el segundo no envía nada', async () => {
    const w = await mundo();
    expect(await despachar(w.deps, pedido(w))).toBe(1);
    expect(await despachar(w.deps, pedido(w))).toBe(0);
    expect(w.enviados).toHaveLength(1);
  });
});

/** Falla la prueba con un mensaje claro si falta el valor (en lugar de `!`). */
function def<T>(valor: T | null | undefined): T {
  if (valor === null || valor === undefined)
    throw new Error('Falta un valor que la prueba esperaba');
  return valor;
}
