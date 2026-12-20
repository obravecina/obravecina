/**
 * Batería de contrato de los puertos de la 008 (FR-019, SC-002; tasks.md T050): una sola serie de
 * comportamientos para `RepositorioClavesApi`, `RepositorioObrasApi` y `RepositorioWebhooks`, que
 * corre contra:
 *  - memoria, siempre (`pnpm test`);
 *  - PostgREST, si hay `OBRAVECINA_POSTGREST_URL` y `PGRST_JWT_SECRET` (`pnpm test:docker`);
 *  - Amplify local, si `OBRAVECINA_CONTRATO_AWS=1` (stack de `aws amplifygen3 local run`).
 * Los datos son de prueba y únicos por corrida (CUI, prefijos y claves al azar), así que se puede
 * repetir sobre la misma base. Las municipalidades son las dos de las semillas.
 */
import {
  ContadorLimitesAmplify,
  RepositorioClavesApiAmplify,
  RepositorioObrasApiAmplify,
  RepositorioWebhooksAmplify,
  crearClienteServicio,
} from '../../packages/adapters-aws/src/index.js';
import {
  ContadorLimitesPostgrest,
  RepositorioClavesApiPostgrest,
  RepositorioObrasApiPostgrest,
  RepositorioWebhooksPostgrest,
  crearMemoriaWebhooks,
  jwtServicio,
  opcionesPostgrestDesdeEntorno,
} from '../../packages/adapters-local/src/index.js';
import {
  cifrarSecreto,
  generarClaveCliente,
  hashClave,
  prefijoClave,
} from '../../packages/domain/src/index.js';
import type {
  ContadorLimites,
  RepositorioClavesApi,
  RepositorioObrasApi,
  RepositorioWebhooks,
  TipoEventoSalida,
} from '../../packages/ports/src/index.js';
import { afterEach, describe, expect, it } from 'vitest';

const MUNI_A = 'd0000000-0000-4000-8000-000000000001';
const MUNI_B = 'e0000000-0000-4000-8000-000000000001';
const CLAVE_CIFRADO = new Uint8Array(32).fill(9);

const aHex = (b: Uint8Array): string =>
  Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
const OBRA = {
  nombre: 'Obra de contrato 008',
  descripcion: 'Prueba de contrato.',
  ejecutor: 'Constructora Demo S.A.',
  monto: { valor: 1000, moneda: 'PEN' },
  plazo: { inicio: '2026-01-15', fin: '2026-12-31' },
  avance_pct: 10,
  area: {
    type: 'Polygon',
    coordinates: [
      [
        [-77.05, -12.05],
        [-77.04, -12.05],
        [-77.04, -12.04],
        [-77.05, -12.04],
        [-77.05, -12.05],
      ],
    ],
  },
  estado: 'activa',
};

interface Contexto008 {
  readonly claves: RepositorioClavesApi;
  readonly obras: RepositorioObrasApi;
  readonly webhooks: RepositorioWebhooks;
  readonly contador?: ContadorLimites;
  /** Escribe un evento ya confirmado (lo que hacen las funciones de D-110) y devuelve su id. */
  readonly sembrarEvento: (
    municipalidadId: string,
    tipo: TipoEventoSalida,
    clave: string,
  ) => Promise<string>;
}

async function claveNueva() {
  const clave = generarClaveCliente('demo');
  return {
    clave,
    hashHex: aHex(await hashClave(clave)),
    prefijo: prefijoClave(clave) ?? '',
  };
}

