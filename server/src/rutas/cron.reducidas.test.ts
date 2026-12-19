import { describe, expect, it } from 'vitest';
import {
  AlmacenFotosEnMemoria,
  RelojFijo,
  RepositorioPaginaPublicaEnMemoria,
  RepositorioReducidasEnMemoria,
} from '@obravecina/adapters-local';
import { objetoReducido } from '@obravecina/domain';
import { ReductorImagenesFalso } from '../publica/reductor-sharp.js';
import { tareaReducidas } from './cron.js';

/** 007 D-96, FR-018: la tarea `reducidas` pone al día las fotos aprobadas antes de la 007. */
const AHORA = new Date('2026-12-19T15:00:00Z');
const OBRA = '00000000-0000-4000-8000-000000000100';
const PUNTO = '00000000-0000-4000-8000-000000000101';
const id = (n: number) => `00000000-0000-4000-8000-0000000b${String(n).padStart(4, '0')}`;

async function preparar(cantidad: number, conObjeto: (n: number) => boolean = () => true) {
  const reloj = new RelojFijo(AHORA);
  const almacen = new AlmacenFotosEnMemoria();
  const reducidas = new RepositorioReducidasEnMemoria();
  const reductor = new ReductorImagenesFalso();
  const paginaPublica = new RepositorioPaginaPublicaEnMemoria();
  let regeneraciones = 0;
  const entrada = {
    obra: { cui: 'DEMO-0001', nombre: 'Obra', estado: 'activa' as const, municipalidad: 'Muni' },
    ficha: null,
    resultados: {
      obra: { base: 0, pocasOpiniones: true, promedio: null, distribucion: null, temasTop: null },
      puntos: {},
    },
    temas: [],
    puntos: [{ id: PUNTO, codigo: 'K7MPQ2RX', nombre: 'Entrada', estado: 'activo' as const }],
    fotos: [],
    respuestas: [],
    preguntasFrecuentes: [],
  };
  paginaPublica.sembrarObra(OBRA, 'DEMO-0001', 'activa', entrada);
  const entradaOriginal = paginaPublica.entradaInstantanea.bind(paginaPublica);
  paginaPublica.entradaInstantanea = async (obraId) => {
    regeneraciones++;
    return entradaOriginal(obraId);
  };
  for (let n = 1; n <= cantidad; n++) {
    reducidas.sembrarAprobada(id(n), `aprobadas/${id(n)}.webp`);
    paginaPublica.sembrarCaptura(id(n), OBRA);
    if (conObjeto(n))
      await almacen.guardar(`aprobadas/${id(n)}.webp`, new Uint8Array([n]), 'image/webp');
  }
  const tarea = tareaReducidas({ reducidas, paginaPublica, almacen, reductor, reloj });
  return { tarea, reducidas, almacen, reductor, regeneraciones: () => regeneraciones };
}

describe('T028 tarea reducidas (D-96, FR-018)', () => {
  it('genera las versiones que faltan y regenera la obra una sola vez', async () => {
    const t = await preparar(3);
    expect(t.tarea.nombre).toBe('reducidas');
    expect(await t.tarea.correr(AHORA)).toBe(3);
    for (let n = 1; n <= 3; n++) {
      const v = await t.reducidas.deCaptura(id(n));
      expect(v?.anchos).toEqual([480, 1280]);
      expect(await t.almacen.existe(objetoReducido(v?.clave ?? '', 480))).toBe(true);
      expect(await t.almacen.existe(objetoReducido(v?.clave ?? '', 1280))).toBe(true);
    }
    expect(t.regeneraciones()).toBe(1);
  });

  it('es idempotente: una segunda corrida sin pendientes devuelve 0 y no regenera', async () => {
    const t = await preparar(2);
    expect(await t.tarea.correr(AHORA)).toBe(2);
    const claves = await Promise.all([1, 2].map((n) => t.reducidas.deCaptura(id(n))));
    expect(await t.tarea.correr(AHORA)).toBe(0);
    expect(await Promise.all([1, 2].map((n) => t.reducidas.deCaptura(id(n))))).toEqual(claves);
    expect(t.regeneraciones()).toBe(1);
  });

  it('procesa a lo sumo publica.reducidas_por_corrida (200) por ventana y sigue en la próxima', async () => {
    const t = await preparar(205);
    expect(await t.tarea.correr(AHORA)).toBe(200);
    expect(await t.tarea.correr(AHORA)).toBe(5);
    expect(await t.tarea.correr(AHORA)).toBe(0);
  });

  it('una foto cuyo objeto falta no frena a las demás', async () => {
    const t = await preparar(3, (n) => n !== 2);
    expect(await t.tarea.correr(AHORA)).toBe(2);
    expect(await t.reducidas.deCaptura(id(2))).toBeUndefined();
    expect(await t.reducidas.deCaptura(id(3))).toBeDefined();
  });

  it('un fallo del reductor en una foto no frena a las demás y no deja objetos sueltos', async () => {
    const t = await preparar(2);
    let llamadas = 0;
    const original = t.reductor.reducir.bind(t.reductor);
    t.reductor.reducir = async (bytes, ancho, calidad) => {
      llamadas++;
      if (bytes[0] === 1) throw new Error('falla de prueba');
      return original(bytes, ancho, calidad);
    };
    expect(await t.tarea.correr(AHORA)).toBe(1);
    expect(llamadas).toBeGreaterThan(1);
    expect(await t.reducidas.deCaptura(id(1))).toBeUndefined();
    expect(await t.reducidas.deCaptura(id(2))).toBeDefined();
  });
});
