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
