import {
  AlmacenFotosEnMemoria,
  ProveedorClavesEnMemoria,
  RelojFijo,
  RepositorioCapturasEnMemoria,
  RepositorioDetectoresEnMemoria,
  RepositorioGruposEnMemoria,
  RepositorioHuellasEnMemoria,
  RepositorioOpinionesEnMemoria,
  RepositorioPuntosEnMemoria,
  RepositorioResultadosEnMemoria,
  RepositorioTemasEnMemoria,
  crearOrigenPedidoLocal,
} from '@obravecina/adapters-local';
import { desplazar, type PosicionMedida } from '@obravecina/domain';
import type { PuntoFoto, Tema } from '@obravecina/ports';
import { crearApp } from '../../app.js';
import type { EntradaRegistro } from '../../middleware/sin-registro-de-cuerpo.js';

/** Apoyo de las pruebas de /api/v1: la app con adaptadores en memoria y datos inventados. */

export const AHORA = new Date('2026-12-15T15:00:00Z');
export const TOKEN = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
export const OTRO_TOKEN = 'BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB';

export const MUNICIPALIDAD_ID = '00000000-0000-4000-8000-000000000001';
/** CUI de 7 dígitos de la obra de prueba, el que exige el contrato de resultados. */
export const OBRA_CUI = '1234567';

export const TEMA: Tema = {
  id: '00000000-0000-4000-8000-000000000041',
  municipalidadId: MUNICIPALIDAD_ID,
  textoEs: 'Polvo',
  textoEn: 'Dust',
  orden: 1,
  estado: 'activo',
};

export const PUNTO: PuntoFoto = {
  id: '00000000-0000-4000-8000-000000000101',
  obraId: '00000000-0000-4000-8000-000000000100',
  municipalidadId: MUNICIPALIDAD_ID,
  codigo: 'K7MPQ2RX',
  nombrePublico: 'Entrada de prueba',
  lat: -12.1,
  lng: -77.03,
  radioM: 25,
  rumboRef: 45,
  inclinacionRef: 0,
  estado: 'activo',
  fotoReferenciaId: null,
};

export const PUNTO_INACTIVO: PuntoFoto = {
  ...PUNTO,
  id: '00000000-0000-4000-8000-000000000102',
  codigo: 'Z3VFB6JY',
  estado: 'inactivo',
};

export const PUNTO_CON_SILUETA: PuntoFoto = {
  ...PUNTO,
  id: '00000000-0000-4000-8000-000000000103',
  codigo: 'H4TWN8CE',
  fotoReferenciaId: '00000000-0000-4000-8000-000000000131',
};

/** Posición a `metros` del punto hacia el este, con la precisión dada. */
export function posicion(metros: number, precisionM = 5): PosicionMedida {
  return { ...desplazar(PUNTO, 90, metros), precisionM };
}

export function montar() {
  const reloj = new RelojFijo(AHORA);
  const puntos = new RepositorioPuntosEnMemoria([PUNTO, PUNTO_INACTIVO, PUNTO_CON_SILUETA]);
  const capturas = new RepositorioCapturasEnMemoria();
  const detectores = new RepositorioDetectoresEnMemoria();
  const temas = new RepositorioTemasEnMemoria();
  const opiniones = new RepositorioOpinionesEnMemoria();
  const huellas = new RepositorioHuellasEnMemoria();
  const grupos = new RepositorioGruposEnMemoria();
  const origen = crearOrigenPedidoLocal();
  const resultados = new RepositorioResultadosEnMemoria(
    opiniones,
    [PUNTO, PUNTO_INACTIVO, PUNTO_CON_SILUETA],
    [{ id: PUNTO.obraId, cui: OBRA_CUI }],
    reloj,
  );
  void temas.guardar(TEMA);
  const claves = new ProveedorClavesEnMemoria();
  const almacen = new AlmacenFotosEnMemoria();
  const entradas: EntradaRegistro[] = [];
  const app = crearApp({
    registrador: (e) => entradas.push(e),
    v1: {
      puntos,
      capturas,
      claves,
      almacen,
      reloj,
      detectores,
      temas,
      opiniones,
      resultados,
      huellas,
      grupos,
      origen,
    },
  });
  const post = (ruta: string, cuerpo: unknown) =>
    app.request(ruta, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cuerpo),
    });
  return {
    app,
    reloj,
    puntos,
    capturas,
    claves,
    almacen,
    entradas,
    post,
    temas,
    opiniones,
    resultados,
    huellas,
    grupos,
    origen,
    municipalidadId: MUNICIPALIDAD_ID,
    obraCui: OBRA_CUI,
  };
}

export function pedidoCaptura(cambios: Record<string, unknown> = {}) {
  const u = posicion(10);
  return {
    puntoCodigo: PUNTO.codigo,
    tokenDispositivo: TOKEN,
    ubicacion: { lat: u.lat, lng: u.lng, precisionM: u.precisionM },
    capturadaEn: new Date(AHORA.getTime() - 60_000).toISOString(),
    modoGuia: 'completa',
    capturaManual: false,
    tipoMime: 'image/webp',
    bytes: 200_000,
    ...cambios,
  };
}
