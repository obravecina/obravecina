import type { InstantaneaPublica } from '@obravecina/ports';
import { describe, expect, it } from 'vitest';
import {
  ErrorDatos,
  RepositorioReducidasPostgrest,
  RepositorioPaginaPublicaPostgrest,
  ProveedorClavesPostgrest,
  RepositorioCapturasPostgrest,
  RepositorioCasosPanelPostgrest,
  RepositorioCasosPostgrest,
  RepositorioPanelPostgrest,
  RepositorioPreguntasFrecuentesPostgrest,
  RepositorioPropuestasPostgrest,
  RepositorioPropuestasPublicoPostgrest,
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

describe('RepositorioPropuestasPostgrest', () => {
  const actor = { funcionarioId: 'func-moderacion' };
  const decision = {
    estado: 'rechazada' as const,
    decididaEn: new Date('2026-12-19T10:00:00Z'),
    motivoRechazo: 'otro',
  };

  it('FR-006: decide con la credencial del funcionario y solo desde en_revision', async () => {
    const { opciones, pedidos } = transporteFalso(() => ({ estado: 200, cuerpo: [{ id: 'x' }] }));
    const ok = await new RepositorioPropuestasPostgrest(opciones).decidirPropuesta(
      actor,
      'p1',
      decision,
    );
    expect(ok).toBe(true);
    const [p] = pedidos;
    expect(p?.metodo).toBe('PATCH');
    expect(p?.url.pathname).toBe('/propuestas_punto');
    expect(p?.url.searchParams.get('estado')).toBe('eq.en_revision');
    expect(p?.cuerpo).toMatchObject({ estado: 'rechazada', decidida_por: 'func-moderacion' });
    const jwt = (p?.cabeceras.get('authorization') ?? '').replace('Bearer ', '');
    const carga = JSON.parse(Buffer.from(jwt.split('.')[1] ?? '', 'base64url').toString()) as {
      sub?: string;
      role: string;
    };
    expect(carga.role).toBe('authenticated');
    expect(carga.sub).toBe('func-moderacion');
  });

  it('FR-006: si otra persona decidió antes, devuelve false', async () => {
    const { opciones } = transporteFalso(() => ({ estado: 200, cuerpo: [] }));
    expect(
      await new RepositorioPropuestasPostgrest(opciones).decidirPropuesta(actor, 'p1', decision),
    ).toBe(false);
  });

  it('FR-012: el disparador del máximo se traduce a obra_en_maximo', async () => {
    const { opciones } = transporteFalso(() => ({
      estado: 400,
      cuerpo: { code: '23514', message: 'máximo' },
    }));
    const repo = new RepositorioPropuestasPostgrest(opciones);
    const punto = {
      id: 'a',
      obraId: 'o',
      codigo: 'PRB2345A',
      nombrePublico: 'Punto',
      lat: -12.05,
      lng: -77.04,
      radioM: 25,
      rumboRef: 90,
      inclinacionRef: 0,
    };
    expect(await repo.crearPunto(actor, punto)).toBe('obra_en_maximo');
    expect(await repo.cambiarEstadoPunto(actor, 'a', 'activo')).toBe('obra_en_maximo');
  });

  it('FR-022: desactivar un punto que no existe da no_encontrado', async () => {
    const { opciones } = transporteFalso(() => ({ estado: 200, cuerpo: [] }));
    expect(
      await new RepositorioPropuestasPostgrest(opciones).cambiarEstadoPunto(actor, 'a', 'inactivo'),
    ).toBe('no_encontrado');
  });

  it('FR-026: distingue máximo bajo los activos de un valor fuera de rango', async () => {
    const bajo = transporteFalso(() => ({
      estado: 400,
      cuerpo: { code: '23514', message: 'el máximo no puede ser menor que los puntos activos (4)' },
    }));
    const rango = transporteFalso(() => ({
      estado: 400,
      cuerpo: { code: '23514', message: 'valor fuera del rango de obra.puntos_max_activos' },
    }));
    expect(
      await new RepositorioPropuestasPostgrest(bajo.opciones).cambiarMaximoPuntos(
        actor,
        'm',
        'o',
        2,
      ),
    ).toBe('maximo_bajo_activos');
    expect(
      await new RepositorioPropuestasPostgrest(rango.opciones).cambiarMaximoPuntos(
        actor,
        'm',
        'o',
        99,
      ),
    ).toBe('fuera_de_rango');
  });

  it('D-62: la consulta por código usa solo hashes y hasta 20', async () => {
    const { opciones, pedidos } = transporteFalso(() => ({
      estado: 200,
      cuerpo: [
        {
          codigo_hash: 'h1',
          estado: 'rechazada',
          motivo_rechazo: 'otro',
          punto_id: null,
          archivada_en: null,
        },
      ],
    }));
    const hashes = Array.from({ length: 25 }, (_, i) => 'h' + i);
    const r = await new RepositorioPropuestasPostgrest(opciones).estadoPropuestasPorCodigo(hashes);
    expect(r).toEqual([
      {
        codigoHash: 'h1',
        estado: 'rechazada',
        motivoRechazo: 'otro',
        puntoId: null,
        archivada: false,
      },
    ]);
    const filtro = pedidos[0]?.url.searchParams.get('codigo_hash') ?? '';
    expect(filtro.startsWith('in.(h0,')).toBe(true);
    expect(filtro.split(',').length).toBe(20);
    expect(pedidos[0]?.url.searchParams.get('select')).not.toMatch(/lat|lng|motivo_vecino|objeto/);
  });

  it('FR-007 D-59: la foto de la propuesta entra como captura revisada, con la credencial', async () => {
    const { opciones, pedidos } = transporteFalso(() => ({ estado: 201 }));
    await new RepositorioPropuestasPostgrest(opciones).crearCapturaDePropuesta(actor, {
      id: 'c1',
      puntoId: 'pt1',
      propuestaId: 'p1',
      capturadaEn: new Date('2026-12-18T10:00:00Z'),
      objeto: 'revisadas/p1.webp',
      enviadaEn: new Date('2026-12-19T10:00:00Z'),
      revisadaEn: new Date('2026-12-19T10:00:00Z'),
    });
    const [p] = pedidos;
    expect(p?.url.pathname).toBe('/capturas');
    expect(p?.cuerpo).toMatchObject({
      origen: 'propuesta',
      estado: 'revisada',
      propuesta_id: 'p1',
      revisada_en: '2026-12-19T10:00:00.000Z',
    });
    expect(JSON.stringify(p?.cuerpo)).not.toContain('id_anonimo_dia');
    expect(p?.cabeceras.get('authorization')).toMatch(/^Bearer /);
  });

  it('FR-024 D-68: fija la marca del área y baja area_revisar, como servicio', async () => {
    const { opciones, pedidos } = transporteFalso(() => ({ estado: 204 }));
    await new RepositorioPropuestasPostgrest(opciones).fijarAreaNoCumple('p1', 'dentro');
    expect(pedidos[0]?.metodo).toBe('PATCH');
    expect(pedidos[0]?.cuerpo).toEqual({ area_no_cumple: 'dentro', area_revisar: false });
  });

  it('D-61: el cupo usado se lee del id anónimo de la semana', async () => {
    const { opciones } = transporteFalso(() => ({
      estado: 200,
      cuerpo: [{ id_anonimo_semana: 'x' }],
    }));
    expect(await new RepositorioPropuestasPostgrest(opciones).cupoPropuestaUsado('x')).toBe(true);
  });
});

describe('RepositorioPropuestasPublicoPostgrest', () => {
  it('FR-011 D-67: confirma con una sola llamada a la función de la base', async () => {
    const { opciones, pedidos } = transporteFalso(() => ({ estado: 200, cuerpo: 'ok' }));
    const r = await new RepositorioPropuestasPublicoPostgrest(opciones).confirmar(
      '00000000-0000-4000-8000-000000000001',
      { idAnonimoSemana: 'x'.repeat(43), obraId: 'o1', semana: '2026-12-14' },
      [
        { id: 'a', marca: { tipo: 'punto', id: 'p' } },
        { id: 'b', marca: null },
      ],
    );
    expect(r).toBe('ok');
    expect(pedidos).toHaveLength(1);
    expect(pedidos[0]?.url.pathname).toBe('/rpc/confirmar_propuesta');
    expect(pedidos[0]?.cuerpo).toMatchObject({
      p_semana: '2026-12-14',
      p_marcas: [
        { id: 'a', tipo: 'punto', ref: 'p' },
        { id: 'b', tipo: null, ref: null },
      ],
    });
  });

  it('FR-011: traduce cupo_usado y no_vigente', async () => {
    for (const texto of ['cupo_usado', 'no_vigente'] as const) {
      const { opciones } = transporteFalso(() => ({ estado: 200, cuerpo: texto }));
      expect(
        await new RepositorioPropuestasPublicoPostgrest(opciones).confirmar(
          '00000000-0000-4000-8000-000000000001',
          { idAnonimoSemana: 'x'.repeat(43), obraId: 'o1', semana: '2026-12-14' },
          [],
        ),
      ).toBe(texto);
    }
  });

  it('FR-014: reservar no manda ningún identificador del teléfono', async () => {
    const { opciones, pedidos } = transporteFalso(() => ({
      estado: 201,
      cuerpo: [
        {
          id: 'i',
          obra_id: 'o',
          estado: 'reservada',
          secreto_subida_hash: 'h',
          capturada_en: '2026-12-15T10:00:00Z',
          objeto: 'cuarentena/x',
        },
      ],
    }));
    await new RepositorioPropuestasPublicoPostgrest(opciones).reservar({
      obraId: 'o',
      codigoHash: 'c',
      secretoSubidaHash: 'h',
      lat: -12,
      lng: -77,
      rumbo: 10,
      rumboOrigen: 'mapa',
      inclinacion: null,
      motivo: 'm',
      capturadaEn: new Date('2026-12-15T10:00:00Z'),
      objeto: 'cuarentena/x',
    });
    const claves = Object.keys(pedidos[0]?.cuerpo as object);
    expect(claves.filter((k) => /token|ip|huella|anonimo|dispositivo/.test(k))).toEqual([]);
  });

  it('D-69: archivar anula ubicación y motivo solo de las decididas sin archivar', async () => {
    const { opciones, pedidos } = transporteFalso(() => ({
      estado: 200,
      cuerpo: [{ id: 'a' }, { id: 'b' }],
    }));
    const n = await new RepositorioPropuestasPublicoPostgrest(opciones).archivarDecididas(
      new Date('2026-09-19T00:00:00Z'),
      new Date('2026-12-18T00:00:00Z'),
    );
    expect(n).toBe(2);
    const [p] = pedidos;
    expect(p?.url.searchParams.get('estado')).toBe('in.(aprobada,ajustada,fusionada,rechazada)');
    expect(p?.url.searchParams.get('archivada_en')).toBe('is.null');
    expect(p?.cuerpo).toMatchObject({
      lat: null,
      lng: null,
      rumbo: null,
      inclinacion: null,
      motivo_vecino: null,
    });
  });

  it('D-70: marcar la foto vencida quita el objeto y no cambia el estado de la propuesta', async () => {
    const { opciones, pedidos } = transporteFalso(() => ({ estado: 204 }));
    await new RepositorioPropuestasPublicoPostgrest(opciones).marcarFotoVencida('p1');
    expect(pedidos[0]?.cuerpo).toEqual({ foto_estado: 'vencida', objeto: null });
    expect(pedidos[0]?.url.searchParams.get('estado')).toBe('eq.en_revision');
  });

  it('D-67: vencer reservas borra las filas y devuelve sus objetos', async () => {
    const { opciones, pedidos } = transporteFalso(() => ({
      estado: 200,
      cuerpo: [{ objeto: 'cuarentena/a' }, { objeto: null }],
    }));
    const objetos = await new RepositorioPropuestasPublicoPostgrest(opciones).vencerReservas(
      new Date('2026-12-15T10:00:00Z'),
    );
    expect(objetos).toEqual(['cuarentena/a']);
    expect(pedidos[0]?.metodo).toBe('DELETE');
    expect(pedidos[0]?.url.searchParams.get('estado')).toBe('eq.reservada');
  });

  it('D-61: borra los cupos de semanas anteriores y los cuenta', async () => {
    const { opciones, pedidos } = transporteFalso(() => ({
      estado: 200,
      cuerpo: [{ id_anonimo_semana: 'a' }, { id_anonimo_semana: 'b' }],
    }));
    expect(
      await new RepositorioPropuestasPublicoPostgrest(opciones).borrarCuposAnteriores('2026-11-30'),
    ).toBe(2);
    expect(pedidos[0]?.url.searchParams.get('semana')).toBe('lt.2026-11-30');
  });
});

describe('Casos (006) con PostgREST', () => {
  const actor = { funcionarioId: 'func-moderacion' };
  const HASH = 'a'.repeat(43);
  const UUID1 = '00000000-0000-4000-8000-000000000001';
  const rol = (p: { cabeceras: Headers } | undefined) => {
    const jwt = (p?.cabeceras.get('authorization') ?? '').replace('Bearer ', '');
    return JSON.parse(Buffer.from(jwt.split('.')[1] ?? '', 'base64url').toString()) as {
      role: string;
      sub?: string;
    };
  };

  it('FR-011: el alta guarda solo las columnas de data-model.md, sin contacto ni token', async () => {
    const { opciones, pedidos } = transporteFalso(() => ({ estado: 201, cuerpo: [{ id: UUID1 }] }));
    const r = await new RepositorioCasosPostgrest(opciones).crear({
      obraId: 'o1',
      codigoHash: HASH,
      via: 'consulta',
      pregunta: '¿Cuándo termina?',
      idioma: 'es',
      marca: null,
      barrera: null,
      requierePersona: false,
      casoAnteriorHash: null,
    });
    expect(r).toEqual({ resultado: 'ok', id: UUID1 });
    expect(pedidos).toHaveLength(1);
    expect(Object.keys(pedidos[0]?.cuerpo as object).sort()).toEqual([
      'barrera',
      'caso_anterior_id',
      'codigo_hash',
      'estado',
      'idioma',
      'marca',
      'obra_id',
      'pregunta',
      'requiere_persona',
      'via',
    ]);
    expect(rol(pedidos[0]).role).toBe('service_role');
  });

  it('D-89: el caso anterior solo se enlaza si está cerrado o archivado', async () => {
    const { opciones, pedidos } = transporteFalso((p) =>
      p.metodo === 'GET'
        ? { estado: 200, cuerpo: [{ id: 'ant' }] }
        : { estado: 201, cuerpo: [{ id: UUID1 }] },
    );
    await new RepositorioCasosPostgrest(opciones).crear({
      obraId: 'o1',
      codigoHash: HASH,
      via: 'consulta',
      pregunta: 'x',
      idioma: 'es',
      marca: null,
      barrera: null,
      requierePersona: false,
      casoAnteriorHash: 'b'.repeat(43),
    });
    expect(pedidos[0]?.url.searchParams.get('estado')).toBe('in.(cerrado,archivado)');
    expect(pedidos[1]?.cuerpo).toMatchObject({ caso_anterior_id: 'ant' });
  });

  it('FR-014: el cupo es atómico en la base (rpc tomar_cupo_caso)', async () => {
    const { opciones, pedidos } = transporteFalso(() => ({ estado: 200, cuerpo: false }));
    const ok = await new RepositorioCasosPostgrest(opciones).tomarCupo({
      idAnonimoDia: HASH,
      dia: '2026-12-18',
      maximo: 3,
    });
    expect(ok).toBe(false);
    expect(pedidos[0]?.url.pathname).toBe('/rpc/tomar_cupo_caso');
    expect(pedidos[0]?.cuerpo).toEqual({ p_id: HASH, p_dia: '2026-12-18', p_maximo: 3 });
  });

  it('FR-003: el estado por códigos pide hasta 20 hashes válidos y ninguno si no hay', async () => {
    const { opciones, pedidos } = transporteFalso(() => ({ estado: 200, cuerpo: [] }));
    const repo = new RepositorioCasosPostgrest(opciones);
    expect(await repo.estadoPorCodigos(['mal', 'tambien mal'])).toEqual([]);
    expect(pedidos).toHaveLength(0);
    const muchos = Array.from({ length: 30 }, (_, i) => String(i % 10).repeat(43));
    await repo.estadoPorCodigos(muchos);
    const filtro = pedidos[0]?.url.searchParams.get('codigo_hash') ?? '';
    expect(pedidos[0]?.url.pathname).toBe('/v_caso_publico');
    expect(filtro.split(',')).toHaveLength(20);
  });

  it('FR-012: la reacción pasa por la función reaccionar_caso', async () => {
    const { opciones, pedidos } = transporteFalso(() => ({
      estado: 200,
      cuerpo: 'ya_reaccionada',
    }));
    const repo = new RepositorioCasosPostgrest(opciones);
    expect(await repo.reaccionar(HASH, UUID1, 'me_sirvio')).toBe('ya_reaccionada');
    expect(pedidos[0]?.url.pathname).toBe('/rpc/reaccionar_caso');
    expect(await repo.reaccionar(HASH, 'no-es-uuid', 'me_sirvio')).toBe('no_encontrado');
    expect(pedidos).toHaveLength(1);
  });

  it('FR-026: el borrado y el cierre usan filtros por fecha y cuentan filas', async () => {
    const { opciones, pedidos } = transporteFalso(() => ({
      estado: 200,
      cuerpo: [{ id: 1 }, { id: 2 }],
    }));
    const repo = new RepositorioCasosPostgrest(opciones);
    expect(await repo.borrarVencidos(new Date('2026-12-18T00:00:00Z'))).toBe(2);
    expect(await repo.cerrarSinReaccion(new Date('2026-12-04T00:00:00Z'))).toBe(2);
    expect(await repo.borrarCuposAnteriores('2026-12-18')).toBe(2);
    expect(pedidos.map((p) => [p.metodo, p.url.pathname])).toEqual([
      ['DELETE', '/casos'],
      ['PATCH', '/casos'],
      ['DELETE', '/cupos_caso'],
    ]);
    expect(pedidos[0]?.url.searchParams.get('borrar_en')).toBe('lt.2026-12-18T00:00:00.000Z');
    expect(pedidos[1]?.url.searchParams.get('estado')).toBe('eq.respondido');
  });

  it('FR-028: la cola sin permiso para sensibles filtra vía y marca en la consulta', async () => {
    const { opciones, pedidos } = transporteFalso(() => ({ estado: 200, cuerpo: [] }));
    const repo = new RepositorioCasosPanelPostgrest(opciones);
    await repo.cola('m1', 'o1', false);
    await repo.cola('m1', 'o1', true);
    expect(pedidos[0]?.url.searchParams.get('via')).toBe('eq.consulta');
    expect(pedidos[0]?.url.searchParams.get('marca')).toBe('is.null');
    expect(pedidos[0]?.url.searchParams.get('order')).toBe('prioridad.asc,creado_en.asc');
    expect(pedidos[1]?.url.searchParams.get('via')).toBeNull();
    expect(pedidos[0]?.url.pathname).toBe('/v_panel_casos');
    expect(pedidos[0]?.url.searchParams.get('select')).not.toContain('codigo_hash');
  });

  it('FR-020: un borrador que la base rechaza (check) da no_permitido', async () => {
    const { opciones } = transporteFalso(() => ({ estado: 400, cuerpo: { code: '23514' } }));
    const r = await new RepositorioCasosPanelPostgrest(opciones).guardarBorrador(UUID1, {
      texto: 'x',
      idioma: 'es',
      fueraDeTema: false,
      modelo: 'm',
      promptVersion: 'v1',
      fuentes: [],
    });
    expect(r).toBe('no_permitido');
  });

  it('FR-027: responder va con la credencial del funcionario y la base decide el resultado', async () => {
    const { opciones, pedidos } = transporteFalso(() => ({
      estado: 200,
      cuerpo: 'estado_invalido',
    }));
    const repo = new RepositorioCasosPanelPostgrest(opciones);
    const r = await repo.responder(actor, UUID1, {
      texto: 'Hola',
      idioma: 'es',
      origen: 'persona',
      borradorId: null,
    });
    expect(r).toBe('estado_invalido');
    expect(pedidos[0]?.url.pathname).toBe('/rpc/responder_caso');
    expect(rol(pedidos[0])).toMatchObject({ role: 'authenticated', sub: 'func-moderacion' });
  });

  it('FR-027: archivar distingue "otro estado" de "no existe"', async () => {
    let n = 0;
    const { opciones } = transporteFalso(() => ({
      estado: 200,
      cuerpo: n++ === 0 ? [] : [{ id: UUID1 }],
    }));
    const repo = new RepositorioCasosPanelPostgrest(opciones);
    expect(await repo.archivar(actor, UUID1, 'spam', null)).toBe('estado_invalido');
    const vacio = transporteFalso(() => ({ estado: 200, cuerpo: [] }));
    expect(
      await new RepositorioCasosPanelPostgrest(vacio.opciones).archivar(actor, UUID1, 'spam', null),
    ).toBe('no_encontrado');
  });

  it('FR-024: publicar desde un caso llama a la función que no guarda el vínculo', async () => {
    const { opciones, pedidos } = transporteFalso((p) => {
      if (p.url.pathname === '/casos') return { estado: 200, cuerpo: [{ id: UUID1 }] };
      if (p.url.pathname === '/rpc/publicar_pregunta_frecuente')
        return { estado: 200, cuerpo: 'f1' };
      return {
        estado: 200,
        cuerpo: [
          {
            id: 'f1',
            obra_id: 'o1',
            pregunta_es: 'P',
            respuesta_es: 'R',
            pregunta_en: null,
            respuesta_en: null,
            texto_en_estado: 'ausente',
            texto_en_aprobado_por: null,
            estado: 'publicada',
            publicada_en: '2026-12-18T00:00:00Z',
          },
        ],
      };
    });
    const f = await new RepositorioPreguntasFrecuentesPostgrest(opciones).publicarDesdeCaso(
      actor,
      UUID1,
      'P',
      'R',
    );
    expect(f).toMatchObject({ id: 'f1', preguntaEs: 'P' });
    expect(JSON.stringify(f)).not.toContain(UUID1);
    expect(pedidos[1]?.cuerpo).toMatchObject({ p_caso: UUID1, p_por: 'func-moderacion' });
  });

  it('D-85: un caso sensible o archivado (check) da no_permitido', async () => {
    const { opciones } = transporteFalso((p) =>
      p.url.pathname === '/casos'
        ? { estado: 200, cuerpo: [{ id: UUID1 }] }
        : { estado: 400, cuerpo: { code: '23514' } },
    );
    expect(
      await new RepositorioPreguntasFrecuentesPostgrest(opciones).publicarDesdeCaso(
        actor,
        UUID1,
        'P',
        'R',
      ),
    ).toBe('no_permitido');
  });

  it('FR-025: la lista pública solo trae el inglés aprobado', async () => {
    const fila = (id: string, estadoEn: string) => ({
      id,
      obra_id: 'o1',
      pregunta_es: 'P',
      respuesta_es: 'R',
      pregunta_en: 'Q',
      respuesta_en: 'A',
      texto_en_estado: estadoEn,
      texto_en_aprobado_por: null,
      estado: 'publicada',
      publicada_en: '2026-12-18T00:00:00Z',
    });
    const { opciones } = transporteFalso((p) =>
      p.url.pathname === '/obras'
        ? { estado: 200, cuerpo: [{ id: 'o1' }] }
        : { estado: 200, cuerpo: [fila('a', 'aprobada'), fila('b', 'propuesta')] },
    );
    const r = await new RepositorioPreguntasFrecuentesPostgrest(opciones).publicadas('CUI-1');
    expect(r.map((x) => x.preguntaEn)).toEqual(['Q', null]);
  });

  it('FR-006: un error de la base no filtra datos de la fila', async () => {
    const { opciones } = transporteFalso(() => ({
      estado: 500,
      cuerpo: { code: 'XX000', message: 'pregunta secreta del vecino' },
    }));
    let error: unknown;
    try {
      await new RepositorioCasosPostgrest(opciones).obraParaCaso('CUI-1');
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(ErrorDatos);
    expect((error as Error).message).not.toContain('secreta');
  });
});

describe('Contador de preguntas del panel (006 T056)', () => {
  const OBRA = 'd0000000-0000-4000-8000-000000000011';
  const MUNI = 'd0000000-0000-4000-8000-000000000001';
  const respuestas = (p: Pedido): Respuesta => {
    if (p.url.pathname.endsWith('/v_panel_obras')) {
      return {
        estado: 200,
        cuerpo: [
          {
            id: OBRA,
            nombre: 'Obra',
            dias_sin_fotos: 1,
            fotos_pendientes: 3,
            comentarios_pendientes: 5,
          },
        ],
      };
    }
    if (p.url.pathname.endsWith('/v_panel_casos')) {
      return { estado: 200, cuerpo: [{ id: 'a' }, { id: 'b' }] };
    }
    return { estado: 200, cuerpo: [] };
  };
  const pedidoDeCasos = (pedidos: readonly Pedido[]) =>
    pedidos.find((p) => p.url.pathname.endsWith('/v_panel_casos'));

  it('FR-029: cuenta los casos sin respuesta aprobada de la obra', async () => {
    const { opciones, pedidos } = transporteFalso(respuestas);
    const info = await new RepositorioPanelPostgrest(opciones).obra(MUNI, OBRA, true);
    expect(info?.contadores.preguntas).toBe(2);
    const q = pedidoDeCasos(pedidos)?.url.searchParams;
    expect(q?.get('estado')).toBe('in.(abierto,en_revision,atencion_personal)');
    expect(q?.get('via')).toBeNull();
  });

  it('FR-028: para quien no ve sensibles, el contador deja fuera denuncias, emergencias y marcados', async () => {
    const { opciones, pedidos } = transporteFalso(respuestas);
    await new RepositorioPanelPostgrest(opciones).obra(MUNI, OBRA);
    const q = pedidoDeCasos(pedidos)?.url.searchParams;
    expect(q?.get('via')).toBe('eq.consulta');
    expect(q?.get('marca')).toBe('is.null');
  });
});

describe('Página pública y versiones livianas (007 T016/T017; D-93 a D-96)', () => {
  const OBRA = 'd0000000-0000-4000-8000-000000000011';
  const PUNTO = 'd0000000-0000-4000-8000-000000000021';
  const CAPTURA = 'd0000000-0000-4000-8000-0000000000c1';
  const CLAVE = 'AAAAAAAAAAAAAAAAAAAAAA';
  const tabla = (p: Pedido) => p.url.pathname.split('/').at(-1);
  const datos = {
    obra: { cui: 'DEMO-0001', nombre: 'Obra', estado: 'activa', municipalidad: 'Muni' },
    ficha: null,
    resultado: {
      base: 0,
      pocasOpiniones: true,
      promedio: null,
      distribucion: null,
      temasTop: null,
    },
    temas: [],
    puntos: [],
    respuestas: [],
    preguntasFrecuentes: [],
    metas: [],
    generadaEn: '2026-12-19T15:00:00.000Z',
  } as unknown as InstantaneaPublica;

  it('FR-009: leer pide solo instantaneas_publicas, solo obras visibles, y mapea la fila', async () => {
    const { opciones, pedidos } = transporteFalso(() => ({
      estado: 200,
      cuerpo: [
        {
          datos,
          version: 3,
          generada_en: '2026-12-19T15:00:00Z',
          sucia: true,
          sucia_desde: '2026-12-19T15:01:00Z',
          obras: { estado: 'activa' },
        },
      ],
    }));
    const fila = await new RepositorioPaginaPublicaPostgrest(opciones).leer('DEMO-0001');
    expect(fila?.version).toBe(3);
    expect(fila?.sucia).toBe(true);
    expect(fila?.suciaDesde).toEqual(new Date('2026-12-19T15:01:00Z'));
    expect(pedidos.map(tabla)).toEqual(['instantaneas_publicas']);
    expect(decodeURIComponent(pedidos[0]?.url.search ?? '')).toContain('in.(activa,terminada)');
  });

  it('D-93: sin fila, leer devuelve undefined', async () => {
    const { opciones } = transporteFalso(() => ({ estado: 200, cuerpo: [] }));
    expect(await new RepositorioPaginaPublicaPostgrest(opciones).leer('NO-EXISTE')).toBeUndefined();
  });

  it('FR-008: entradaInstantanea solo lee tablas y columnas permitidas', async () => {
    const { opciones, pedidos } = transporteFalso((p) => {
      switch (tabla(p)) {
        case 'obras':
          return {
            estado: 200,
            cuerpo: [
              {
                id: OBRA,
                cui: 'DEMO-0001',
                nombre: 'Obra',
                estado: 'activa',
                municipalidad_id: 'm1',
              },
            ],
          };
        case 'municipalidades':
          return { estado: 200, cuerpo: [{ nombre: 'Municipalidad' }] };
        case 'fichas_obra':
          return { estado: 200, cuerpo: [] };
        case 'puntos_foto':
          return {
            estado: 200,
            cuerpo: [
              { id: PUNTO, codigo: 'K7MPQ2RX', nombre_publico: 'Esquina', estado: 'activo' },
            ],
          };
        case 'capturas':
          return {
            estado: 200,
            cuerpo: [
              { id: CAPTURA, punto_id: PUNTO, capturada_en: '2026-12-01T15:00:00Z' },
              { id: 'otra', punto_id: PUNTO, capturada_en: '2026-12-02T15:00:00Z' },
            ],
          };
        case 'versiones_reducidas':
          return { estado: 200, cuerpo: [{ captura_id: CAPTURA, clave: CLAVE }] };
        case 'v_resultado_obra':
          return {
            estado: 200,
            cuerpo: [
              {
                obra_id: OBRA,
                base: 25,
                pocas_opiniones: false,
                promedio: '4.20',
                distribucion: [0, 1, 2, 10, 12],
                temas_top: [{ temaId: 't1', cantidad: 9 }],
              },
            ],
          };
        case 'v_resultado_punto':
          return {
            estado: 200,
            cuerpo: [
              {
                punto_id: PUNTO,
                base: 4,
                pocas_opiniones: true,
                promedio: null,
                distribucion: null,
                temas_top: null,
              },
            ],
          };
        case 'temas':
          return { estado: 200, cuerpo: [{ id: 't1', texto_es: 'Ruido', texto_en: 'Noise' }] };
        case 'respuestas':
          return {
            estado: 200,
            cuerpo: [
              {
                id: 'r1',
                publicada_en: '2026-12-10T10:00:00Z',
                texto_es: 'Hola',
                texto_en: 'Hello',
                texto_en_estado: 'aprobada',
              },
              {
                id: 'r2',
                publicada_en: '2026-12-05T10:00:00Z',
                texto_es: 'Adiós',
                texto_en: 'Bye',
                texto_en_estado: 'propuesta',
              },
            ],
          };
        case 'preguntas_frecuentes':
          return {
            estado: 200,
            cuerpo: [
              {
                id: 'q1',
                pregunta_es: 'P',
                respuesta_es: 'R',
                pregunta_en: 'Q',
                respuesta_en: 'A',
                texto_en_estado: 'propuesta',
              },
            ],
          };
        default:
          return { estado: 500, cuerpo: { code: 'XX000' } };
      }
    });
    const e = await new RepositorioPaginaPublicaPostgrest(opciones).entradaInstantanea(OBRA);
    expect(e?.obra).toEqual({
      cui: 'DEMO-0001',
      nombre: 'Obra',
      estado: 'activa',
      municipalidad: 'Municipalidad',
    });
    expect(e?.puntos).toEqual([
      { id: PUNTO, codigo: 'K7MPQ2RX', nombre: 'Esquina', estado: 'activo' },
    ]);
    // Solo la captura con versión liviana entra al time-lapse.
    expect(e?.fotos).toEqual([
      { puntoId: PUNTO, clave: CLAVE, capturadaEn: new Date('2026-12-01T15:00:00Z') },
    ]);
    // Resultados (con cifras de la vista), temas, respuestas y preguntas publicadas (T051).
    expect(e?.resultados.obra).toEqual({
      base: 25,
      pocasOpiniones: false,
      promedio: 4.2,
      distribucion: [0, 1, 2, 10, 12],
      temasTop: [{ temaId: 't1', cantidad: 9 }],
    });
    expect(e?.resultados.puntos['K7MPQ2RX']).toMatchObject({ base: 4, promedio: null });
    expect(e?.temas).toEqual([{ id: 't1', es: 'Ruido', en: 'Noise' }]);
    // El inglés solo entra si está aprobado.
    expect(e?.respuestas.map((r) => [r.id, r.textoEn, r.enAprobado])).toEqual([
      ['r1', 'Hello', true],
      ['r2', null, false],
    ]);
    expect(e?.preguntasFrecuentes).toEqual([
      { id: 'q1', preguntaEs: 'P', respuestaEs: 'R', preguntaEn: null, respuestaEn: null },
    ]);
    const deRespuestas = pedidos.filter((p) =>
      ['respuestas', 'preguntas_frecuentes'].includes(tabla(p) ?? ''),
    );
    expect(deRespuestas).toHaveLength(2);
    for (const p of deRespuestas) {
      const consulta = decodeURIComponent(p.url.search);
      expect(consulta).toContain('publicada');
      for (const privada of ['creada_por', 'cita_', 'captura_id', 'publicada_por']) {
        expect(consulta).not.toContain(privada);
      }
    }
    const leidas = new Set(pedidos.map(tabla));
    for (const privada of ['opiniones', 'comentarios', 'casos', 'propuestas', 'respuestas_caso']) {
      expect(leidas.has(privada)).toBe(false);
    }
    const capturas = pedidos.find((p) => tabla(p) === 'capturas');
    expect(decodeURIComponent(capturas?.url.search ?? '')).toContain('aprobada');
  });

  it('D-105: una obra inactiva no tiene entrada', async () => {
    const { opciones } = transporteFalso(() => ({
      estado: 200,
      cuerpo: [{ id: OBRA, cui: 'X', nombre: 'Obra', estado: 'inactiva', municipalidad_id: 'm1' }],
    }));
    expect(
      await new RepositorioPaginaPublicaPostgrest(opciones).entradaInstantanea(OBRA),
    ).toBeUndefined();
  });

  it('D-94: guardar con versión anterior actualiza solo si la versión coincide (CAS)', async () => {
    const ganado = transporteFalso(() => ({ estado: 200, cuerpo: [{ obra_id: OBRA }] }));
    expect(
      await new RepositorioPaginaPublicaPostgrest(ganado.opciones).guardar(
        OBRA,
        'DEMO-0001',
        datos,
        4,
      ),
    ).toBe(true);
    const p = ganado.pedidos[0];
    expect(p?.metodo).toBe('PATCH');
    expect(p?.url.search).toContain('version=eq.4');
    expect((p?.cuerpo as { version: number }).version).toBe(5);
    expect((p?.cuerpo as { sucia: boolean }).sucia).toBe(false);

    const perdido = transporteFalso(() => ({ estado: 200, cuerpo: [] }));
    expect(
      await new RepositorioPaginaPublicaPostgrest(perdido.opciones).guardar(
        OBRA,
        'DEMO-0001',
        datos,
        4,
      ),
    ).toBe(false);
  });

  it('D-94: guardar sin versión anterior inserta; si ya existe, devuelve false', async () => {
    const nuevo = transporteFalso(() => ({ estado: 201, cuerpo: [{}] }));
    expect(
      await new RepositorioPaginaPublicaPostgrest(nuevo.opciones).guardar(
        OBRA,
        'DEMO-0001',
        datos,
        null,
      ),
    ).toBe(true);
    expect(nuevo.pedidos[0]?.metodo).toBe('POST');
    expect((nuevo.pedidos[0]?.cuerpo as { version: number }).version).toBe(1);
    const repetido = transporteFalso(() => ({ estado: 409, cuerpo: { code: '23505' } }));
    expect(
      await new RepositorioPaginaPublicaPostgrest(repetido.opciones).guardar(
        OBRA,
        'DEMO-0001',
        datos,
        null,
      ),
    ).toBe(false);
  });

  it('D-94: marcarSucia solo toca las que no lo estaban', async () => {
    const { opciones, pedidos } = transporteFalso(() => ({ estado: 204 }));
    await new RepositorioPaginaPublicaPostgrest(opciones).marcarSucia(
      OBRA,
      new Date('2026-12-19T15:00:00Z'),
    );
    expect(pedidos[0]?.metodo).toBe('PATCH');
    expect(pedidos[0]?.url.search).toContain('sucia=eq.false');
    expect(pedidos[0]?.cuerpo).toEqual({ sucia: true, sucia_desde: '2026-12-19T15:00:00.000Z' });
  });

  it('D-94: un error de la base al guardar no filtra datos', async () => {
    const { opciones } = transporteFalso(() => ({
      estado: 500,
      cuerpo: { code: 'XX000', message: 'dato secreto' },
    }));
    await expect(
      new RepositorioPaginaPublicaPostgrest(opciones).guardar(OBRA, 'DEMO-0001', datos, 1),
    ).rejects.toBeInstanceOf(ErrorDatos);
  });

  it('D-96: RepositorioReducidas guarda, busca por clave y borra', async () => {
    const guardar = transporteFalso(() => ({ estado: 201 }));
    await new RepositorioReducidasPostgrest(guardar.opciones).guardar(CAPTURA, CLAVE, [480, 1280]);
    expect(guardar.pedidos[0]?.cuerpo).toEqual({
      captura_id: CAPTURA,
      clave: CLAVE,
      anchos: [480, 1280],
    });
    const buscar = transporteFalso(() => ({ estado: 200, cuerpo: [{ captura_id: CAPTURA }] }));
    expect(await new RepositorioReducidasPostgrest(buscar.opciones).porClave(CLAVE)).toEqual({
      capturaId: CAPTURA,
    });
    const vacio = transporteFalso(() => ({ estado: 200, cuerpo: [] }));
    expect(await new RepositorioReducidasPostgrest(vacio.opciones).porClave(CLAVE)).toBeUndefined();
    const borrar = transporteFalso(() => ({ estado: 204 }));
    await new RepositorioReducidasPostgrest(borrar.opciones).borrar(CAPTURA);
    expect(borrar.pedidos[0]?.metodo).toBe('DELETE');
  });

  it('D-96: aprobadasSinReducida pide solo aprobadas sin versión y respeta el límite', async () => {
    const { opciones, pedidos } = transporteFalso(() => ({
      estado: 200,
      cuerpo: [{ id: CAPTURA, objeto: 'aprobadas/a.webp' }],
    }));
    const r = await new RepositorioReducidasPostgrest(opciones).aprobadasSinReducida(50);
    expect(r).toEqual([{ capturaId: CAPTURA, objeto: 'aprobadas/a.webp' }]);
    const q = decodeURIComponent(pedidos[0]?.url.search ?? '');
    expect(q).toContain('aprobada');
    expect(q).toContain('50');
  });

  it('D-104: retirarCaptura revisa la municipalidad y retira solo una foto aprobada', async () => {
    const ajena = transporteFalso(() => ({ estado: 200, cuerpo: [] }));
    expect(
      await new RepositorioPanelPostgrest(ajena.opciones).retirarCaptura(
        { funcionarioId: 'f1' },
        CAPTURA,
        {
          motivo: 'Aparece una persona',
          municipalidadId: 'm1',
        },
      ),
    ).toBe(false);
    expect(ajena.pedidos.map(tabla)).toEqual(['v_panel_capturas_aprobadas']);

    const propia = transporteFalso((p) =>
      tabla(p) === 'capturas'
        ? { estado: 200, cuerpo: [{ id: CAPTURA }] }
        : { estado: 200, cuerpo: [{ id: CAPTURA }] },
    );
    expect(
      await new RepositorioPanelPostgrest(propia.opciones).retirarCaptura(
        { funcionarioId: 'f1' },
        CAPTURA,
        {
          motivo: 'Aparece una persona',
          municipalidadId: 'm1',
        },
      ),
    ).toBe(true);
    const patch = propia.pedidos.find((p) => p.metodo === 'PATCH');
    expect(patch?.url.search).toContain('estado=eq.aprobada');
    expect(patch?.cuerpo).toEqual({ estado: 'retirada', nota_interna: 'Aparece una persona' });
  });
});
