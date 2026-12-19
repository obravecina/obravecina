import { describe, expect, it } from 'vitest';
import type { PuntoFoto } from '@obravecina/ports';
import {
  probarAlmacenFotos,
  probarIdentidadFuncionarios,
  probarProveedorClaves,
  probarRegistroCron,
  probarRepositorioCapturas,
  probarRepositorioPuntos,
} from '../../../tests/contrato/puertos.js';
import {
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
