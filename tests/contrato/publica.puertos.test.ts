import {
  RelojFijo,
  RepositorioPaginaPublicaEnMemoria,
} from '../../packages/adapters-local/src/index.js';
import type {
  EntradaInstantanea,
  RepositorioPaginaPublica,
} from '../../packages/ports/src/index.js';
import { describe, expect, expectTypeOf, it } from 'vitest';
import type { DependenciasV1 } from '../../server/src/rutas/v1/dependencias.js';
import { regenerarInstantanea } from '../../server/src/publica/regenerar.js';

/**
 * 007 T018, D-93, FR-008: la página pública solo toca la instantánea. La ruta pública llama
 * `leer` y, si hay que regenerar, `entradaInstantanea` y `guardar`; nunca otra cosa, y sus
 * dependencias no tienen ningún puerto de fuente oficial (la 008 aún no crea ese puerto).
 */

const OBRA = '00000000-0000-4000-8000-000000000001';
const ENTRADA: EntradaInstantanea = {
  obra: { cui: 'DEMO-0001', nombre: 'Obra', estado: 'activa', municipalidad: 'Muni' },
  ficha: null,
  resultados: {
    obra: { base: 0, pocasOpiniones: true, promedio: null, distribucion: null, temasTop: null },
    puntos: {},
  },
  temas: [],
  puntos: [],
  fotos: [],
  respuestas: [],
  preguntasFrecuentes: [],
};

/** Un doble que registra cada método llamado y delega en la implementación en memoria. */
function doble() {
  const base = new RepositorioPaginaPublicaEnMemoria();
  base.sembrarObra(OBRA, 'DEMO-0001', 'activa', ENTRADA);
  const llamados: string[] = [];
  const repo = new Proxy(base, {
    get(destino, propiedad, receptor) {
      const valor: unknown = Reflect.get(destino, propiedad, receptor);
      if (typeof valor !== 'function' || typeof propiedad !== 'string') return valor;
      return (...args: unknown[]) => {
        llamados.push(propiedad);
        return (valor as (...a: unknown[]) => unknown).apply(destino, args);
      };
    },
  }) as RepositorioPaginaPublica;
  return { repo, llamados };
}

describe('D-93, FR-008: puertos de la página pública', () => {
  it('D-93: el doble registra cada método que se llama', async () => {
    const { repo, llamados } = doble();
    await repo.leer('DEMO-0001');
    await repo.marcarSucia(OBRA, new Date());
    expect(llamados).toEqual(['leer', 'marcarSucia']);
  });

  it('D-93: regenerar solo usa entradaInstantanea, leer, guardar y marcarSucia', async () => {
    const { repo, llamados } = doble();
    await regenerarInstantanea(
      { paginaPublica: repo, reloj: new RelojFijo(new Date('2026-12-19T15:00:00Z')) },
      OBRA,
    );
    const permitidos = new Set(['entradaInstantanea', 'leer', 'guardar', 'marcarSucia']);
    expect(llamados.length).toBeGreaterThan(0);
    expect(llamados.filter((m) => !permitidos.has(m))).toEqual([]);
  });

  it('D-93: las dependencias de la API no tienen ningún puerto de fuente oficial', () => {
    type Claves = keyof DependenciasV1;
    type DeFuente = Extract<
      Lowercase<Claves>,
      `${string}${'fuente' | 'oficial' | 'sicop' | 'invierte'}${string}`
    >;
    expectTypeOf<DeFuente>().toBeNever();
  });

  it('D-93: la ruta pública no tiene puertos de comentarios, casos ni propuestas en su tipo', () => {
    // El repositorio de la instantánea es lo único que la ruta recibe para leer la página.
    type Metodos = keyof RepositorioPaginaPublica;
    expectTypeOf<Metodos>().toEqualTypeOf<
      | 'leer'
      | 'entradaInstantanea'
      | 'guardar'
      | 'marcarSucia'
      | 'porRegenerar'
      | 'obraDeCaptura'
      | 'obraDePunto'
    >();
  });

  // Se activa con la ruta pública (T036): solo `leer`, y `entradaInstantanea`/`guardar` al regenerar.
  it.todo(
    'D-93, FR-008: GET /publica/obras/{cui} solo llama leer (y entradaInstantanea/guardar si regenera)',
  );
});
