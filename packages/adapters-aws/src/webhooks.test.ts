import { describe, expect, it } from 'vitest';
import type { OpcionesBackendAmplify } from './backend.js';
import {
  ContadorLimitesAmplify,
  RepositorioCargasCsvAmplify,
  RepositorioClavesApiAmplify,
  RepositorioEventosHechosAmplify,
  RepositorioWebhooksAmplify,
} from './webhooks.js';

/**
 * Pruebas sin red de T049: un `fetch` falso hace de Data API. Los repositorios son el espejo de
 * los de PostgREST; aquí se comprueba lo que cambia: el cliente, el `rpc` y los `bytea`.
 */

interface Pedido {
  readonly metodo: string;
  readonly url: URL;
  readonly cabeceras: Headers;
  readonly cuerpo: unknown;
}
type Respuesta = { estado: number; cuerpo?: unknown };

function transporteFalso(responder: (p: Pedido) => Respuesta) {
  const pedidos: Pedido[] = [];
  const transporte = async (entrada: string | URL | Request, init?: RequestInit) => {
    const r = new Request(entrada, init);
    const texto = await r.text();
    if (new URL(r.url).pathname.startsWith('/auth/')) {
      return new Response('null', { status: 200, headers: { 'content-type': 'application/json' } });
    }
    const p: Pedido = {
      metodo: r.method,
      url: new URL(r.url),
      cabeceras: r.headers,
      cuerpo: texto ? JSON.parse(texto) : undefined,
    };
    pedidos.push(p);
    const { estado, cuerpo } = responder(p);
    const objeto = r.headers.get('accept')?.includes('vnd.pgrst.object');
    const salida = objeto && Array.isArray(cuerpo) ? cuerpo[0] : cuerpo;
    return new Response(salida === undefined ? null : JSON.stringify(salida), {
      status: estado,
      headers: { 'content-type': 'application/json' },
    });
  };
  const opciones: OpcionesBackendAmplify = {
    urlBackend: 'http://localhost:3001',
    clavePublicable: 'hpk_v1.local',
    fetch: transporte as typeof fetch,
  };
  return { opciones, pedidos };
}

const MUNI = '00000000-0000-4000-8000-0000000000a1';
const fila = {
  id: 'k1',
  municipalidad_id: MUNI,
  nombre: 'Sistema',
  prefijo: 'AAAAAAAA',
  hash: `\\x${'ab'.repeat(32)}`,
  alcances: ['obras:escribir'],
  estado: 'activa',
  creada_por: 'func-1',
  creada_en: '2026-12-19T15:00:00Z',
  revocada_en: null,
  reemplazada_por: null,
  ultimo_uso_en: null,
};

describe('RepositorioClavesApiAmplify (FR-023)', () => {
  it('guarda el hash como bytea, lo devuelve en hexadecimal y nunca recibe la clave', async () => {
    const { opciones, pedidos } = transporteFalso(() => ({ estado: 201, cuerpo: [fila] }));
    const k = await new RepositorioClavesApiAmplify(opciones).crear({
      municipalidadId: MUNI,
      nombre: 'Sistema',
      prefijo: 'AAAAAAAA',
      hashHex: 'ab'.repeat(32),
      alcances: ['obras:escribir'],
      creadaPor: 'func-1',
      creadaEn: new Date('2026-12-19T15:00:00Z'),
    });
    expect(k.hashHex).toBe('ab'.repeat(32));
    expect((pedidos[0]?.cuerpo as { hash: string }).hash).toBe(`\\x${'ab'.repeat(32)}`);
    expect(JSON.stringify(pedidos[0]?.cuerpo)).not.toContain('ovk_');
  });

  it('revocar cuenta solo una fila activa de esa municipalidad', async () => {
    const { opciones, pedidos } = transporteFalso(() => ({ estado: 200, cuerpo: [] }));
    expect(await new RepositorioClavesApiAmplify(opciones).revocar(MUNI, 'k1', new Date())).toBe(
      false,
    );
    expect(pedidos[0]?.url.searchParams.get('estado')).toBe('eq.activa');
    expect(pedidos[0]?.url.searchParams.get('municipalidad_id')).toBe(`eq.${MUNI}`);
  });

  it('rotar: si pierde la carrera, revoca la nueva y devuelve null', async () => {
    let parches = 0;
    const { opciones } = transporteFalso((p) => {
      if (p.metodo === 'GET') return { estado: 200, cuerpo: [fila] };
      if (p.metodo === 'POST') return { estado: 201, cuerpo: [{ ...fila, id: 'k2' }] };
      parches += 1;
      return { estado: 200, cuerpo: parches === 1 ? [] : [{ id: 'k2' }] };
    });
    const r = await new RepositorioClavesApiAmplify(opciones).rotar(MUNI, 'k1', {
      nombre: 'n',
      prefijo: 'BBBBBBBB',
      hashHex: 'cd'.repeat(32),
      creadaPor: 'func-1',
      creadaEn: new Date(),
    });
    expect(r).toBeNull();
    expect(parches).toBe(2);
  });
});

