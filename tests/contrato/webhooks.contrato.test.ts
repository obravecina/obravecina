import { readFileSync } from 'node:fs';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormatsModulo from 'ajv-formats';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { crearMemoriaWebhooks } from '../../packages/adapters-local/src/index.js';
import { cifrarSecreto, cuerpoEvento, type TipoEvento } from '../../packages/domain/src/index.js';
import type { PedidoEnvioWebhook, Reloj } from '../../packages/ports/src/index.js';
import { EmisorHttp } from '../../server/src/webhooks/emisor-http.js';
import { despachar } from '../../server/src/webhooks/despachador.js';
import { crearReceptorPrueba, NOMBRE_RECEPTOR, type ReceptorPrueba } from './receptor-prueba.js';

/**
 * 008 US3 (T081; FR-009, FR-010, FR-011, SC-002): los cinco eventos de punta a punta contra un
 * receptor HTTPS local. El resolvedor es falso y devuelve una IP pública (la validación SSRF
 * corre igual que en producción); el puente solo cambia a dónde se conecta el emisor real.
 */
const MUNI_A = 'd0000000-0000-4000-8000-000000000001';
const MUNI_B = 'e0000000-0000-4000-8000-000000000001';
const CLAVE_CIFRADO = new Uint8Array(32).fill(7);
const T0 = Date.parse('2026-12-19T15:00:00Z');
const SECRETO = 'whsec_contrato_a';
const SECRETO_NUEVO = 'whsec_contrato_nuevo';

const esquema = JSON.parse(
  readFileSync(
    new URL('../../server/src/contrato/eventos.v1.schema.json', import.meta.url),
    'utf8',
  ),
) as object;
const addFormats =
  (addFormatsModulo as unknown as { default?: typeof addFormatsModulo }).default ??
  addFormatsModulo;
const ajv = new Ajv2020({ strict: false, allErrors: true });
addFormats(ajv);
const validar = ajv.compile(esquema);

const UUID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const PUNTO = { codigo: 'ABCD1234', nombre_publico: 'Esquina norte' };
const BASE = {
  creadoEn: '2026-12-19T15:00:00.000Z',
  cui: 'DEMO-0001',
  enlace: 'https://demo.example/api/v1/obras/DEMO-0001/resumen',
};

const CUERPOS: Record<TipoEvento, (id: string) => Record<string, unknown>> = {
  'captura.aprobada': (id) => ({
    ...cuerpoEvento('captura.aprobada', {
      ...BASE,
      id,
      punto: PUNTO,
      foto: {
        fecha: '2026-12-18T12:00:00.000Z',
        reducida: 'https://demo.example/api/v1/publica/imagenes/k-640.webp',
        completa: 'https://demo.example/api/v1/publica/imagenes/k-1600.webp',
      },
    }),
  }),
  'punto.actualizado': (id) => ({
    ...cuerpoEvento('punto.actualizado', {
      ...BASE,
      id,
      punto: PUNTO,
      cambio: 'creado',
      estado: 'activo',
    }),
  }),
  'resumen.semanal': (id) => ({
    ...cuerpoEvento('resumen.semanal', {
      ...BASE,
      id,
      semana: '2026-W50',
      desde: '2026-12-07',
      hasta: '2026-12-13',
      animo: { base: 3, promedio: 4, distribucion: [0, 0, 1, 1, 1] },
      minimoPublicar: 5,
      fotos_aprobadas: 2,
      respuestas_publicadas: 1,
    }),
  }),
  'respuesta.publicada': (id) => ({
    ...cuerpoEvento('respuesta.publicada', {
      ...BASE,
      id,
      punto: null,
      respuesta: { texto: 'Gracias por avisar.', idioma: 'es', publicada_en: BASE.creadoEn },
    }),
  }),
  'punto.sin_fotos': (id) => ({
    ...cuerpoEvento('punto.sin_fotos', {
      ...BASE,
      id,
      punto: PUNTO,
      dias_sin_fotos: 7,
      ultima_foto_en: null,
    }),
  }),
};
const TIPOS = Object.keys(CUERPOS) as TipoEvento[];

let receptor: ReceptorPrueba;
let ahora = T0;
const reloj: Reloj = { ahora: () => new Date(ahora) };

beforeEach(async () => {
  ahora = T0;
  receptor = await crearReceptorPrueba({
    secretos: [SECRETO],
    ahoraSeg: () => Math.floor(ahora / 1000),
  });
});
afterEach(async () => {
  await receptor.cerrar();
});

