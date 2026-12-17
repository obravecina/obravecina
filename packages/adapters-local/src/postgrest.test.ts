import { describe, expect, it } from 'vitest';
import {
  ErrorDatos,
  ProveedorClavesPostgrest,
  RepositorioCapturasPostgrest,
  RepositorioPuntosPostgrest,
  jwtServicio,
  opcionesPostgrestDesdeEntorno,
  type OpcionesPostgrest,
} from './postgrest.js';

/**
 * Pruebas sin red: un `fetch` falso hace de PostgREST. La batería contra Docker corre en
 * `docker.test.ts` (T077).
 */

interface Pedido {
  readonly metodo: string;
  readonly url: URL;
  readonly cabeceras: Headers;
  readonly cuerpo: unknown;
}

type Respuesta = { estado: number; cuerpo?: unknown; cabeceras?: Record<string, string> };

function transporteFalso(responder: (p: Pedido) => Respuesta) {
  const pedidos: Pedido[] = [];
  const transporte = async (entrada: string | URL | Request, init?: RequestInit) => {
    const r = new Request(entrada, init);
    const texto = await r.text();
    const p: Pedido = {
      metodo: r.method,
      url: new URL(r.url),
      cabeceras: r.headers,
      cuerpo: texto ? JSON.parse(texto) : undefined,
    };
    pedidos.push(p);
    const { estado, cuerpo, cabeceras } = responder(p);
    return new Response(cuerpo === undefined ? null : JSON.stringify(cuerpo), {
      status: estado,
      headers: { 'content-type': 'application/json', ...cabeceras },
    });
  };
  const opciones: OpcionesPostgrest = {
    url: 'http://127.0.0.1:3009',
    secretoJwt: 'secreto-de-prueba-de-32-caracteres!!',
    fetch: transporte as typeof fetch,
  };
  return { opciones, pedidos };
}

const captura = {
  puntoId: 'd0000000-0000-4000-8000-000000000021',
  capturadaEn: new Date('2026-12-15T15:00:00Z'),
  modoGuia: 'completa' as const,
  capturaManual: false,
  ubicacionImprecisa: false,
  idAnonimoDia: 'abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG',
  objeto: 'cuarentena/prueba.webp',
  enviadaDesdeCola: false,
  enviadaEn: new Date('2026-12-15T15:00:05Z'),
};

function filaCaptura() {
  return {
    id: 'd0000000-0000-4000-8000-000000000099',
    punto_id: captura.puntoId,
    capturada_en: captura.capturadaEn.toISOString(),
    enviada_en: captura.enviadaEn.toISOString(),
    modo_guia: 'completa',
    captura_manual: false,
    ubicacion_imprecisa: false,
    enviada_desde_cola: false,
    id_anonimo_dia: captura.idAnonimoDia,
    estado: 'reservada',
    objeto: captura.objeto,
  };
}

describe('opcionesPostgrestDesdeEntorno', () => {
  it('si falta una variable, el error la nombra sin mostrar valores', () => {
    expect(() =>
      opcionesPostgrestDesdeEntorno({ PGRST_JWT_SECRET: 'secreto-que-no-sale-nunca' }),
    ).toThrow(/OBRAVECINA_POSTGREST_URL/);
    try {
      opcionesPostgrestDesdeEntorno({ OBRAVECINA_POSTGREST_URL: 'http://secreto.example' });
    } catch (e) {
      expect((e as Error).message).toContain('PGRST_JWT_SECRET');
      expect((e as Error).message).not.toContain('secreto');
    }
  });
});

describe('jwtServicio', () => {
  it('firma un JWT de service_role', () => {
    const token = jwtServicio('secreto-de-prueba-de-32-caracteres!!', 1_700_000_000);
    const [, carga] = token.split('.');
    const json = JSON.parse(Buffer.from(carga ?? '', 'base64url').toString()) as {
      role: string;
      exp: number;
    };
    expect(json.role).toBe('service_role');
    expect(json.exp).toBe(1_700_000_000 + 3600);
  });
});

