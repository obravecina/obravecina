import { describe, expect, it } from 'vitest';
import type { NuevoCaso, PuntoFoto } from '@obravecina/ports';
import {
  probarAlmacenFotos,
  probarIdentidadFuncionarios,
  probarProveedorClaves,
  probarRegistroCron,
  probarRepositorioCapturas,
  probarRepositorioPuntos,
} from '../../../tests/contrato/puertos.js';
import {
  RepositorioCasosEnMemoria,
  RepositorioPropuestasEnMemoria,
  AlmacenFotosEnMemoria,
  ProveedorClavesEnMemoria,
  RegistroCronEnMemoria,
  RelojFijo,
  RepositorioCapturasEnMemoria,
  RepositorioOpinionesEnMemoria,
  IdentidadEnMemoria,
  RepositorioPuntosEnMemoria,
} from './memoria.js';

const punto: PuntoFoto = {
  id: '00000000-0000-4000-8000-000000000001',
  obraId: '00000000-0000-4000-8000-000000000002',
  codigo: 'DEMO2345',
  nombrePublico: 'Esquina de demostración',
  lat: -12.1,
  lng: -77.0,
  radioM: 25,
  rumboRef: 90,
  inclinacionRef: 0,
  estado: 'activo',
  fotoReferenciaId: null,
};

probarRepositorioPuntos('memoria', async () => ({
  repo: new RepositorioPuntosEnMemoria([punto]),
  codigoExistente: punto.codigo,
}));

probarRepositorioCapturas('memoria', async () => ({
  repo: new RepositorioCapturasEnMemoria(),
  puntoId: punto.id,
}));

probarAlmacenFotos('memoria', async () => {
  const almacen = new AlmacenFotosEnMemoria();
  return {
    almacen,
    subir: (s, c, t) => almacen.subir(s, c, t),
    descargar: (url) => almacen.descargar(url),
  };
});

probarProveedorClaves('memoria', async () => ({ proveedor: new ProveedorClavesEnMemoria() }));
probarRegistroCron('memoria', async () => ({ registro: new RegistroCronEnMemoria() }));

const DURACION_SESION_S = 12 * 60 * 60;

probarIdentidadFuncionarios('memoria', async () => {
  const reloj = new RelojFijo(new Date('2026-12-17T15:00:00Z'));
  const identidad = new IdentidadEnMemoria({
    ahora: () => reloj.ahora(),
    duracionSesionSegundos: DURACION_SESION_S,
  });
  identidad.registrar({
    id: 'func-memoria',
    correo: 'moderacion@example.test',
    nombre: 'Funcionaria de prueba',
    contrasena: 'clave-de-prueba-12',
    codigo: '123456',
  });
  identidad.registrar({
    id: 'func-demo-memoria',
    correo: 'demostracion@example.test',
    nombre: 'Cuenta de demostración',
    contrasena: 'clave-demo-prueba',
    demostracion: true,
  });
  return {
    identidad,
    funcionarioId: 'func-memoria',
    correo: 'moderacion@example.test',
    contrasena: 'clave-de-prueba-12',
    codigo: '123456',
    duracionSesionSegundos: DURACION_SESION_S,
    avanzar: (ms) => reloj.avanzar(ms),
    sesionesGuardadas: () => identidad.sesionesGuardadas(),
  };
});

describe('RelojFijo', () => {
  it('solo avanza cuando se le pide', () => {
    const reloj = new RelojFijo(new Date(Date.UTC(2026, 11, 15)));
    const antes = reloj.ahora().getTime();
    reloj.avanzar(1000);
    expect(reloj.ahora().getTime() - antes).toBe(1000);
  });
});

describe('RepositorioOpinionesEnMemoria', () => {
  it('FR-006: rechaza una segunda opinión con el mismo id semanal (principio V)', async () => {
    const repo = new RepositorioOpinionesEnMemoria();
    const opinion = {
      puntoId: 'p1',
      obraId: 'o1',
      semana: '2026-12-14',
      calificacion: 4,
      temas: [],
      comentario: null,
      comentarioTuvoOcultamiento: false,
      estadoComentario: null,
      idAnonimoSemana: 'hash-semana-demo',
    } as const;
    expect((await repo.registrar(opinion)).ok).toBe(true);
    expect(await repo.registrar({ ...opinion, calificacion: 1 })).toEqual({
      ok: false,
      motivo: 'ya_opino_esta_semana',
    });
    expect(await repo.contarPorPunto('p1')).toBe(1);
  });
});