describe('RepositorioWebhooksAmplify (D-111, D-112)', () => {
  it('guarda el secreto cifrado como bytea y no lo devuelve', async () => {
    const { opciones, pedidos } = transporteFalso(() => ({
      estado: 201,
      cuerpo: [
        {
          id: 's1',
          municipalidad_id: MUNI,
          clave_id: 'k1',
          url: 'https://receptor.example/hook',
          tipos: ['captura.aprobada'],
          estado: 'activa',
          creada_en: '2026-12-19T15:00:00Z',
          actualizada_en: '2026-12-19T15:00:00Z',
          secreto_anterior_hasta: null,
        },
      ],
    }));
    const s = await new RepositorioWebhooksAmplify(opciones).crearSuscripcion({
      id: 's1',
      municipalidadId: MUNI,
      claveId: 'k1',
      url: 'https://receptor.example/hook',
      tipos: ['captura.aprobada'],
      secretoCifrado: 'v1.nonce.texto',
      creadaEn: new Date('2026-12-19T15:00:00Z'),
    });
    expect(s).not.toHaveProperty('secretoCifrado');
    expect((pedidos[0]?.cuerpo as { secreto_cifrado: string }).secreto_cifrado).toBe(
      `\\x${Buffer.from('v1.nonce.texto').toString('hex')}`,
    );
    expect(pedidos[0]?.url.searchParams.get('select')).not.toContain('secreto_cifrado');
  });

  it('tomar arrienda con tomar_envios, une evento y suscripción y devuelve lo ajeno al arriendo', async () => {
    const { opciones, pedidos } = transporteFalso((p) => {
      if (p.url.pathname === '/rest/rpc/tomar_envios')
        return {
          estado: 200,
          cuerpo: [
            { id: 'v1', evento_id: 'e1' },
            { id: 'v2', evento_id: 'e2' },
          ],
        };
      if (p.metodo === 'PATCH') return { estado: 204 };
      return {
        estado: 200,
        cuerpo: [
          {
            id: 'v1',
            evento_id: 'e1',
            suscripcion_id: 's1',
            municipalidad_id: MUNI,
            intentos: 2,
            creado_en: '2026-12-19T15:00:00Z',
            eventos_salida: {
              tipo: 'captura.aprobada',
              clave_idempotencia: 'captura:1:aprobada',
              cuerpo: { id: 'e1' },
            },
            suscripciones_webhook: {
              url: 'https://receptor.example/hook',
              secreto_cifrado: `\\x${Buffer.from('v1.a.b').toString('hex')}`,
              secreto_anterior_cifrado: null,
              secreto_anterior_hasta: null,
            },
          },
        ],
      };
    });
    const hasta = new Date('2026-12-19T15:00:10Z');
    const [e] = await new RepositorioWebhooksAmplify(opciones).tomar(5, hasta, ['e1']);
    expect(e).toMatchObject({
      id: 'v1',
      intentos: 2,
      claveIdempotencia: 'captura:1:aprobada',
      secretos: { secretoCifrado: 'v1.a.b', secretoAnteriorCifrado: null },
    });
    expect(pedidos[0]?.cuerpo).toEqual({ p_limite: 5, p_hasta: hasta.toISOString() });
    const libera = pedidos.find((p) => p.metodo === 'PATCH');
    expect(libera?.url.searchParams.get('id')).toBe('in.(v2)');
    expect(libera?.cuerpo).toEqual({ bloqueado_hasta: null });
  });

  it('cerrar devuelve el estado de la base y null si ya no estaba pendiente', async () => {
    let cuerpo: unknown = 'pendiente';
    const { opciones, pedidos } = transporteFalso(() => ({ estado: 200, cuerpo }));
    const repo = new RepositorioWebhooksAmplify(opciones);
    const proximo = new Date('2026-12-19T15:01:00Z');
    expect(
      await repo.cerrar('v1', { entregado: false, codigo: 503, motivo: 'http_503', proximo }),
    ).toBe('pendiente');
    expect(pedidos[0]?.cuerpo).toEqual({
      p_id: 'v1',
      p_entregado: false,
      p_codigo: 503,
      p_motivo: 'http_503',
      p_proximo: proximo.toISOString(),
    });
    cuerpo = null;
    expect(
      await repo.cerrar('v1', { entregado: true, codigo: 200, motivo: null, proximo }),
    ).toBeNull();
  });
});

