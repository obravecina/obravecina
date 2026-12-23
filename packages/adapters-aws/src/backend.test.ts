import type { InstantaneaPublica } from '@obravecina/ports';
import { describe, expect, it } from 'vitest';
import {
  ErrorDatos,
  RepositorioPanelAmplify,
  RepositorioReducidasAmplify,
  RepositorioPaginaPublicaAmplify,
  ProveedorClavesAmplify,
  RepositorioCapturasAmplify,
  RepositorioCasosAmplify,
  RepositorioCasosPanelAmplify,
  RepositorioPreguntasFrecuentesAmplify,
  RepositorioPropuestasAmplify,
  RepositorioPropuestasPublicoAmplify,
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
  it.each(['activa', 'terminada', 'sin área', 'inactiva', 'ausente'])(
    'FR-001 SC-001 área pública de obra %s',
    async (caso) => {
      const cui = '1234567';
      const estado = caso === 'sin área' ? 'activa' : caso;
      const area =
        caso === 'sin área'
          ? null
          : {
              type: 'Polygon',
              coordinates: [
                [
                  [0, 0],
                  [1, 0],
                  [0, 1],
                  [0, 0],
                ],
              ],
            };
      const fila = { cui, estado, area };
      const { opciones, pedidos } = transporteFalso(() => ({
        estado: 200,
        cuerpo: caso === 'ausente' ? [] : [fila],
      }));
      const resultado = await new RepositorioPuntosAmplify(opciones).areaDeObra(cui);
      expect(resultado).toEqual(['inactiva', 'ausente'].includes(caso) ? undefined : fila);
      expect(pedidos[0]?.url.searchParams.get('cui')).toBe('eq.' + cui);
    },
  );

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

describe('RepositorioPropuestasAmplify', () => {
  // El cliente lee el vencimiento del JWT: se arma uno con la forma correcta y sin firma real.
  const parte = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const jwt = `${parte({ alg: 'none', typ: 'JWT' })}.${parte({ sub: 'func-moderacion', role: 'authenticated', exp: 4_102_444_800 })}.firma`;
  const actor = { funcionarioId: 'func-moderacion', credencial: jwt };
  const decision = {
    estado: 'rechazada' as const,
    decididaEn: new Date('2026-12-19T10:00:00Z'),
    motivoRechazo: 'otro',
  };
  const conClave = (o: OpcionesBackendAmplify): OpcionesBackendAmplify => ({
    ...o,
    clavePublicable: 'clave-publicable',
  });

  it('FR-006: decide con la credencial del funcionario y solo desde en_revision', async () => {
    const { opciones, pedidos } = transporteFalso(() => ({ estado: 200, cuerpo: [{ id: 'x' }] }));
    const ok = await new RepositorioPropuestasAmplify(conClave(opciones)).decidirPropuesta(
      actor,
      'p1',
      decision,
    );
    expect(ok).toBe(true);
    const [p] = pedidos;
    expect(p?.metodo).toBe('PATCH');
    expect(p?.url.pathname).toBe('/rest/propuestas_punto');
    expect(p?.url.searchParams.get('estado')).toBe('eq.en_revision');
    expect(p?.cabeceras.get('authorization')).toBe(`Bearer ${jwt}`);
    expect(p?.cuerpo).toMatchObject({ estado: 'rechazada', decidida_por: 'func-moderacion' });
  });

  it('FR-007 D-59: la foto de la propuesta entra como captura revisada, con la credencial', async () => {
    const { opciones, pedidos } = transporteFalso(() => ({ estado: 201 }));
    await new RepositorioPropuestasAmplify(conClave(opciones)).crearCapturaDePropuesta(actor, {
      id: 'c1',
      puntoId: 'pt1',
      propuestaId: 'p1',
      capturadaEn: new Date('2026-12-18T10:00:00Z'),
      objeto: 'revisadas/p1.webp',
      enviadaEn: new Date('2026-12-19T10:00:00Z'),
      revisadaEn: new Date('2026-12-19T10:00:00Z'),
    });
    const [p] = pedidos;
    expect(p?.url.pathname).toBe('/rest/capturas');
    expect(p?.cabeceras.get('authorization')).toBe(`Bearer ${jwt}`);
    expect(p?.cuerpo).toMatchObject({
      origen: 'propuesta',
      estado: 'revisada',
      propuesta_id: 'p1',
      revisada_en: '2026-12-19T10:00:00.000Z',
    });
    expect(JSON.stringify(p?.cuerpo)).not.toContain('id_anonimo_dia');
  });

  it('FR-006: sin credencial del funcionario no decide', async () => {
    const { opciones } = transporteFalso(() => ({ estado: 200, cuerpo: [] }));
    await expect(
      new RepositorioPropuestasAmplify(conClave(opciones)).decidirPropuesta(
        { funcionarioId: 'f' },
        'p1',
        decision,
      ),
    ).rejects.toBeInstanceOf(ErrorDatos);
  });

  it('FR-012: el disparador del máximo se traduce a obra_en_maximo', async () => {
    const { opciones } = transporteFalso(() => ({
      estado: 400,
      cuerpo: { code: '23514', message: 'máximo' },
    }));
    const repo = new RepositorioPropuestasAmplify(conClave(opciones));
    expect(await repo.cambiarEstadoPunto(actor, 'a', 'activo')).toBe('obra_en_maximo');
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
  });

  it('FR-026: distingue máximo bajo los activos de un valor fuera de rango', async () => {
    const bajo = transporteFalso(() => ({
      estado: 400,
      cuerpo: { code: '23514', message: 'el máximo no puede ser menor que los puntos activos (4)' },
    }));
    const rango = transporteFalso(() => ({
      estado: 400,
      cuerpo: { code: '23514', message: 'valor fuera del rango' },
    }));
    expect(
      await new RepositorioPropuestasAmplify(conClave(bajo.opciones)).cambiarMaximoPuntos(
        actor,
        'm',
        'o',
        2,
      ),
    ).toBe('maximo_bajo_activos');
    expect(
      await new RepositorioPropuestasAmplify(conClave(rango.opciones)).cambiarMaximoPuntos(
        actor,
        'm',
        'o',
        99,
      ),
    ).toBe('fuera_de_rango');
  });

  it('D-62: la consulta por código usa solo hashes y devuelve solo el estado', async () => {
    const { opciones, pedidos } = transporteFalso(() => ({
      estado: 200,
      cuerpo: [
        {
          codigo_hash: 'h1',
          estado: 'aprobada',
          motivo_rechazo: null,
          punto_id: 'pt',
          archivada_en: '2027-03-01T00:00:00Z',
        },
      ],
    }));
    const r = await new RepositorioPropuestasAmplify(opciones).estadoPropuestasPorCodigo(['h1']);
    expect(r).toEqual([
      { codigoHash: 'h1', estado: 'aprobada', motivoRechazo: null, puntoId: 'pt', archivada: true },
    ]);
    expect(pedidos[0]?.url.searchParams.get('select')).not.toMatch(/lat|lng|motivo_vecino|objeto/);
  });

  it('D-61: el cupo usado se lee del id anónimo de la semana', async () => {
    const { opciones } = transporteFalso(() => ({ estado: 200, cuerpo: [] }));
    expect(await new RepositorioPropuestasAmplify(opciones).cupoPropuestaUsado('x')).toBe(false);
  });
});

describe('RepositorioPropuestasPublicoAmplify', () => {
  it('FR-011 D-67: confirma con una sola llamada a la función de la base', async () => {
    const { opciones, pedidos } = transporteFalso(() => ({ estado: 200, cuerpo: 'ok' }));
    const r = await new RepositorioPropuestasPublicoAmplify(opciones).confirmar(
      '00000000-0000-4000-8000-000000000001',
      { idAnonimoSemana: 'x'.repeat(43), obraId: 'o1', semana: '2026-12-14' },
      [{ id: 'a', marca: { tipo: 'propuesta', id: 'b' } }],
    );
    expect(r).toBe('ok');
    expect(pedidos).toHaveLength(1);
    expect(pedidos[0]?.url.pathname).toBe('/rest/rpc/confirmar_propuesta');
    expect(pedidos[0]?.cuerpo).toMatchObject({
      p_marcas: [{ id: 'a', tipo: 'propuesta', ref: 'b' }],
    });
  });

  it('FR-011: traduce cupo_usado', async () => {
    const { opciones } = transporteFalso(() => ({ estado: 200, cuerpo: 'cupo_usado' }));
    expect(
      await new RepositorioPropuestasPublicoAmplify(opciones).confirmar(
        '00000000-0000-4000-8000-000000000001',
        { idAnonimoSemana: 'x'.repeat(43), obraId: 'o1', semana: '2026-12-14' },
        [],
      ),
    ).toBe('cupo_usado');
  });

  it('D-67: vencer reservas borra las filas y devuelve sus objetos', async () => {
    const { opciones, pedidos } = transporteFalso(() => ({
      estado: 200,
      cuerpo: [{ objeto: 'cuarentena/a' }],
    }));
    expect(
      await new RepositorioPropuestasPublicoAmplify(opciones).vencerReservas(
        new Date('2026-12-15T10:00:00Z'),
      ),
    ).toEqual(['cuarentena/a']);
    expect(pedidos[0]?.metodo).toBe('DELETE');
    expect(pedidos[0]?.url.searchParams.get('estado')).toBe('eq.reservada');
  });

  it('D-61: borra los cupos de semanas anteriores y los cuenta', async () => {
    const { opciones } = transporteFalso(() => ({
      estado: 200,
      cuerpo: [{ id_anonimo_semana: 'a' }],
    }));
    expect(
      await new RepositorioPropuestasPublicoAmplify(opciones).borrarCuposAnteriores('2026-11-30'),
    ).toBe(1);
  });
});

describe('Casos (006) con la Data API', () => {
  const parte = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const jwt = `${parte({ alg: 'none', typ: 'JWT' })}.${parte({ sub: 'func-moderacion', role: 'authenticated', exp: 4_102_444_800 })}.firma`;
  const actor = { funcionarioId: 'func-moderacion', credencial: jwt };
  const conClave = (o: OpcionesBackendAmplify): OpcionesBackendAmplify => ({
    ...o,
    clavePublicable: 'clave-publicable',
  });
  const HASH = 'a'.repeat(43);
  const UUID1 = '00000000-0000-4000-8000-000000000001';

  it('FR-011: el alta guarda solo las columnas de data-model.md, sin contacto ni token', async () => {
    const { opciones, pedidos } = transporteFalso(() => ({ estado: 201, cuerpo: [{ id: UUID1 }] }));
    const r = await new RepositorioCasosAmplify(opciones).crear({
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
  });

  it('FR-014: el cupo es atómico en la base (rpc tomar_cupo_caso)', async () => {
    const { opciones, pedidos } = transporteFalso(() => ({ estado: 200, cuerpo: true }));
    const ok = await new RepositorioCasosAmplify(opciones).tomarCupo({
      idAnonimoDia: HASH,
      dia: '2026-12-18',
      maximo: 3,
    });
    expect(ok).toBe(true);
    expect(pedidos[0]?.url.pathname).toBe('/rest/rpc/tomar_cupo_caso');
    expect(pedidos[0]?.cuerpo).toEqual({ p_id: HASH, p_dia: '2026-12-18', p_maximo: 3 });
  });

  it('FR-003: pide como mucho 20 hashes válidos a v_caso_publico', async () => {
    const { opciones, pedidos } = transporteFalso(() => ({ estado: 200, cuerpo: [] }));
    const repo = new RepositorioCasosAmplify(opciones);
    expect(await repo.estadoPorCodigos(['mal'])).toEqual([]);
    expect(pedidos).toHaveLength(0);
    await repo.estadoPorCodigos(Array.from({ length: 30 }, (_, i) => String(i).padStart(43, 'x')));
    expect(pedidos[0]?.url.pathname).toBe('/rest/v_caso_publico');
    expect((pedidos[0]?.url.searchParams.get('codigo_hash') ?? '').split(',')).toHaveLength(20);
  });

  it('FR-012: la reacción pasa por la función reaccionar_caso', async () => {
    const { opciones, pedidos } = transporteFalso(() => ({ estado: 200, cuerpo: 'ok' }));
    expect(
      await new RepositorioCasosAmplify(opciones).reaccionar(HASH, UUID1, 'no_me_sirvio'),
    ).toBe('ok');
    expect(pedidos[0]?.url.pathname).toBe('/rest/rpc/reaccionar_caso');
  });

  it('FR-026: borrar vencidos filtra por borrar_en y cuenta filas', async () => {
    const { opciones, pedidos } = transporteFalso(() => ({ estado: 200, cuerpo: [{ id: 1 }] }));
    expect(
      await new RepositorioCasosAmplify(opciones).borrarVencidos(new Date('2026-12-18T00:00:00Z')),
    ).toBe(1);
    expect(pedidos[0]?.metodo).toBe('DELETE');
    expect(pedidos[0]?.url.searchParams.get('borrar_en')).toBe('lt.2026-12-18T00:00:00.000Z');
  });

  it('FR-011 FR-020 SC-003 la cola mapea plazo y ficha', async () => {
    const fecha = '2026-12-23T00:00:00Z';
    const { opciones, pedidos } = transporteFalso(() => ({
      estado: 200,
      cuerpo: [
        { vence_en: fecha, tiene_ficha: true },
        { vence_en: null, tiene_ficha: false },
      ],
    }));
    const filas = await new RepositorioCasosPanelAmplify(opciones).cola('m1', 'o1', true);
    expect(pedidos[0]?.url.searchParams.get('select')).toContain('vence_en,tiene_ficha');
    expect(filas).toMatchObject([
      { venceEn: new Date(fecha), tieneFicha: true },
      { venceEn: null, tieneFicha: false },
    ]);
  });
  it('FR-028: la cola sin permiso para sensibles filtra vía y marca, y no pide codigo_hash', async () => {
    const { opciones, pedidos } = transporteFalso(() => ({ estado: 200, cuerpo: [] }));
    const repo = new RepositorioCasosPanelAmplify(opciones);
    await repo.cola('m1', 'o1', false);
    await repo.cola('m1', 'o1', true);
    expect(pedidos[0]?.url.pathname).toBe('/rest/v_panel_casos');
    expect(pedidos[0]?.url.searchParams.get('via')).toBe('eq.consulta');
    expect(pedidos[0]?.url.searchParams.get('marca')).toBe('is.null');
    expect(pedidos[1]?.url.searchParams.get('via')).toBeNull();
    expect(pedidos[0]?.url.searchParams.get('select')).not.toContain('codigo_hash');
  });

  it('FR-027: responder va con la credencial del funcionario y la base decide', async () => {
    const { opciones, pedidos } = transporteFalso(() => ({ estado: 200, cuerpo: 'ok' }));
    const r = await new RepositorioCasosPanelAmplify(conClave(opciones)).responder(actor, UUID1, {
      texto: 'Hola',
      idioma: 'es',
      origen: 'persona',
      borradorId: null,
    });
    expect(r).toBe('ok');
    expect(pedidos[0]?.url.pathname).toBe('/rest/rpc/responder_caso');
    expect(pedidos[0]?.cabeceras.get('authorization')).toBe(`Bearer ${jwt}`);
  });

  it('FR-027: sin credencial del funcionario no escribe', async () => {
    const { opciones } = transporteFalso(() => ({ estado: 200, cuerpo: 'ok' }));
    await expect(
      new RepositorioCasosPanelAmplify(conClave(opciones)).responder(
        { funcionarioId: 'x' },
        UUID1,
        {
          texto: 'Hola',
          idioma: 'es',
          origen: 'persona',
          borradorId: null,
        },
      ),
    ).rejects.toBeInstanceOf(ErrorDatos);
  });

  it('FR-020: un borrador que la base rechaza (check) da no_permitido', async () => {
    const { opciones } = transporteFalso(() => ({ estado: 400, cuerpo: { code: '23514' } }));
    const r = await new RepositorioCasosPanelAmplify(opciones).guardarBorrador(UUID1, {
      texto: 'x',
      idioma: 'es',
      fueraDeTema: false,
      modelo: 'm',
      promptVersion: 'v1',
      fuentes: [],
    });
    expect(r).toBe('no_permitido');
  });

  it('D-85: un caso sensible o archivado (check) da no_permitido y el resultado no lleva el id del caso', async () => {
    const { opciones } = transporteFalso((p) =>
      p.url.pathname === '/rest/casos'
        ? { estado: 200, cuerpo: [{ id: UUID1 }] }
        : { estado: 400, cuerpo: { code: '23514' } },
    );
    expect(
      await new RepositorioPreguntasFrecuentesAmplify(opciones).publicarDesdeCaso(
        actor,
        UUID1,
        'P',
        'R',
      ),
    ).toBe('no_permitido');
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
    const fila = await new RepositorioPaginaPublicaAmplify(opciones).leer('DEMO-0001');
    expect(fila?.version).toBe(3);
    expect(fila?.sucia).toBe(true);
    expect(fila?.suciaDesde).toEqual(new Date('2026-12-19T15:01:00Z'));
    expect(pedidos.map(tabla)).toEqual(['instantaneas_publicas']);
    expect(decodeURIComponent(pedidos[0]?.url.search ?? '')).toContain('in.(activa,terminada)');
  });

  it('D-93: sin fila, leer devuelve undefined', async () => {
    const { opciones } = transporteFalso(() => ({ estado: 200, cuerpo: [] }));
    expect(await new RepositorioPaginaPublicaAmplify(opciones).leer('NO-EXISTE')).toBeUndefined();
  });

  it('010 FR-015: listar pide instantaneas_publicas visibles, por CUI, con cursor y sin marcas', async () => {
    const { opciones, pedidos } = transporteFalso(() => ({
      estado: 200,
      cuerpo: [
        { datos, version: 2, generada_en: '2026-12-19T15:00:00Z', obras: { estado: 'activa' } },
      ],
    }));
    const filas = await new RepositorioPaginaPublicaAmplify(opciones).listar('1000001', 13);
    expect(filas).toHaveLength(1);
    expect(filas[0]?.version).toBe(2);
    expect(filas[0]?.sucia).toBe(false);
    expect(filas[0]?.suciaDesde).toBeNull();
    expect(pedidos.map(tabla)).toEqual(['instantaneas_publicas']);
    const q = decodeURIComponent(pedidos[0]?.url.search ?? '');
    expect(q).toContain('in.(activa,terminada)');
    expect(q).toContain('cui=gt.1000001');
    expect(q).toContain('order=cui.asc');
    expect(q).toContain('limit=13');
    expect(q).not.toContain('sucia');
  });

  it('010 FR-015: sin cursor no filtra por cui, y un fallo es ErrorDatos', async () => {
    const { opciones, pedidos } = transporteFalso(() => ({ estado: 200, cuerpo: [] }));
    expect(await new RepositorioPaginaPublicaAmplify(opciones).listar(undefined, 5)).toEqual([]);
    expect(decodeURIComponent(pedidos[0]?.url.search ?? '')).not.toContain('cui=gt');
    const roto = transporteFalso(() => ({ estado: 500, cuerpo: { code: 'XX000' } }));
    await expect(
      new RepositorioPaginaPublicaAmplify(roto.opciones).listar(undefined, 5),
    ).rejects.toBeInstanceOf(ErrorDatos);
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
          return { estado: 200, cuerpo: [{ nombre: 'Municipalidad', es_demostracion: true }] };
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
        case 'borrados_por_plazo':
          return { estado: 200, cuerpo: [] };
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
    const e = await new RepositorioPaginaPublicaAmplify(opciones).entradaInstantanea(OBRA);
    expect(e?.obra).toEqual({
      cui: 'DEMO-0001',
      nombre: 'Obra',
      estado: 'activa',
      municipalidad: 'Municipalidad',
      demostracion: true,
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
      await new RepositorioPaginaPublicaAmplify(opciones).entradaInstantanea(OBRA),
    ).toBeUndefined();
  });

  it('D-94: guardar con versión anterior actualiza solo si la versión coincide (CAS)', async () => {
    const ganado = transporteFalso(() => ({ estado: 200, cuerpo: [{ obra_id: OBRA }] }));
    expect(
      await new RepositorioPaginaPublicaAmplify(ganado.opciones).guardar(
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
      await new RepositorioPaginaPublicaAmplify(perdido.opciones).guardar(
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
      await new RepositorioPaginaPublicaAmplify(nuevo.opciones).guardar(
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
      await new RepositorioPaginaPublicaAmplify(repetido.opciones).guardar(
        OBRA,
        'DEMO-0001',
        datos,
        null,
      ),
    ).toBe(false);
  });

  it('D-94: marcarSucia solo toca las que no lo estaban', async () => {
    const { opciones, pedidos } = transporteFalso(() => ({ estado: 204 }));
    await new RepositorioPaginaPublicaAmplify(opciones).marcarSucia(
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
      new RepositorioPaginaPublicaAmplify(opciones).guardar(OBRA, 'DEMO-0001', datos, 1),
    ).rejects.toBeInstanceOf(ErrorDatos);
  });

  it('D-96: RepositorioReducidas guarda, busca por clave y borra', async () => {
    const guardar = transporteFalso(() => ({ estado: 201 }));
    await new RepositorioReducidasAmplify(guardar.opciones).guardar(CAPTURA, CLAVE, [480, 1280]);
    expect(guardar.pedidos[0]?.cuerpo).toEqual({
      captura_id: CAPTURA,
      clave: CLAVE,
      anchos: [480, 1280],
    });
    const buscar = transporteFalso(() => ({ estado: 200, cuerpo: [{ captura_id: CAPTURA }] }));
    expect(await new RepositorioReducidasAmplify(buscar.opciones).porClave(CLAVE)).toEqual({
      capturaId: CAPTURA,
    });
    const vacio = transporteFalso(() => ({ estado: 200, cuerpo: [] }));
    expect(await new RepositorioReducidasAmplify(vacio.opciones).porClave(CLAVE)).toBeUndefined();
    const borrar = transporteFalso(() => ({ estado: 204 }));
    await new RepositorioReducidasAmplify(borrar.opciones).borrar(CAPTURA);
    expect(borrar.pedidos[0]?.metodo).toBe('DELETE');
  });

  it('D-96: aprobadasSinReducida pide solo aprobadas sin versión y respeta el límite', async () => {
    const { opciones, pedidos } = transporteFalso(() => ({
      estado: 200,
      cuerpo: [{ id: CAPTURA, objeto: 'aprobadas/a.webp' }],
    }));
    const r = await new RepositorioReducidasAmplify(opciones).aprobadasSinReducida(50);
    expect(r).toEqual([{ capturaId: CAPTURA, objeto: 'aprobadas/a.webp' }]);
    const q = decodeURIComponent(pedidos[0]?.url.search ?? '');
    expect(q).toContain('aprobada');
    expect(q).toContain('50');
  });

  it('D-104: retirarCaptura revisa la municipalidad y retira solo una foto aprobada', async () => {
    const ajena = transporteFalso(() => ({ estado: 200, cuerpo: [] }));
    expect(
      await new RepositorioPanelAmplify(ajena.opciones).retirarCaptura(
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
      await new RepositorioPanelAmplify(propia.opciones).retirarCaptura(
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

describe('motivoDeDisparador (009, D-140)', () => {
  it('traduce el prefijo estable del mensaje del disparador', async () => {
    const { motivoDeDisparador } = await import('./backend.js');
    expect(motivoDeDisparador({ message: 'fuera_de_rango: 12 no cabe entre 1 y 8' })).toBe(
      'fuera_de_rango',
    );
    expect(
      motivoDeDisparador({
        message: 'maximo_bajo_activos: 2 es menor que los puntos activos (3)',
      }),
    ).toBe('maximo_bajo_activos');
    expect(motivoDeDisparador({ message: 'otra cosa: x' })).toBeUndefined();
    expect(motivoDeDisparador({ message: 'fuera_de_rango sin dos puntos' })).toBeUndefined();
  });
});