describe('RepositorioPropuestasEnMemoria', () => {
  const actor = { funcionarioId: 'f1' };
  const nuevo = (id: string) => ({
    id,
    obraId: 'o1',
    codigo: 'PRB2345A',
    nombrePublico: 'Punto',
    lat: -12.05,
    lng: -77.04,
    radioM: 25,
    rumboRef: 90,
    inclinacionRef: 0,
  });
  const crear = () =>
    new RepositorioPropuestasEnMemoria(new Map([['o1', 'm1']]), { maximoDefecto: 3 });

  it('SC-006: el máximo se aplica al crear y al reactivar', async () => {
    const repo = crear();
    expect(await repo.crearPunto(actor, nuevo('a'))).toBe('creado');
    expect(await repo.crearPunto(actor, nuevo('b'))).toBe('creado');
    expect(await repo.crearPunto(actor, nuevo('c'))).toBe('creado');
    expect(await repo.crearPunto(actor, nuevo('d'))).toBe('obra_en_maximo');
    expect(await repo.cambiarEstadoPunto(actor, 'c', 'inactivo')).toBe('ok');
    expect(await repo.crearPunto(actor, nuevo('d'))).toBe('creado');
    expect(await repo.cambiarEstadoPunto(actor, 'c', 'activo')).toBe('obra_en_maximo');
    expect(await repo.cambiarEstadoPunto(actor, 'zzz', 'activo')).toBe('no_encontrado');
  });

  it('FR-026: el máximo no baja de los puntos activos ni sale del rango', async () => {
    const repo = crear();
    for (const id of ['a', 'b', 'c']) await repo.crearPunto(actor, nuevo(id));
    expect(await repo.cambiarMaximoPuntos(actor, 'm1', 'o1', 99)).toBe('fuera_de_rango');
    expect(await repo.cambiarMaximoPuntos(actor, 'm1', 'o1', 3)).toBe('ok');
    expect(await repo.cambiarMaximoPuntos(actor, 'otra', 'o1', 5)).toBe('fuera_de_rango');
    expect(await repo.maximoPuntos('m1', 'o1')).toEqual({ maximo: 3, activos: 3 });
    expect(await repo.maximoPuntos('otra', 'o1')).toBeNull();
  });

  it('FR-006: una propuesta se decide una sola vez', async () => {
    const repo = crear();
    repo.sembrarPropuesta({
      id: 'p1',
      obraId: 'o1',
      municipalidadId: 'm1',
      estado: 'en_revision',
      lat: -12.05,
      lng: -77.04,
      rumbo: 90,
      rumboOrigen: 'mapa',
      inclinacion: null,
      motivoVecino: null,
      capturadaEn: new Date(0),
      objeto: null,
      fotoEstado: 'en_cuarentena',
      duplicadoPuntoId: null,
      duplicadoPuntoNombre: null,
      duplicadoPropuestaId: null,
      areaRevisar: false,
      areaNoCumple: null,
      motivoRechazo: null,
      puntoId: null,
      ajustada: false,
      decididaPor: null,
      decididaEn: null,
      archivadaEn: null,
      creadaEn: new Date(0),
      atrasadaDias: 7,
      notaRechazoMax: 280,
      codigoHash: 'h1',
    });
    expect((await repo.colaPropuestas('m1', 'o1')).length).toBe(1);
    const decision = {
      estado: 'rechazada' as const,
      decididaEn: new Date(1),
      motivoRechazo: 'otro',
    };
    expect(await repo.decidirPropuesta(actor, 'p1', decision)).toBe(true);
    expect(await repo.decidirPropuesta(actor, 'p1', decision)).toBe(false);
    expect((await repo.colaPropuestas('m1', 'o1')).length).toBe(0);
    expect(await repo.estadoPropuestasPorCodigo(['h1', 'desconocido'])).toEqual([
      {
        codigoHash: 'h1',
        estado: 'rechazada',
        motivoRechazo: 'otro',
        puntoId: null,
        archivada: false,
      },
    ]);
  });

  it('D-61: el cupo se consulta por id anónimo de la semana', async () => {
    const repo = crear();
    expect(await repo.cupoPropuestaUsado('x')).toBe(false);
    repo.sembrarCupo('x');
    expect(await repo.cupoPropuestaUsado('x')).toBe(true);
  });
});

