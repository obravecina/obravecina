import { describe, expect, it } from 'vitest';
import {
  ErrorDatos,
  ProveedorClavesAmplify,
  RepositorioCapturasAmplify,
  RepositorioPuntosAmplify,
  opcionesBackendDesdeEntorno,
  type OpcionesBackendAmplify,
} from './backend.js';

/**
 * Pruebas sin red: un `fetch` falso hace de Data API. La URL es la del stack local, así que el
 * SDK firma con credenciales de relleno y no pide ninguna credencial de AWS.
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
    // `single` y `maybeSingle` piden un objeto; lo demás, una lista.
    const objeto = r.headers.get('accept')?.includes('vnd.pgrst.object');
    const salida = objeto && Array.isArray(cuerpo) ? cuerpo[0] : cuerpo;
    return new Response(salida === undefined ? null : JSON.stringify(salida), {
      status: estado,
      headers: { 'content-type': 'application/json', ...cabeceras },
    });
  };
  const opciones: OpcionesBackendAmplify = {
    urlBackend: 'http://localhost:3001',
    fetch: transporte as typeof fetch,
  };
  return { opciones, pedidos };
}

const filaPunto = {
  id: '00000000-0000-4000-8000-000000000001',
  obra_id: '00000000-0000-4000-8000-000000000002',
  codigo: 'DEMO2345',
  nombre_publico: 'Esquina de demostración',
  lat: '-12.100000',
  lng: '-77.000000',
  radio_m: 25,
  rumbo_ref: 90,
  inclinacion_ref: 0,
  estado: 'activo',
  foto_referencia_id: null,
};

const captura = {
  puntoId: filaPunto.id,
  capturadaEn: new Date('2026-12-15T15:00:00.000Z'),
  modoGuia: 'completa' as const,
  capturaManual: false,
  ubicacionImprecisa: true,
  idAnonimoDia: 'id-anonimo-de-prueba',
  objeto: 'cuarentena/prueba.webp',
  enviadaDesdeCola: true,
  enviadaEn: new Date('2026-12-15T16:00:00.000Z'),
};

function filaCaptura(estado = 'reservada') {
  return {
    id: '00000000-0000-4000-8000-0000000000aa',
    punto_id: captura.puntoId,
    capturada_en: '2026-12-15T15:00:00+00:00',
    modo_guia: captura.modoGuia,
    captura_manual: captura.capturaManual,
    ubicacion_imprecisa: captura.ubicacionImprecisa,
    id_anonimo_dia: captura.idAnonimoDia,
    estado,
    objeto: captura.objeto,
    enviada_desde_cola: captura.enviadaDesdeCola,
    enviada_en: '2026-12-15T16:00:00+00:00',
  };
}

describe('RepositorioPuntosAmplify', () => {
  it('lee el punto como service_role (SigV4, sin publishable key) y convierte los campos', async () => {
    const { opciones, pedidos } = transporteFalso(() => ({ estado: 200, cuerpo: [filaPunto] }));
    const punto = await new RepositorioPuntosAmplify(opciones).porCodigo('DEMO2345');

    expect(punto).toMatchObject({ codigo: 'DEMO2345', lat: -12.1, lng: -77, radioM: 25 });
    const [p] = pedidos;
    expect(p?.url.pathname).toBe('/rest/puntos_foto');
    expect(p?.url.searchParams.get('codigo')).toBe('eq.DEMO2345');
    expect(p?.cabeceras.get('authorization')).toMatch(/^AWS4-HMAC-SHA256 /);
    expect(p?.cabeceras.get('apikey')).toBeNull();
  });

  it('un código que no existe da undefined', async () => {
    const { opciones } = transporteFalso(() => ({ estado: 200, cuerpo: [] }));
    expect(await new RepositorioPuntosAmplify(opciones).porCodigo('NOEXISTE')).toBeUndefined();
  });

  it('lista puntos activos del rectángulo, con tope y sin ubicación del vecino', async () => {
    const { opciones, pedidos } = transporteFalso(() => ({
      estado: 200,
      cuerpo: [
        {
          codigo: 'DEMO2345',
          nombre_publico: 'Entrada de prueba',
          lat: -12.1,
          lng: -77.03,
          radio_m: 25,
          rumbo_ref: 45,
          inclinacion_ref: 0,
          estado: 'activo',
          obra_nombre: 'Obra de demostración',
          obra_estado: 'activa',
          silueta_objeto: null,
        },
      ],
    }));
    const fichas = await new RepositorioPuntosAmplify(opciones).listarFichasEnBbox(
      { oeste: -77.04, sur: -12.11, este: -77.02, norte: -12.09 },
      500,
    );
    expect(fichas).toHaveLength(1);
    expect(fichas[0]?.codigo).toBe('DEMO2345');
    const consulta = pedidos[0]?.url.searchParams;
    expect(pedidos[0]?.url.pathname).toBe('/rest/v_puntos_publicos');
    expect(consulta?.get('estado')).toBe('eq.activo');
    expect(consulta?.getAll('lng')).toEqual(['gte.-77.04', 'lte.-77.02']);
    expect(consulta?.getAll('lat')).toEqual(['gte.-12.11', 'lte.-12.09']);
    expect(consulta?.get('limit')).toBe('500');
    expect(consulta?.get('order')).toBe('codigo.asc');
  });
});

describe('RepositorioCapturasAmplify', () => {
  it('FR-004: la fila que se inserta no lleva ninguna ubicación del vecino', async () => {
    const { opciones, pedidos } = transporteFalso(() => ({ estado: 201, cuerpo: [filaCaptura()] }));
    const r = await new RepositorioCapturasAmplify(opciones).reservar(captura);

    expect(r.ok && r.captura.capturadaEn.getTime()).toBe(captura.capturadaEn.getTime());
    const [p] = pedidos;
    expect(p?.metodo).toBe('POST');
    expect(p?.url.pathname).toBe('/rest/capturas');
    expect(Object.keys(p?.cuerpo as object).sort()).toEqual([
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
    expect(await new RepositorioCapturasAmplify(opciones).reservar(captura)).toEqual({
      ok: false,
      motivo: 'ya_capturado_hoy',
    });
  });

  it('otra falla lanza ErrorDatos con el código, sin los datos de la fila', async () => {
    const { opciones } = transporteFalso(() => ({
      estado: 400,
      cuerpo: { code: '23514', message: 'check', details: `Failing row (${captura.idAnonimoDia})` },
    }));
    const error = await new RepositorioCapturasAmplify(opciones).reservar(captura).catch((e) => e);
    expect(error).toBeInstanceOf(ErrorDatos);
    expect(error.codigo).toBe('23514');
    expect(error.message).not.toContain(captura.idAnonimoDia);
  });

  it('cambia el estado solo desde el esperado, con un filtro en la misma escritura', async () => {
    let filas: unknown[] = [{ id: filaCaptura().id }];
    const { opciones, pedidos } = transporteFalso(() => ({ estado: 200, cuerpo: filas }));
    const repo = new RepositorioCapturasAmplify(opciones);
    const id = filaCaptura().id;

    expect(await repo.cambiarEstado(id, 'reservada', 'en_cuarentena')).toBe(true);
    const [p] = pedidos;
    expect(p?.metodo).toBe('PATCH');
    expect(p?.url.searchParams.get('id')).toBe(`eq.${id}`);
    expect(p?.url.searchParams.get('estado')).toBe('eq.reservada');
    expect(p?.cuerpo).toEqual({ estado: 'en_cuarentena' });

    filas = [];
    expect(await repo.cambiarEstado(id, 'reservada', 'vencida')).toBe(false);
  });

  it('un id que no es UUID no llega a la base', async () => {
    const { opciones, pedidos } = transporteFalso(() => ({ estado: 200, cuerpo: [] }));
    const repo = new RepositorioCapturasAmplify(opciones);
    expect(await repo.obtener('no-es-un-uuid')).toBeUndefined();
    expect(await repo.cambiarEstado('no-es-un-uuid', 'reservada', 'vencida')).toBe(false);
    expect(pedidos).toHaveLength(0);
  });
});

describe('ProveedorClavesAmplify', () => {
  it('FR-017: da de alta sin pisar una clave existente y devuelve la guardada', async () => {
    const guardada = 'ab'.repeat(32);
    const { opciones, pedidos } = transporteFalso((p) =>
      p.metodo === 'POST'
        ? { estado: 201 }
        : { estado: 200, cuerpo: [{ clave: `\\x${guardada}` }] },
    );
    const clave = await new ProveedorClavesAmplify(opciones).claveDelPeriodo(
      'captura_dia',
      '2026-12-15',
      new Date('2026-12-17T00:00:00Z'),
    );

    expect(Array.from(clave)).toEqual(new Array(32).fill(0xab));
    const [alta, lectura] = pedidos;
    expect(alta?.url.searchParams.get('on_conflict')).toBe('ambito,periodo');
    expect(alta?.cabeceras.get('prefer')).toContain('resolution=ignore-duplicates');
    expect((alta?.cuerpo as { clave: string }).clave).toMatch(/^\\x[0-9a-f]{64}$/);
    expect(lectura?.url.searchParams.get('periodo')).toBe('eq.2026-12-15');
  });

  it('borra las vencidas y dice cuántas', async () => {
    const { opciones, pedidos } = transporteFalso(() => ({
      estado: 200,
      cuerpo: [],
      cabeceras: { 'content-range': '*/3' },
    }));
    const ahora = new Date('2026-12-15T12:00:00Z');
    expect(await new ProveedorClavesAmplify(opciones).borrarVencidas(ahora)).toBe(3);
    expect(pedidos[0]?.metodo).toBe('DELETE');
    expect(pedidos[0]?.url.searchParams.get('borrar_despues_de')).toBe(`lt.${ahora.toISOString()}`);
  });
});

describe('opcionesBackendDesdeEntorno', () => {
  it('sin AMPLIFY_BACKEND_URL, el error nombra la variable', () => {
    expect(() => opcionesBackendDesdeEntorno({})).toThrow('AMPLIFY_BACKEND_URL');
  });
});
