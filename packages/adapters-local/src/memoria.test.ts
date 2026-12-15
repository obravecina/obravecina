import { describe, expect, it } from 'vitest';
import type { PuntoFoto } from '@obravecina/ports';
import {
  probarAlmacenFotos,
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

describe('RelojFijo', () => {
  it('solo avanza cuando se le pide', () => {
    const reloj = new RelojFijo(new Date(Date.UTC(2026, 11, 15)));
    const antes = reloj.ahora().getTime();
    reloj.avanzar(1000);
    expect(reloj.ahora().getTime() - antes).toBe(1000);
  });
});

describe('RepositorioOpinionesEnMemoria', () => {
  it('rechaza una segunda opinión con la misma clave semanal (principio V)', async () => {
    const repo = new RepositorioOpinionesEnMemoria();
    const opinion = { puntoId: 'p1', claveSemanal: 'h1:p1:2026-W51', valor: 4 } as const;
    expect(await repo.registrar(opinion)).toBe(true);
    expect(await repo.registrar({ ...opinion, valor: 1 })).toBe(false);
    expect(await repo.contarPorPunto('p1')).toBe(1);
  });
});