describe('RepositorioCasosEnMemoria (006)', () => {
  const ok = <T>(v: T | null | undefined): T => {
    if (v === null || v === undefined) throw new Error('falta un valor de la prueba');
    return v;
  };
  const OBRA = { id: 'o1', municipalidadId: 'm1', cui: 'CUI-1', nombre: 'Obra uno' };
  const H = (c: string) => c.repeat(43);
  const actor = { funcionarioId: 'func-1' };
  const nuevo = (hash: string, extra: Partial<NuevoCaso> = {}): NuevoCaso => ({
    obraId: 'o1',
    codigoHash: hash,
    via: 'consulta',
    pregunta: '¿Cuándo termina?',
    idioma: 'es',
    marca: null,
    barrera: null,
    requierePersona: false,
    casoAnteriorHash: null,
    ...extra,
  });
  const crearRepo = (ahora = () => new Date('2026-12-18T12:00:00Z')) => {
    const repo = new RepositorioCasosEnMemoria({ ahora });
    repo.sembrarObra({
      ...OBRA,
      ficha: {
        queSeConstruye: 'Parque',
        ejecutor: 'Ejecutor',
        monto: 1,
        moneda: 'PEN',
        plazoInicio: '2026-01-01',
        plazoFin: '2026-12-31',
        avancePct: 10,
        fuente: 'Datos de demostración',
        datosAl: new Date('2026-12-01T00:00:00Z'),
      },
    });
    repo.sembrarObra({ id: 'o2', municipalidadId: 'm1', cui: 'CUI-2', nombre: 'Obra dos' });
    return repo;
  };
  const borrador = {
    texto: 'Borrador',
    idioma: 'es' as const,
    fueraDeTema: false,
    modelo: 'm',
    promptVersion: 'v1',
    fuentes: ['ficha'],
  };

  it('FR-004: la obra con ficha la trae con su fecha y la que no tiene, null', async () => {
    const repo = crearRepo();
    expect((await repo.obraParaCaso('CUI-1'))?.ficha?.datosAl).toEqual(
      new Date('2026-12-01T00:00:00Z'),
    );
    expect((await repo.obraParaCaso('CUI-2'))?.ficha).toBeNull();
    expect(await repo.obraParaCaso('NO-EXISTE')).toBeUndefined();
  });

  it('FR-014: el cupo diario se agota y se reinicia al borrar los días anteriores', async () => {
    const repo = crearRepo();
    const cupo = { idAnonimoDia: H('z'), dia: '2026-12-17', maximo: 2 };
    expect([
      await repo.tomarCupo(cupo),
      await repo.tomarCupo(cupo),
      await repo.tomarCupo(cupo),
    ]).toEqual([true, true, false]);
    expect(await repo.borrarCuposAnteriores('2026-12-18')).toBe(1);
    expect(await repo.tomarCupo({ ...cupo, dia: '2026-12-18' })).toBe(true);
  });

  it('FR-010 y FR-012: borrador, respuesta aprobada y "Me sirvió" cierran el caso', async () => {
    const repo = crearRepo();
    const { resultado } = await repo.crear(nuevo(H('a')));
    expect(resultado).toBe('ok');
    const [c] = await repo.cola('m1', 'o1', false);
    expect(c?.estado).toBe('abierto');
    const b = await repo.guardarBorrador(ok(c).id, borrador);
    expect(b).not.toBe('no_permitido');
    expect((await repo.detalle('m1', ok(c).id, false))?.estado).toBe('en_revision');
    const r = await repo.responder(actor, ok(c).id, {
      texto: 'Termina en marzo.',
      idioma: 'es',
      origen: 'borrador',
      borradorId: (b as { id: string }).id,
    });
    expect(r).toBe('ok');
    const [publico] = await repo.estadoPorCodigos([H('a'), H('q')]);
    expect(publico?.estado).toBe('respondido');
    expect(await repo.reaccionar(H('a'), ok(ok(publico).respuesta).id, 'me_sirvio')).toBe('ok');
    expect((await repo.estadoPorCodigos([H('a')]))[0]?.estado).toBe('cerrado');
    expect(await repo.reaccionar(H('a'), ok(ok(publico).respuesta).id, 'me_sirvio')).toBe(
      'no_encontrado',
    );
  });

  it('FR-019 y FR-020: ningún borrador para un caso con marca ni que requiere persona', async () => {
    const repo = crearRepo();
    await repo.crear(nuevo(H('b'), { marca: 'sensible', barrera: 'lista', requierePersona: true }));
    const [c] = await repo.cola('m1', 'o1', true);
    expect(await repo.guardarBorrador(ok(c).id, borrador)).toBe('no_permitido');
    expect(
      await repo.responder(actor, ok(c).id, {
        texto: 'x',
        idioma: 'es',
        origen: 'borrador',
        borradorId: 'b',
      }),
    ).toBe('no_permitido');
    await expect(repo.crear(nuevo(H('c'), { via: 'denuncia' }))).rejects.toThrow();
  });

  it('FR-028: la cola sin sensibles no los ve y los totales no traen texto', async () => {
    const repo = crearRepo();
    await repo.crear(nuevo(H('a')));
    await repo.crear(nuevo(H('b'), { via: 'denuncia', barrera: 'boton', requierePersona: true }));
    expect((await repo.cola('m1', 'o1', false)).map((c) => c.via)).toEqual(['consulta']);
    expect((await repo.cola('m1', 'o1', true)).map((c) => c.via)).toEqual(['denuncia', 'consulta']);
    expect(
      await repo.detalle('m1', ok((await repo.cola('m1', 'o1', true))[0]).id, false),
    ).toBeNull();
    expect(
      await repo.detalle('otra', ok((await repo.cola('m1', 'o1', true))[0]).id, true),
    ).toBeNull();
    expect(JSON.stringify(await repo.totales('m1', 'o1'))).not.toContain('cobro');
  });

  it('FR-012: "No me sirvió" pasa a atención personal y requiere persona para siempre', async () => {
    const repo = crearRepo();
    await repo.crear(nuevo(H('a')));
    const [c] = await repo.cola('m1', 'o1', false);
    await repo.responder(actor, ok(c).id, {
      texto: 'Hola',
      idioma: 'es',
      origen: 'persona',
      borradorId: null,
    });
    const [p] = await repo.estadoPorCodigos([H('a')]);
    expect(await repo.reaccionar(H('a'), ok(ok(p).respuesta).id, 'no_me_sirvio')).toBe('ok');
    const d = await repo.detalle('m1', ok(c).id, false);
    expect(d?.estado).toBe('atencion_personal');
    expect(d?.requierePersona).toBe(true);
    expect(await repo.guardarBorrador(ok(c).id, borrador)).toBe('no_permitido');
  });

  it('FR-026: el cierre fija borrar_en y el borrado de vencidos quita el caso y su vínculo', async () => {
    let ahora = new Date('2026-12-01T00:00:00Z');
    const repo = crearRepo(() => ahora);
    await repo.crear(nuevo(H('a')));
    const [c] = await repo.cola('m1', 'o1', false);
    expect(await repo.archivar(actor, ok(c).id, 'spam', null)).toBe('ok');
    expect(await repo.archivar(actor, ok(c).id, 'spam', null)).toBe('estado_invalido');
    await repo.crear(nuevo(H('b'), { casoAnteriorHash: H('a') }));
    expect(repo.casoPorHash(H('b'))?.casoAnteriorId).toBe(ok(c).id);
    expect(await repo.borrarVencidos(new Date('2027-01-01T00:00:00Z'))).toBe(0);
    ahora = new Date('2027-03-02T00:00:00Z');
    expect(await repo.borrarVencidos(ahora)).toBe(1);
    expect(await repo.estadoPorCodigos([H('a')])).toEqual([]);
    expect(repo.casoPorHash(H('b'))?.casoAnteriorId).toBeNull();
  });

  it('FR-012: cierra sin reacción lo respondido antes del límite', async () => {
    const repo = crearRepo();
    await repo.crear(nuevo(H('a')));
    const [c] = await repo.cola('m1', 'o1', false);
    await repo.responder(actor, ok(c).id, {
      texto: 'Hola',
      idioma: 'es',
      origen: 'persona',
      borradorId: null,
    });
    expect(await repo.cerrarSinReaccion(new Date('2026-12-01T00:00:00Z'))).toBe(0);
    expect(await repo.cerrarSinReaccion(new Date('2026-12-30T00:00:00Z'))).toBe(1);
  });

  it('FR-024: la pregunta frecuente no guarda el caso y no sale de uno sensible o archivado', async () => {
    const repo = crearRepo();
    await repo.crear(nuevo(H('a')));
    await repo.crear(nuevo(H('b')));
    await repo.crear(nuevo(H('c'), { marca: 'peligro', barrera: 'boton', requierePersona: true }));
    const casos = await repo.cola('m1', 'o1', true);
    const [bueno, archivado, peligro] = [H('a'), H('b'), H('c')].map((h) =>
      ok(casos.find((x) => x.id === ok(repo.casoPorHash(h)).id)),
    );
    await repo.responder(actor, ok(bueno).id, {
      texto: 'R',
      idioma: 'es',
      origen: 'persona',
      borradorId: null,
    });
    await repo.archivar(actor, ok(archivado).id, 'otro', null);
    expect(await repo.publicarDesdeCaso(actor, ok(archivado).id, 'P', 'R')).toBe('no_permitido');
    expect(await repo.publicarDesdeCaso(actor, ok(peligro).id, 'P', 'R')).toBe('no_permitido');
    expect(await repo.publicarDesdeCaso(actor, 'no-existe', 'P', 'R')).toBe('no_encontrado');
    const f = await repo.publicarDesdeCaso(actor, ok(bueno).id, 'P', 'R');
    expect(f).toMatchObject({ preguntaEs: 'P', estado: 'publicada', textoEnEstado: 'ausente' });
    expect(JSON.stringify(f)).not.toContain(ok(bueno).id);
  });

  it('FR-025: el inglés solo sale publicado si está aprobado, y retirar la saca de la página', async () => {
    const repo = crearRepo();
    await repo.crear(nuevo(H('a')));
    const [c] = await repo.cola('m1', 'o1', false);
    await repo.responder(actor, ok(c).id, {
      texto: 'R',
      idioma: 'es',
      origen: 'persona',
      borradorId: null,
    });
    const f = (await repo.publicarDesdeCaso(actor, ok(c).id, 'P', 'R')) as { id: string };
    const en = { preguntaEn: 'Q', respuestaEn: 'A' };
    await repo.guardarTextoEn(actor, 'm1', f.id, en, 'propuesta');
    expect((await repo.publicadas('CUI-1'))[0]).toMatchObject({
      preguntaEn: null,
      respuestaEn: null,
    });
    const aprobada = await repo.guardarTextoEn(actor, 'm1', f.id, en, 'aprobada');
    expect(aprobada?.textoEnAprobadoPor).toBe('func-1');
    expect((await repo.publicadas('CUI-1'))[0]).toMatchObject({
      preguntaEn: 'Q',
      respuestaEn: 'A',
    });
    expect(await repo.guardarTextoEn(actor, 'otra', f.id, en, 'aprobada')).toBeNull();
    expect(await repo.retirar(actor, 'm1', f.id)).toBe(true);
    expect(await repo.publicadas('CUI-1')).toEqual([]);
    expect(await repo.retirar(actor, 'm1', f.id)).toBe(false);
  });

  it('D-79 y D-75: suma el consumo de IA por mes y agrega y retira palabras clave', async () => {
    const repo = crearRepo();
    expect(await repo.sumarConsumoIa('m1', '2026-12-01', 0.5)).toBe(0.5);
    expect(await repo.sumarConsumoIa('m1', '2026-12-01', 0.25)).toBe(0.75);
    expect(await repo.consumoIaMes('m1', '2026-11-01')).toBe(0);
    const p = await repo.agregarPalabraClave(actor, 'm1', {
      termino: 'zanja',
      idioma: 'es',
      tipo: 'peligro',
    });
    expect(await repo.palabrasClave('m1')).toEqual([p]);
    expect(await repo.retirarPalabraClave(actor, 'm1', p.id)).toBe(true);
    expect(await repo.palabrasClave('m1')).toEqual([]);
  });

  it('D-81: un canal pide teléfono o enlace https', async () => {
    const repo = crearRepo();
    const base = {
      tipo: 'general' as const,
      tema: null,
      nombreEs: 'N',
      nombreEn: 'N',
      orden: 1,
      activo: true,
    };
    await expect(
      repo.guardarCanal(actor, 'm1', { ...base, telefono: null, enlace: null }),
    ).rejects.toThrow();
    await expect(
      repo.guardarCanal(actor, 'm1', { ...base, telefono: null, enlace: 'http://x' }),
    ).rejects.toThrow();
    const c = await repo.guardarCanal(actor, 'm1', { ...base, telefono: '555 0100', enlace: null });
    expect((await repo.canales('m1')).map((x) => x.id)).toEqual([ok(c).id]);
    expect((await repo.obraParaCaso('CUI-1'))?.canales).toHaveLength(1);
  });
});
