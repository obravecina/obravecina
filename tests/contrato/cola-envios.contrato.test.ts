/**
 * Batería de contrato de `ColaDeEnvios` (FR-019, SC-002; tasks.md T057): la misma serie contra
 * `ColaDeEnviosMemoria`, `ColaDeEnviosProceso` (Docker), `ColaDeEnviosEnLinea` (AWS) y la de GCP.
 * Todas drenan con el mismo `despachar` del servidor; lo único que cambia es *cuándo* lo llaman
 * (D-111, D-112). Resolvedor y emisor son falsos: la validación SSRF corre igual que en producción.
 */
import { ColaDeEnviosEnLinea } from '../../packages/adapters-aws/src/index.js';
import {
  ColaDeEnviosMemoria,
  ColaDeEnviosProceso,
  crearMemoriaWebhooks,
} from '../../packages/adapters-local/src/index.js';
import { ColaDeEnviosEnLineaGcp } from '../../packages/adapters-gcp/src/index.js';
import { cifrarSecreto } from '../../packages/domain/src/index.js';
import type {
  ColaDeEnvios,
  Drenador,
  PedidoEnvioWebhook,
  Reloj,
  ResultadoEnvioWebhook,
} from '../../packages/ports/src/index.js';
import { despachar } from '../../server/src/webhooks/despachador.js';
import { afterEach, describe, expect, it, vi } from 'vitest';

const MUNI_A = 'd0000000-0000-4000-8000-000000000001';
const MUNI_B = 'e0000000-0000-4000-8000-000000000001';
const CLAVE_CIFRADO = new Uint8Array(32).fill(5);
const PRESUPUESTO_MS = 10_000;
const T0 = Date.parse('2026-12-19T15:00:00Z');

interface Instancia {
  readonly cola: ColaDeEnvios;
  /** Para las colas con bucle propio. */
  readonly detener?: () => Promise<void>;
}

interface Fabrica {
  readonly nombre: string;
  readonly crear: (
    drenador: Drenador,
    reloj: Reloj,
    proximo: () => Promise<Date | null>,
  ) => Instancia;
}

const fabricas: Fabrica[] = [
  {
    nombre: 'ColaDeEnviosMemoria',
    crear: (drenador, reloj) => ({
      cola: new ColaDeEnviosMemoria(drenador, { reloj, presupuestoMs: PRESUPUESTO_MS }),
    }),
  },
  {
    nombre: 'ColaDeEnviosProceso (Docker)',
    crear: (drenador, reloj, proximoIntentoEn) => {
      const cola = new ColaDeEnviosProceso({
        drenador,
        proximoIntentoEn,
        presupuestoMs: PRESUPUESTO_MS,
        reloj,
      });
      return { cola, detener: () => cola.detener() };
    },
  },
  {
    nombre: 'ColaDeEnviosEnLinea (AWS)',
    crear: (drenador, reloj) => ({
      cola: new ColaDeEnviosEnLinea({ drenador, timeoutEnvioSeg: PRESUPUESTO_MS / 1000, reloj }),
    }),
  },
  {
    nombre: 'ColaDeEnviosEnLineaGcp (Cloud Run)',
    crear: (drenador, reloj) => ({
      cola: new ColaDeEnviosEnLineaGcp({ drenador, timeoutEnvioSeg: PRESUPUESTO_MS / 1000, reloj }),
    }),
  },
];

const URL_A1 = 'https://a1.receptor.example/hook';
const URL_A2 = 'https://a2.receptor.example/hook';
const URL_B1 = 'https://b1.receptor.example/hook';
const IPS: Record<string, string> = {
  'a1.receptor.example': '93.184.216.34',
  'a2.receptor.example': '93.184.216.35',
  'b1.receptor.example': '93.184.216.36',
};

async function armar(fabrica: Fabrica, respuestas: Record<string, ResultadoEnvioWebhook[]> = {}) {
  let ahora = T0;
  const reloj: Reloj = { ahora: () => new Date(ahora) };
  const m = crearMemoriaWebhooks({ reloj });
  const claveA = await m.claves.crear({
    municipalidadId: MUNI_A,
    nombre: 'A',
    prefijo: 'AAAAAAAA',
    hashHex: 'aa'.repeat(32),
    alcances: ['webhooks:suscribir'],
    creadaPor: 'contrato',
    creadaEn: reloj.ahora(),
  });
  const claveB = await m.claves.crear({
    municipalidadId: MUNI_B,
    nombre: 'B',
    prefijo: 'BBBBBBBB',
    hashHex: 'bb'.repeat(32),
    alcances: ['webhooks:suscribir'],
    creadaPor: 'contrato',
    creadaEn: reloj.ahora(),
  });
  for (const [id, muni, clave, url] of [
    ['sus-a1', MUNI_A, claveA.id, URL_A1],
    ['sus-a2', MUNI_A, claveA.id, URL_A2],
    ['sus-b1', MUNI_B, claveB.id, URL_B1],
  ] as const) {
    await m.webhooks.crearSuscripcion({
      id,
      municipalidadId: muni,
      claveId: clave,
      url,
      tipos: ['captura.aprobada'],
      secretoCifrado: await cifrarSecreto(CLAVE_CIFRADO, id, `whsec_${id}`),
      creadaEn: reloj.ahora(),
    });
  }

  const enviados: { host: string; pedido: PedidoEnvioWebhook }[] = [];
  const cola: { actual?: Instancia } = {};
  const drenador: Drenador = (pedido) =>
    despachar(
      {
        webhooks: m.webhooks,
        dns: { resolver: async (host) => [IPS[host] ?? '10.0.0.1'] },
        emisor: {
          enviar: async (p) => {
            enviados.push({ host: p.host, pedido: p });
            return respuestas[p.host]?.shift() ?? { codigo: 200 };
          },
        },
        claveCifrado: CLAVE_CIFRADO,
        reloj,
        azar: () => 0.5,
        auditar: async () => undefined,
        parametros: { timeoutEnvioSeg: 10, reintentosMaxHoras: 24, conservacionAuditoriaAnios: 5 },
      },
      pedido,
    );
  cola.actual = fabrica.crear(drenador, reloj, () => m.webhooks.proximoIntentoEn());
  return {
    ...m,
    cola: cola.actual.cola,
    detener: cola.actual.detener,
    enviados,
    avanzar: (s: number) => void (ahora += s * 1000),
    reloj,
    evento: (muni: string, clave: string) =>
      m.almacen.agregarEvento(muni, 'captura.aprobada', clave, { id: clave, schema_version: 1 }),
  };
}

