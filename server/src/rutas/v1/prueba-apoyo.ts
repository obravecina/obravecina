import {
  AlmacenFotosEnMemoria,
  ProveedorClavesEnMemoria,
  RelojFijo,
  RepositorioCapturasEnMemoria,
  RepositorioCasosEnMemoria,
  RepositorioDetectoresEnMemoria,
  RepositorioGruposEnMemoria,
  RepositorioHuellasEnMemoria,
  RepositorioOpinionesEnMemoria,
  RepositorioPaginaPublicaEnMemoria,
  RepositorioPropuestasPublicoEnMemoria,
  RepositorioPuntosEnMemoria,
  RepositorioResultadosEnMemoria,
  RepositorioTemasEnMemoria,
  crearOrigenPedidoLocal,
} from '@obravecina/adapters-local';
import { desplazar, type AreaGeoJson, type PosicionMedida } from '@obravecina/domain';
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

/** Obra de prueba sin ficha (006 FR-004): sirve para la pantalla "La ficha oficial no está disponible". */
export const OBRA_SIN_FICHA_CUI = '7654321';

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

/** Obra de prueba con área: un cuadrado de 60 m de lado centrado en `PUNTO` (005). */
export const AREA_OBRA: AreaGeoJson = (() => {
  const norte = desplazar(PUNTO, 0, 30);
  const noreste = desplazar(norte, 90, 30);
  const noroeste = desplazar(norte, 270, 30);
  const sur = desplazar(PUNTO, 180, 30);
  const sureste = desplazar(sur, 90, 30);
  const suroeste = desplazar(sur, 270, 30);
  const p = (c: { lat: number; lng: number }): [number, number] => [c.lng, c.lat];
  return {
    type: 'Polygon',
    coordinates: [[p(noroeste), p(noreste), p(sureste), p(suroeste), p(noroeste)]],
  };
})();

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

export function montar(ahora: Date = AHORA) {
  const reloj = new RelojFijo(ahora);
  const puntos = new RepositorioPuntosEnMemoria(
    [PUNTO, PUNTO_INACTIVO, PUNTO_CON_SILUETA],
    [
      { cui: OBRA_CUI, estado: 'activa', area: AREA_OBRA },
      { cui: OBRA_SIN_FICHA_CUI, estado: 'terminada', area: null },
      { cui: '1111111', estado: 'inactiva' },
    ],
  );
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
  const propuestas = new RepositorioPropuestasPublicoEnMemoria(
    [
      {
        id: PUNTO.obraId,
        municipalidadId: MUNICIPALIDAD_ID,
        cui: OBRA_CUI,
        estado: 'activa',
        area: AREA_OBRA,
        distanciaMaxM: 300,
        maximo: 12,
      },
      {
        id: '00000000-0000-4000-8000-000000000200',
        municipalidadId: MUNICIPALIDAD_ID,
        cui: '7654321',
        estado: 'activa',
        area: null,
      },
      {
        id: '00000000-0000-4000-8000-000000000300',
        municipalidadId: MUNICIPALIDAD_ID,
        cui: '7654322',
        estado: 'terminada',
        area: AREA_OBRA,
      },
    ],
    () => reloj.ahora(),
  );
  void temas.guardar(TEMA);
  const casos = new RepositorioCasosEnMemoria({ ahora: () => reloj.ahora() });
  casos.sembrarObra({
    id: PUNTO.obraId,
    municipalidadId: MUNICIPALIDAD_ID,
    cui: OBRA_CUI,
    nombre: 'Obra de demostración',
    ficha: {
      queSeConstruye: 'Un parque de demostración',
      ejecutor: 'Constructora de Demostración S.A.C.',
      monto: 1_200_000,
      moneda: 'PEN',
      plazoInicio: '2026-03-01',
      plazoFin: '2027-03-01',
      avancePct: 35,
      fuente: 'Datos abiertos de demostración',
      datosAl: new Date('2026-12-01T00:00:00Z'),
    },
  });
  casos.sembrarObra({
    id: '00000000-0000-4000-8000-000000000200',
    municipalidadId: MUNICIPALIDAD_ID,
    cui: OBRA_SIN_FICHA_CUI,
    nombre: 'Obra sin ficha',
    ficha: null,
  });
  const claves = new ProveedorClavesEnMemoria();
  const almacen = new AlmacenFotosEnMemoria();
  const entradas: EntradaRegistro[] = [];
  // 007 D-94 camino 2: una opinión nueva marca sucia la instantánea de la obra.
  const paginaPublica = new RepositorioPaginaPublicaEnMemoria();
  paginaPublica.sembrarObra(PUNTO.obraId, 'DEMO-0001', 'activa', {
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
  });
  const app = crearApp({
    registrador: (e) => entradas.push(e),
    v1: {
      paginaPublica,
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
      propuestas,
      casos,
      preguntasFrecuentes: casos,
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
    propuestas,
    casos,
    paginaPublica,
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

/** Posición a `metros` del borde este de la obra, hacia fuera, con la precisión dada. */
export function posicionFueraDeLaObra(metros: number, precisionM = 5): PosicionMedida {
  return { ...desplazar(PUNTO, 90, 30 + metros), precisionM };
}

/** Pedido válido de `POST /v1/propuestas`: 100 m al este de la obra, mirando a la obra. */
export function pedidoPropuesta(cambios: Record<string, unknown> = {}) {
  const u = posicionFueraDeLaObra(100);
  return {
    cui: OBRA_CUI,
    tokenDispositivo: TOKEN,
    lat: u.lat,
    lng: u.lng,
    precisionM: u.precisionM,
    rumbo: 270,
    rumboOrigen: 'brujula',
    motivo: 'Desde aquí se ve todo el avance de la obra',
    capturadaEn: new Date(AHORA.getTime() - 60_000).toISOString(),
    ...cambios,
  };
}