describe('Cargas CSV, contador y hechos con evento (D-110, D-125)', () => {
  it('guardarLote exige la credencial de la funcionaria y la manda como token', async () => {
    const { opciones } = transporteFalso(() => ({
      estado: 200,
      cuerpo: [{ resultado: 'creada', version: 1 }],
    }));
    const repo = new RepositorioCargasCsvAmplify(opciones);
    await expect(
      repo.guardarLote({ funcionarioId: 'func-1' }, MUNI, [{ cui: 'DEMO-1', datos: {} }]),
    ).rejects.toMatchObject({ codigo: '401' });
  });

  it('terminar borra el contenido y solo actúa sobre una carga que sigue procesando', async () => {
    const { opciones, pedidos } = transporteFalso(() => ({ estado: 200, cuerpo: [{ id: 'c1' }] }));
    expect(
      await new RepositorioCargasCsvAmplify(opciones).terminar(MUNI, 'c1', 'terminada', new Date()),
    ).toBe(true);
    expect(pedidos[0]?.url.searchParams.get('estado')).toBe('eq.procesando');
    expect(pedidos[0]?.cuerpo).toMatchObject({ estado: 'terminada', contenido: null });
  });

  it('el contador manda el sujeto como bytea y devuelve la cuenta', async () => {
    const { opciones, pedidos } = transporteFalso(() => ({ estado: 200, cuerpo: 4 }));
    expect(await new ContadorLimitesAmplify(opciones).contar('ab'.repeat(16), new Date())).toBe(4);
    expect(pedidos[0]?.cuerpo).toMatchObject({ p_sujeto: `\\x${'ab'.repeat(16)}` });
  });

  it('aprobar captura y guardar punto exigen la credencial de la funcionaria', async () => {
    const { opciones, pedidos } = transporteFalso(() => ({ estado: 200, cuerpo: true }));
    const repo = new RepositorioEventosHechosAmplify(opciones);
    await expect(
      repo.aprobarCapturaConEvento(
        { funcionarioId: 'func-1' },
        { id: 'c1', objeto: 'fotos/c1.jpg', moderadaEn: new Date() },
        { municipalidadId: MUNI, clave: 'captura:c1:aprobada', cuerpo: {} },
      ),
    ).rejects.toMatchObject({ codigo: '401' });
    expect(pedidos).toHaveLength(0);
  });
});