describe('RepositorioPuntosPostgrest', () => {
  it('pide el punto por código con el JWT de servicio', async () => {
    const { opciones, pedidos } = transporteFalso(() => ({
      estado: 200,
      cuerpo: [
        {
          id: captura.puntoId,
          obra_id: 'd0000000-0000-4000-8000-000000000011',
          codigo: 'K7MPQ2RX',
          nombre_publico: 'Entrada principal del parque',
          lat: '-12.100000',
          lng: '-77.030000',
          radio_m: 25,
          rumbo_ref: 45,
          inclinacion_ref: 0,
          estado: 'activo',
          foto_referencia_id: null,
        },
      ],
    }));
    const punto = await new RepositorioPuntosPostgrest(opciones).porCodigo('K7MPQ2RX');
    expect(punto?.lat).toBe(-12.1);
    expect(pedidos[0]?.cabeceras.get('authorization')).toMatch(/^Bearer /);
    expect(pedidos[0]?.url.searchParams.get('codigo')).toBe('eq.K7MPQ2RX');
  });
});

describe('RepositorioCapturasPostgrest', () => {
  it('FR-004: la fila que se inserta no lleva ninguna ubicación del vecino', async () => {
    const { opciones, pedidos } = transporteFalso(() => ({ estado: 201, cuerpo: [filaCaptura()] }));
    const r = await new RepositorioCapturasPostgrest(opciones).reservar(captura);
    expect(r.ok && r.captura.capturadaEn.getTime()).toBe(captura.capturadaEn.getTime());
    expect(Object.keys(pedidos[0]?.cuerpo as object).sort()).toEqual([
      'captura_manual',
      'capturada_en',
      'enviada_desde_cola',
      'enviada_en',
      'estado',
      'id_anonimo_dia',
      'modo_guia',
      'objeto',
      'punto_id',
      'ubicacion_imprecisa',
    ]);
  });

  it('FR-017: una violación de unicidad da ya_capturado_hoy', async () => {
    const { opciones } = transporteFalso(() => ({
      estado: 409,
      cuerpo: { code: '23505', message: 'duplicate key value violates unique constraint' },
    }));
    expect(await new RepositorioCapturasPostgrest(opciones).reservar(captura)).toEqual({
      ok: false,
      motivo: 'ya_capturado_hoy',
    });
  });
});

describe('ProveedorClavesPostgrest', () => {
  it('FR-017: da de alta sin pisar una clave existente y devuelve la guardada', async () => {
    const clave = `\\x${'ab'.repeat(32)}`;
    const { opciones, pedidos } = transporteFalso((p) => {
      if (p.metodo === 'POST') return { estado: 201 };
      return { estado: 200, cuerpo: [{ clave }] };
    });
    const bytes = await new ProveedorClavesPostgrest(opciones).claveDelPeriodo(
      'captura_dia',
      '2026-12-15',
      new Date('2026-12-17T00:00:00Z'),
    );
    expect(bytes).toHaveLength(32);
    expect(bytes[0]).toBe(0xab);
    expect(pedidos[0]?.cabeceras.get('prefer')).toContain('ignore-duplicates');
  });

  it('una falla de lectura no muestra la clave', async () => {
    const { opciones } = transporteFalso(() => ({
      estado: 500,
      cuerpo: { code: 'XX000', message: 'clave-secreta-de-prueba' },
    }));
    await expect(
      new ProveedorClavesPostgrest(opciones).claveDelPeriodo(
        'captura_dia',
        '2026-12-15',
        new Date(),
      ),
    ).rejects.toSatisfy((e: unknown) => {
      expect(e).toBeInstanceOf(ErrorDatos);
      expect((e as Error).message).not.toContain('clave-secreta');
      return true;
    });
  });
});
