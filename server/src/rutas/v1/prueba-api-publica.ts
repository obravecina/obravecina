import {
  AlmacenFotosEnMemoria,
  ProveedorClavesEnMemoria,
  RelojFijo,
  RepositorioCapturasEnMemoria,
  RepositorioPaginaPublicaEnMemoria,
  RepositorioPuntosEnMemoria,
  crearMemoriaWebhooks,
  crearOrigenPedidoLocal,
} from '@obravecina/adapters-local';
import {
  armarInstantanea,
  generarClaveCliente,
  hashClave,
  prefijoClave,
  type EntradaInstantanea,
} from '@obravecina/domain';
import type { InstantaneaPublica } from '@obravecina/ports';
import { crearApp } from '../../app.js';

/** Apoyo de las pruebas de lectura pública de la API (008 US2). */

export const AHORA = new Date('2026-12-19T15:00:00Z');
export const MUNI = '00000000-0000-4000-8000-0000000000aa';
export const OBRA_ID = '00000000-0000-4000-8000-000000000100';
export const CUI = 'DEMO-0001';
export const CODIGO = 'K7MPQ2RX';
const DIA = 86_400_000;
export const claveFoto = (n: number) => String(n).padStart(22, 'A');

export function entrada(): EntradaInstantanea {
  return {
    obra: {
      cui: CUI,
      nombre: 'Obra de demostración',
      estado: 'activa',
      municipalidad: 'Muni Demo',
    },
    ficha: null,
    resultados: {
      obra: { base: 0, pocasOpiniones: true, promedio: null, distribucion: null, temasTop: null },
      puntos: {},
    },
    temas: [],
    puntos: [
      { id: 'p1', codigo: CODIGO, nombre: 'Entrada principal', estado: 'activo' },
      { id: 'p2', codigo: 'H4TWN8CE', nombre: 'Esquina', estado: 'activo' },
    ],
    fotos: [1, 2, 3].map((n) => ({
      puntoId: 'p1',
      clave: claveFoto(n),
      capturadaEn: new Date(AHORA.getTime() - n * DIA),
    })),
    respuestas: [],
    preguntasFrecuentes: [],
  };
}

export function instantanea(): InstantaneaPublica {
  return armarInstantanea(entrada(), AHORA, { minimoPublicar: 10, rachaMinSemanas: 2 });
}

/** Un puerto que falla si alguien lo usa: las lecturas públicas solo pueden tocar la instantánea. */
export function puertoProhibido<T extends object>(nombre: string): T {
  return new Proxy({} as T, {
    get(_o, propiedad) {
      if (propiedad === 'then') return undefined;
      return () => {
        throw new Error(`La lectura pública no puede usar ${nombre}.${String(propiedad)}`);
      };
    },
  });
}

const aHex = (b: Uint8Array) => Buffer.from(b).toString('hex');

export async function montarApiPublica(datos: InstantaneaPublica = instantanea()) {
  const reloj = new RelojFijo(AHORA);
  const memoria = crearMemoriaWebhooks({ reloj });
  const paginaPublica = new RepositorioPaginaPublicaEnMemoria();
  paginaPublica.sembrarObra(OBRA_ID, CUI, 'activa');
  await paginaPublica.guardar(OBRA_ID, CUI, datos, null);
  const llamadas: string[] = [];
  const espiada = new Proxy(paginaPublica, {
    get(objetivo, propiedad, receptor) {
      const valor: unknown = Reflect.get(objetivo, propiedad, receptor);
      if (typeof valor !== 'function') return valor;
      return (...args: unknown[]) => {
        llamadas.push(String(propiedad));
        return (valor as (...a: unknown[]) => unknown).apply(objetivo, args);
      };
    },
  });
  const app = crearApp({
    v1: {
      puntos: puertoProhibido<RepositorioPuntosEnMemoria>('puntos'),
      capturas: puertoProhibido<RepositorioCapturasEnMemoria>('capturas'),
      almacen: puertoProhibido<AlmacenFotosEnMemoria>('almacen'),
      claves: new ProveedorClavesEnMemoria(),
      reloj,
      origen: crearOrigenPedidoLocal(),
      paginaPublica: espiada,
      clavesApi: memoria.claves,
      obrasApi: memoria.obras,
      contadorLimites: memoria.contadores,
    },
  });
  async function crearClave() {
    const clave = generarClaveCliente('demo');
    await memoria.claves.crear({
      municipalidadId: MUNI,
      nombre: 'Clave de lectura',
      prefijo: prefijoClave(clave) as string,
      hashHex: aHex(await hashClave(clave)),
      alcances: ['obras:escribir'],
      creadaPor: 'funcionario-1',
      creadaEn: AHORA,
    });
    return clave;
  }
  const leer = (ruta: string, cabeceras: Record<string, string> = {}) =>
    app.request(`/api/v1/obras${ruta}`, { headers: cabeceras });
  return { app, memoria, paginaPublica, llamadas, crearClave, leer };
}