function probarPuertos008(
  nombre: string,
  preparar: () => Promise<Contexto008>,
  saltar = false,
): void {
  describe.skipIf(saltar)(`Puertos 008: ${nombre}`, () => {
    const opciones = { timeout: 30_000 };

    // En una base compartida todas las pruebas usan las mismas dos municipalidades: al terminar
    // cada una se desactivan las suscripciones de sus claves, así que la siguiente solo ve las suyas.
    let actual: Contexto008 | null = null;
    const clavesCreadas: string[] = [];
    async function listo(): Promise<Contexto008> {
      actual = await preparar();
      return actual;
    }
    afterEach(async () => {
      for (const id of clavesCreadas.splice(0)) await actual?.webhooks.desactivarDeClave(id);
    });

    async function sembrarClave(
      c: Contexto008,
      municipalidadId: string,
      alcances: ('obras:escribir' | 'webhooks:suscribir')[] = [
        'obras:escribir',
        'webhooks:suscribir',
      ],
    ) {
      const k = await claveNueva();
      const fila = await c.claves.crear({
        municipalidadId,
        nombre: 'Contrato 008',
        prefijo: k.prefijo,
        hashHex: k.hashHex,
        alcances,
        creadaPor: 'contrato-008',
        creadaEn: new Date(),
      });
      clavesCreadas.push(fila.id);
      return { ...k, fila, contexto: { clave: k.clave, claveHash: k.hashHex, municipalidadId } };
    }

    describe('RepositorioClavesApi (FR-023, FR-024)', () => {
      it('crea, busca por hash y lista sin exponer la clave', opciones, async () => {
        const c = await listo();
        const k = await sembrarClave(c, MUNI_A);
        const buscada = await c.claves.buscarPorHash(k.hashHex);
        expect(buscada).toMatchObject({
          id: k.fila.id,
          municipalidadId: MUNI_A,
          estado: 'activa',
          alcances: ['obras:escribir', 'webhooks:suscribir'],
        });
        expect(JSON.stringify(buscada)).not.toContain(k.clave);
        expect((await c.claves.listar(MUNI_A)).some((x) => x.id === k.fila.id)).toBe(true);
        expect((await c.claves.listar(MUNI_B)).some((x) => x.id === k.fila.id)).toBe(false);
        expect(await c.claves.buscarPorHash('00'.repeat(32))).toBeNull();
      });

      it(
        'revoca una vez y solo la municipalidad dueña; nunca vuelve a activa',
        opciones,
        async () => {
          const c = await listo();
          const k = await sembrarClave(c, MUNI_A);
          expect(await c.claves.revocar(MUNI_B, k.fila.id, new Date())).toBe(false);
          expect(await c.claves.revocar(MUNI_A, k.fila.id, new Date())).toBe(true);
          expect(await c.claves.revocar(MUNI_A, k.fila.id, new Date())).toBe(false);
          expect((await c.claves.buscarPorHash(k.hashHex))?.estado).toBe('revocada');
        },
      );

      it('rota: la nueva hereda los alcances y la anterior queda revocada', opciones, async () => {
        const c = await listo();
        const vieja = await sembrarClave(c, MUNI_A, ['obras:escribir']);
        const nueva = await claveNueva();
        const creada = await c.claves.rotar(MUNI_A, vieja.fila.id, {
          nombre: 'Rotada',
          prefijo: nueva.prefijo,
          hashHex: nueva.hashHex,
          creadaPor: 'contrato-008',
          creadaEn: new Date(),
        });
        expect(creada?.alcances).toEqual(['obras:escribir']);
        expect(await c.claves.buscarPorHash(vieja.hashHex)).toMatchObject({
          estado: 'revocada',
          reemplazadaPor: creada?.id,
        });
        expect((await c.claves.buscarPorHash(nueva.hashHex))?.estado).toBe('activa');
        const otra = await claveNueva();
        expect(
          await c.claves.rotar(MUNI_A, vieja.fila.id, {
            nombre: 'x',
            prefijo: otra.prefijo,
            hashHex: otra.hashHex,
            creadaPor: 'contrato-008',
            creadaEn: new Date(),
          }),
        ).toBeNull();
        expect(await c.claves.buscarPorHash(otra.hashHex)).toBeNull();
      });

      it('marcarUso anota el último uso', opciones, async () => {
        const c = await listo();
        const k = await sembrarClave(c, MUNI_A);
        const ahora = new Date();
        await c.claves.marcarUso(k.fila.id, ahora);
        const uso = (await c.claves.buscarPorHash(k.hashHex))?.ultimoUsoEn;
        expect(uso).not.toBeNull();
        expect(Math.abs((uso?.getTime() ?? 0) - ahora.getTime())).toBeLessThan(2000);
      });
    });

    describe('RepositorioObrasApi (FR-002, FR-005, FR-008)', () => {
      it(
        'crea con la municipalidad de la clave; sin cambios no sube la versión',
        opciones,
        async () => {
          const c = await listo();
          const k = await sembrarClave(c, MUNI_A);
          const cui = `DEMO-C${Date.now()}${Math.floor(Math.random() * 1000)}`;
          expect(await c.obras.guardar(k.contexto, cui, OBRA, null)).toEqual({
            resultado: 'creada',
            version: 1,
          });
          expect(await c.obras.guardar(k.contexto, cui, OBRA, 1)).toEqual({
            resultado: 'sin_cambios',
            version: 1,
          });
          expect(await c.obras.guardar(k.contexto, cui, { ...OBRA, avance_pct: 55 }, 1)).toEqual({
            resultado: 'actualizada',
            version: 2,
          });
        },
      );

      it('If-Match distinto devuelve la versión actual y no cambia nada', opciones, async () => {
        const c = await listo();
        const k = await sembrarClave(c, MUNI_A);
        const cui = `DEMO-C${Date.now()}${Math.floor(Math.random() * 1000)}`;
        await c.obras.guardar(k.contexto, cui, OBRA, null);
        expect(await c.obras.guardar(k.contexto, cui, { ...OBRA, avance_pct: 90 }, 7)).toEqual({
          resultado: 'version_distinta',
          version: 1,
        });
        expect(await c.obras.guardar(k.contexto, cui, OBRA, 1)).toEqual({
          resultado: 'sin_cambios',
          version: 1,
        });
      });

      it('FR-008: el CUI de otra municipalidad es ajena y no se modifica', opciones, async () => {
        const c = await listo();
        const a = await sembrarClave(c, MUNI_A);
        const b = await sembrarClave(c, MUNI_B);
        const cui = `DEMO-C${Date.now()}${Math.floor(Math.random() * 1000)}`;
        await c.obras.guardar(a.contexto, cui, OBRA, null);
        expect(await c.obras.guardar(b.contexto, cui, { ...OBRA, nombre: 'Robada' }, null)).toEqual(
          {
            resultado: 'ajena',
          },
        );
        expect(await c.obras.guardar(a.contexto, cui, OBRA, null)).toEqual({
          resultado: 'sin_cambios',
          version: 1,
        });
      });

      it(
        'FR-008: una clave que declara otra municipalidad, sin alcance o revocada no escribe',
        opciones,
        async () => {
          const c = await listo();
          const a = await sembrarClave(c, MUNI_A);
          const soloWebhooks = await sembrarClave(c, MUNI_A, ['webhooks:suscribir']);
          const cui = `DEMO-C${Date.now()}${Math.floor(Math.random() * 1000)}`;
          expect(
            await c.obras.guardar({ ...a.contexto, municipalidadId: MUNI_B }, cui, OBRA, null),
          ).toEqual({ resultado: 'sin_permiso' });
          expect(await c.obras.guardar(soloWebhooks.contexto, cui, OBRA, null)).toEqual({
            resultado: 'sin_permiso',
          });
          const desconocida = await claveNueva();
          expect(
            await c.obras.guardar(
              { clave: desconocida.clave, claveHash: desconocida.hashHex, municipalidadId: MUNI_A },
              cui,
              OBRA,
              null,
            ),
          ).toEqual({ resultado: 'sin_permiso' });
          await c.claves.revocar(MUNI_A, a.fila.id, new Date());
          expect(await c.obras.guardar(a.contexto, cui, OBRA, null)).toEqual({
            resultado: 'sin_permiso',
          });
          // Ninguna de las anteriores creó la obra: la clave válida la crea como nueva.
          const b = await sembrarClave(c, MUNI_A);
          expect(await c.obras.guardar(b.contexto, cui, OBRA, null)).toMatchObject({
            resultado: 'creada',
          });
        },
      );
    });

    describe('RepositorioWebhooks (FR-009, FR-011, D-111, D-118)', () => {
      async function suscribir(c: Contexto008, municipalidadId: string, claveId: string) {
        const id = crypto.randomUUID();
        const s = await c.webhooks.crearSuscripcion({
          id,
          municipalidadId,
          claveId,
          url: 'https://receptor.example/hook',
          tipos: ['captura.aprobada'],
          secretoCifrado: await cifrarSecreto(CLAVE_CIFRADO, id, 'whsec_contrato'),
          creadaEn: new Date(),
        });
        return s;
      }
      const claveEvento = () => `contrato:${crypto.randomUUID()}:aprobada`;

      it(
        'crea la suscripción sin devolver el secreto y la lista por municipalidad',
        opciones,
        async () => {
          const c = await listo();
          const k = await sembrarClave(c, MUNI_A);
          const s = await suscribir(c, MUNI_A, k.fila.id);
          expect(s).toMatchObject({
            municipalidadId: MUNI_A,
            estado: 'activa',
            claveId: k.fila.id,
          });
          expect(s).not.toHaveProperty('secretoCifrado');
          expect(JSON.stringify(s)).not.toContain('whsec_');
          expect(
            (await c.webhooks.listarSuscripciones(MUNI_A, k.fila.id)).map((x) => x.id),
          ).toEqual([s.id]);
          expect(await c.webhooks.obtenerSuscripcion(MUNI_B, s.id)).toBeNull();
          expect((await c.webhooks.obtenerSuscripcion(MUNI_A, s.id))?.id).toBe(s.id);
        },
      );

      it(
        'FR-008: un evento solo se expande a las suscripciones de su municipalidad',
        opciones,
        async () => {
          const c = await listo();
          const a = await sembrarClave(c, MUNI_A);
          const b = await sembrarClave(c, MUNI_B);
          const sa = await suscribir(c, MUNI_A, a.fila.id);
          const sb = await suscribir(c, MUNI_B, b.fila.id);
          const evento = await c.sembrarEvento(MUNI_A, 'captura.aprobada', claveEvento());
          await c.webhooks.expandir(100);
          const tomados = await c.webhooks.tomar(100, new Date(Date.now() + 10_000), [evento]);
          expect(tomados.map((t) => t.suscripcionId)).toEqual([sa.id]);
          expect(tomados.map((t) => t.suscripcionId)).not.toContain(sb.id);
          expect(tomados[0]).toMatchObject({
            eventoId: evento,
            municipalidadId: MUNI_A,
            intentos: 0,
            url: 'https://receptor.example/hook',
            tipo: 'captura.aprobada',
          });
          expect(tomados[0]?.secretos.secretoAnteriorCifrado).toBeNull();
        },
      );

      it(
        'el arriendo impide que dos llamadas tomen el mismo envío; expandir no repite',
        opciones,
        async () => {
          const c = await listo();
          const a = await sembrarClave(c, MUNI_A);
          await suscribir(c, MUNI_A, a.fila.id);
          const evento = await c.sembrarEvento(MUNI_A, 'captura.aprobada', claveEvento());
          await c.webhooks.expandir(100);
          await c.webhooks.expandir(100);
          const lease = new Date(Date.now() + 60_000);
          expect(await c.webhooks.tomar(100, lease, [evento])).toHaveLength(1);
          expect(await c.webhooks.tomar(100, lease, [evento])).toHaveLength(0);
        },
      );

      it(
        'cerrar: un fallo reprograma (misma clave de idempotencia) y un 2xx entrega',
        opciones,
        async () => {
          const c = await listo();
          const a = await sembrarClave(c, MUNI_A);
          await suscribir(c, MUNI_A, a.fila.id);
          const clave = claveEvento();
          const evento = await c.sembrarEvento(MUNI_A, 'captura.aprobada', clave);
          await c.webhooks.expandir(100);
          const [envio] = await c.webhooks.tomar(100, new Date(Date.now() + 60_000), [evento]);
          expect(envio).toBeDefined();
          const casiYa = new Date(Date.now() + 200);
          expect(
            await c.webhooks.cerrar(def(envio).id, {
              entregado: false,
              codigo: 503,
              motivo: 'http_503',
              proximo: casiYa,
            }),
          ).toBe('pendiente');
          await new Promise((ok) => setTimeout(ok, 400));
          const [otra] = await c.webhooks.tomar(100, new Date(Date.now() + 60_000), [evento]);
          expect(otra).toMatchObject({ id: def(envio).id, intentos: 1, claveIdempotencia: clave });
          expect(
            await c.webhooks.cerrar(def(envio).id, {
              entregado: true,
              codigo: 200,
              motivo: null,
              proximo: new Date(),
            }),
          ).toBe('entregado');
          // Ya entregado: no se puede cerrar de nuevo ni se vuelve a tomar.
          expect(
            await c.webhooks.cerrar(def(envio).id, {
              entregado: true,
              codigo: 200,
              motivo: null,
              proximo: new Date(),
            }),
          ).toBeNull();
          expect(await c.webhooks.tomar(100, new Date(Date.now() + 60_000), [evento])).toHaveLength(
            0,
          );
        },
      );

      it(
        'desactivar una suscripción pasa sus pendientes a fallido; reintentar solo para la dueña',
        opciones,
        async () => {
          const c = await listo();
          const a = await sembrarClave(c, MUNI_A);
          const s = await suscribir(c, MUNI_A, a.fila.id);
          const evento = await c.sembrarEvento(MUNI_A, 'captura.aprobada', claveEvento());
          await c.webhooks.expandir(100);
          expect(await c.webhooks.desactivarSuscripcion(MUNI_B, s.id)).toBe(false);
          expect(await c.webhooks.desactivarSuscripcion(MUNI_A, s.id)).toBe(true);
          expect(await c.webhooks.desactivarSuscripcion(MUNI_A, s.id)).toBe(false);
          const fallidos = await c.webhooks.fallidos(MUNI_A, 200);
          const envio = fallidos.find((f) => f.eventoId === evento);
          expect(envio).toMatchObject({
            suscripcionId: s.id,
            ultimoMotivo: 'suscripcion_desactivada',
          });
          expect((await c.webhooks.fallidos(MUNI_B, 200)).some((f) => f.eventoId === evento)).toBe(
            false,
          );
          expect(await c.webhooks.reintentar(MUNI_B, def(envio).id, new Date())).toBe(false);
          expect(await c.webhooks.reintentar(MUNI_A, def(envio).id, new Date())).toBe(true);
          expect((await c.webhooks.fallidos(MUNI_A, 200)).some((f) => f.eventoId === evento)).toBe(
            false,
          );
        },
      );

      it(
        'rotar el secreto deja el vigente como anterior hasta la hora indicada',
        opciones,
        async () => {
          const c = await listo();
          const a = await sembrarClave(c, MUNI_A);
          const s = await suscribir(c, MUNI_A, a.fila.id);
          const nuevo = await cifrarSecreto(CLAVE_CIFRADO, s.id, 'whsec_nuevo');
          const hasta = new Date(Date.now() + 3_600_000);
          expect(await c.webhooks.rotarSecreto(MUNI_B, s.id, nuevo, hasta)).toBe(false);
          expect(await c.webhooks.rotarSecreto(MUNI_A, s.id, nuevo, hasta)).toBe(true);
          expect(
            Math.abs(
              ((
                await c.webhooks.obtenerSuscripcion(MUNI_A, s.id)
              )?.secretoAnteriorHasta?.getTime() ?? 0) - hasta.getTime(),
            ),
          ).toBeLessThan(1000);
          const evento = await c.sembrarEvento(MUNI_A, 'captura.aprobada', claveEvento());
          await c.webhooks.expandir(100);
          const [t] = await c.webhooks.tomar(100, new Date(Date.now() + 60_000), [evento]);
          expect(t?.secretos.secretoCifrado).toBe(nuevo);
          expect(t?.secretos.secretoAnteriorCifrado).toBeTruthy();
          expect(t?.secretos.secretoAnteriorCifrado).not.toBe(nuevo);
        },
      );

      it(
        'revocar una clave y desactivarDeClave dejan sin envíos nuevos a sus suscripciones',
        opciones,
        async () => {
          const c = await listo();
          const a = await sembrarClave(c, MUNI_A);
          const s = await suscribir(c, MUNI_A, a.fila.id);
          expect(await c.webhooks.desactivarDeClave(a.fila.id)).toBe(1);
          expect((await c.webhooks.obtenerSuscripcion(MUNI_A, s.id))?.estado).toBe('desactivada');
          const evento = await c.sembrarEvento(MUNI_A, 'captura.aprobada', claveEvento());
          await c.webhooks.expandir(100);
          expect(await c.webhooks.tomar(100, new Date(Date.now() + 60_000), [evento])).toHaveLength(
            0,
          );
        },
      );
    });

    describe('ContadorLimites (FR-017)', () => {
      it('suma por sujeto y ventana', opciones, async () => {
        const c = await listo();
        if (!c.contador) return;
        const sujeto = aHex(crypto.getRandomValues(new Uint8Array(16)));
        const ventana = new Date(Math.floor(Date.now() / 60_000) * 60_000);
        expect(await c.contador.contar(sujeto, ventana)).toBe(1);
        expect(await c.contador.contar(sujeto, ventana)).toBe(2);
        expect(await c.contador.contar(sujeto, new Date(ventana.getTime() + 60_000))).toBe(1);
      });
    });
  });
}

