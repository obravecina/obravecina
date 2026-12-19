import { describe, expect, it } from 'vitest';
import {
  ErrorDatos,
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