for (const fabrica of fabricas) {
  describe(`ColaDeEnvios: ${fabrica.nombre}`, () => {
    let detener: (() => Promise<void>) | undefined;
    afterEach(async () => {
      await detener?.();
      detener = undefined;
    });

    it('FR-009: un evento → un envío entregado por cada receptor suscrito', async () => {
      const w = await armar(fabrica);
      detener = w.detener;
      const e = w.evento(MUNI_A, 'captura:c1:aprobada');
      await w.cola.avisar([e.id]);
      await vi.waitFor(() =>
        expect(w.webhooks.enviosDe(e.id).map((x) => x.estado)).toEqual(['entregado', 'entregado']),
      );
      expect(w.enviados.map((x) => x.host).sort()).toEqual([
        'a1.receptor.example',
        'a2.receptor.example',
      ]);
      expect(w.enviados.every((x) => x.pedido.encabezados['ObraVecina-Evento-Id'] === e.id)).toBe(
        true,
      );
    });

    it('FR-008: ningún envío a una suscripción de otra municipalidad', async () => {
      const w = await armar(fabrica);
      detener = w.detener;
      const deB = w.evento(MUNI_B, 'captura:b1:aprobada');
      await w.cola.avisar([deB.id]);
      await vi.waitFor(() => expect(w.webhooks.enviosDe(deB.id)).toHaveLength(1));
      await vi.waitFor(() => expect(w.webhooks.enviosDe(deB.id)[0]?.estado).toBe('entregado'));
      expect(w.enviados.map((x) => x.host)).toEqual(['b1.receptor.example']);
      expect(w.enviados.map((x) => x.host)).not.toContain('a1.receptor.example');
      expect(w.enviados.map((x) => x.host)).not.toContain('a2.receptor.example');
    });

    it('FR-011: el reintento llega con la misma Idempotency-Key y el mismo evento', async () => {
      const w = await armar(fabrica, {
        'a1.receptor.example': [{ codigo: 503 }],
        'a2.receptor.example': [{ codigo: 200 }],
      });
      detener = w.detener;
      const e = w.evento(MUNI_A, 'captura:c2:aprobada');
      await w.cola.avisar([e.id]);
      await vi.waitFor(() =>
        expect(
          w.webhooks
            .enviosDe(e.id)
            .map((x) => x.estado)
            .sort(),
        ).toEqual(['entregado', 'pendiente']),
      );
      // Antes de que venza la espera, drenar no reenvía; pasada la espera, sí.
      expect(await w.cola.drenar(w.reloj.ahora())).toBe(0);
      w.avanzar(3600);
      expect(await w.cola.drenar(w.reloj.ahora())).toBe(1);
      const deA1 = w.enviados.filter((x) => x.host === 'a1.receptor.example');
      expect(deA1).toHaveLength(2);
      expect(deA1.map((x) => x.pedido.encabezados['Idempotency-Key'])).toEqual([
        'captura:c2:aprobada',
        'captura:c2:aprobada',
      ]);
      expect(deA1.map((x) => x.pedido.encabezados['ObraVecina-Evento-Id'])).toEqual([e.id, e.id]);
      expect(w.webhooks.enviosDe(e.id).map((x) => x.estado)).toEqual(['entregado', 'entregado']);
    });

    it('drenar es idempotente: repetirlo no vuelve a enviar lo ya entregado', async () => {
      const w = await armar(fabrica);
      detener = w.detener;
      const e = w.evento(MUNI_A, 'captura:c3:aprobada');
      await w.cola.avisar([e.id]);
      await vi.waitFor(() =>
        expect(w.webhooks.enviosDe(e.id).every((x) => x.estado === 'entregado')).toBe(true),
      );
      const antes = w.enviados.length;
      expect(await w.cola.drenar(w.reloj.ahora())).toBe(0);
      expect(await w.cola.drenar(w.reloj.ahora())).toBe(0);
      expect(w.enviados).toHaveLength(antes);
    });

    it('drenar (cron) entrega lo que quedó pendiente aunque nadie haya avisado', async () => {
      const w = await armar(fabrica);
      detener = w.detener;
      const e = w.evento(MUNI_A, 'captura:c4:aprobada');
      // El Proceso ya drenó al arrancar, antes de que existiera el evento; el cron lo recoge.
      await w.cola.drenar(w.reloj.ahora());
      await vi.waitFor(() =>
        expect(w.webhooks.enviosDe(e.id).map((x) => x.estado)).toEqual(['entregado', 'entregado']),
      );
    });
  });
}