async function armar(fallosIniciales = 0) {
  receptor.fijarSecretos([SECRETO]);
  if (fallosIniciales > 0) {
    await receptor.cerrar();
    receptor = await crearReceptorPrueba({
      secretos: [SECRETO],
      ahoraSeg: () => Math.floor(ahora / 1000),
      fallosIniciales,
    });
  }
  const m = crearMemoriaWebhooks({ reloj });
  const clave = await m.claves.crear({
    municipalidadId: MUNI_A,
    nombre: 'A',
    prefijo: 'AAAAAAAA',
    hashHex: 'aa'.repeat(32),
    alcances: ['webhooks:suscribir'],
    creadaPor: 'contrato',
    creadaEn: reloj.ahora(),
  });
  await m.webhooks.crearSuscripcion({
    id: 'sus-a',
    municipalidadId: MUNI_A,
    claveId: clave.id,
    url: `https://${NOMBRE_RECEPTOR}/hook`,
    tipos: [...TIPOS],
    secretoCifrado: await cifrarSecreto(CLAVE_CIFRADO, 'sus-a', SECRETO),
    creadaEn: reloj.ahora(),
  });
  const emisorReal = new EmisorHttp({ ca: receptor.ca });
  const drenar = () =>
    despachar(
      {
        webhooks: m.webhooks,
        dns: { resolver: async () => ['93.184.216.34'] },
        emisor: {
          // Solo cambia a dónde se conecta; la firma, los encabezados y el TLS son los reales.
          enviar: (p: PedidoEnvioWebhook) =>
            emisorReal.enviar({ ...p, ip: '127.0.0.1', puerto: receptor.puerto }),
        },
        claveCifrado: CLAVE_CIFRADO,
        reloj,
        azar: () => 0.5,
        auditar: async () => undefined,
        parametros: { timeoutEnvioSeg: 10, reintentosMaxHoras: 24, conservacionAuditoriaAnios: 5 },
      },
      { hasta: reloj.ahora(), presupuestoMs: 30_000 },
    );
  return { m, drenar, clave };
}

describe('webhooks: contrato de punta a punta (US3)', () => {
  it('FR-009, FR-010: los 5 tipos llegan con firma válida, cuerpo válido e Idempotency-Key', async () => {
    const { m, drenar } = await armar();
    for (const [i, tipo] of TIPOS.entries()) {
      const e = m.almacen.agregarEvento(MUNI_A, tipo, `contrato:${tipo}`, CUERPOS[tipo](UUID(i)));
      expect(e.id).toBeTruthy();
    }
    const inicio = Date.now();
    await drenar();
    expect(Date.now() - inicio).toBeLessThan(60_000);

    expect(receptor.recibidos).toHaveLength(5);
    expect(receptor.recibidos.map((r) => r.tipo).sort()).toEqual([...TIPOS].sort());
    for (const r of receptor.recibidos) {
      expect(r.firmaValida).toBe(true);
      expect(r.respondido).toBe(204);
      expect(r.idempotencyKey).toMatch(/\S/);
      expect(validar(r.cuerpo), JSON.stringify(validar.errors)).toBe(true);
      expect((r.cuerpo as { id: string }).id).toBe(r.eventoId);
    }
    expect(new Set(receptor.recibidos.map((r) => r.idempotencyKey)).size).toBe(5);
  });

  it('FR-011: tras dos 500 llega el tercer intento con la misma Idempotency-Key', async () => {
    const { m, drenar } = await armar(2);
    const e = m.almacen.agregarEvento(
      MUNI_A,
      'captura.aprobada',
      'contrato:reintento',
      CUERPOS['captura.aprobada'](UUID(9)),
    );
    for (let pasada = 0; pasada < 8 && receptor.recibidos.length < 3; pasada += 1) {
      await drenar();
      ahora += 60 * 60 * 1000;
    }
    expect(receptor.recibidos.map((r) => r.respondido)).toEqual([500, 500, 204]);
    expect(new Set(receptor.recibidos.map((r) => r.idempotencyKey)).size).toBe(1);
    expect(new Set(receptor.recibidos.map((r) => r.eventoId))).toEqual(new Set([e.id]));
    expect(m.webhooks.enviosDe(e.id).map((x) => x.estado)).toEqual(['entregado']);
  });

  it('FR-007: durante la rotación el envío trae dos v1 y ambos secretos lo verifican', async () => {
    const { m, drenar } = await armar();
    const ok = await m.webhooks.rotarSecreto(
      MUNI_A,
      'sus-a',
      await cifrarSecreto(CLAVE_CIFRADO, 'sus-a', SECRETO_NUEVO),
      new Date(ahora + 24 * 60 * 60 * 1000),
    );
    expect(ok).toBe(true);
    m.almacen.agregarEvento(
      MUNI_A,
      'punto.actualizado',
      'contrato:rotacion',
      CUERPOS['punto.actualizado'](UUID(3)),
    );
    // El receptor que aún no migró solo conoce el secreto viejo: acepta la firma.
    receptor.fijarSecretos([SECRETO]);
    await drenar();
    expect(receptor.recibidos).toHaveLength(1);
    const r = receptor.recibidos[0];
    expect(r?.cantidadV1).toBe(2);
    expect(r?.firmaValida).toBe(true);

    // Y el que ya migró, solo con el nuevo, también.
    receptor.fijarSecretos([SECRETO_NUEVO]);
    m.almacen.agregarEvento(
      MUNI_A,
      'punto.actualizado',
      'contrato:rotacion2',
      CUERPOS['punto.actualizado'](UUID(4)),
    );
    await drenar();
    expect(receptor.recibidos[1]?.firmaValida).toBe(true);
  });

  it('FR-008: un evento de demo de otra municipalidad no llega a este receptor', async () => {
    const { m, drenar } = await armar();
    m.almacen.agregarEvento(
      MUNI_B,
      'captura.aprobada',
      'contrato:demo-otra',
      CUERPOS['captura.aprobada'](UUID(5)),
    );
    await drenar();
    expect(receptor.recibidos).toHaveLength(0);
  });
});