// --- memoria: siempre ---------------------------------------------------------------------

probarPuertos008('memoria', async () => {
  const m = crearMemoriaWebhooks();
  return {
    claves: m.claves,
    obras: m.obras,
    webhooks: m.webhooks,
    contador: m.contadores,
    sembrarEvento: async (municipalidadId, tipo, clave) =>
      m.almacen.agregarEvento(municipalidadId, tipo, clave, { schema_version: 1 }).id,
  };
});

// --- PostgREST: pnpm test:docker ------------------------------------------------------------

const conPostgrest = Boolean(
  process.env['OBRAVECINA_POSTGREST_URL'] && process.env['PGRST_JWT_SECRET'],
);

probarPuertos008(
  'PostgREST (Docker)',
  async () => {
    const o = opcionesPostgrestDesdeEntorno();
    return {
      claves: new RepositorioClavesApiPostgrest(o),
      obras: new RepositorioObrasApiPostgrest(o),
      webhooks: new RepositorioWebhooksPostgrest(o),
      contador: new ContadorLimitesPostgrest(o),
      sembrarEvento: async (municipalidadId, tipo, clave) => {
        const r = await fetch(`${o.url}/eventos_salida?select=id`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${jwtServicio(o.secretoJwt)}`,
            'Content-Type': 'application/json',
            Prefer: 'return=representation',
          },
          body: JSON.stringify({
            municipalidad_id: municipalidadId,
            tipo,
            clave_idempotencia: clave,
            cuerpo: { schema_version: 1 },
          }),
        });
        const filas = (await r.json()) as { id: string }[];
        if (!r.ok || !filas[0]) throw new Error(`No se pudo sembrar el evento (${r.status})`);
        return filas[0].id;
      },
    };
  },
  !conPostgrest,
);

// --- Amplify local: a mano --------------------------------------------------------------------

const conAmplify = process.env['OBRAVECINA_CONTRATO_AWS'] === '1';
const base = process.env['AMPLIFY_BACKEND_URL'] ?? 'http://localhost:3001';
const clavePublicable = process.env['AMPLIFY_BACKEND_PUBLISHABLE_KEY'] ?? 'hpk_v1.local';

probarPuertos008(
  'Amplify local (stack de aws amplifygen3 local)',
  async () => {
    const o = { urlBackend: base, clavePublicable };
    const servicio = crearClienteServicio(o);
    return {
      claves: new RepositorioClavesApiAmplify(o),
      obras: new RepositorioObrasApiAmplify(o),
      webhooks: new RepositorioWebhooksAmplify(o),
      contador: new ContadorLimitesAmplify(o),
      sembrarEvento: async (municipalidadId, tipo, clave) => {
        const { data, error } = await servicio
          .from('eventos_salida')
          .insert({
            municipalidad_id: municipalidadId,
            tipo,
            clave_idempotencia: clave,
            cuerpo: { schema_version: 1 },
          })
          .select('id')
          .single<{ id: string }>();
        if (error || !data) throw new Error(`No se pudo sembrar el evento (${error?.code})`);
        return data.id;
      },
    };
  },
  !conAmplify,
);

/** Falla la prueba con un mensaje claro si falta el valor (en lugar de `!`). */
function def<T>(valor: T | null | undefined): T {
  if (valor === null || valor === undefined)
    throw new Error('Falta un valor que la prueba esperaba');
  return valor;
}
