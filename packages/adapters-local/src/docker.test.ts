import { describe, expect, it } from 'vitest';
import {
  probarAlmacenFotos,
  probarProveedorClaves,
  probarRegistroCron,
  probarRepositorioCapturas,
  probarRepositorioPuntos,
} from '../../../tests/contrato/puertos.js';
import { subirConPostFirmado } from '@obravecina/adapters-aws';
import { crearApp } from '../../../server/src/app.js';
import { AlmacenFotosEnMemoria, RelojDelSistema, RepositorioPuntosEnMemoria } from './memoria.js';
import {
  jwtServicio,
  ProveedorClavesPostgrest,
  RepositorioCasosPostgrest,
  RepositorioConfiguracionPostgrest,
  RepositorioConservacionPostgrest,
  RepositorioOperacionPostgrest,
  RepositorioReducidasPostgrest,
  RegistroCronPostgrest,
  RepositorioCapturasPostgrest,
  RepositorioPuntosPostgrest,
  opcionesPostgrestDesdeEntorno,
} from './postgrest.js';
import {
  probarRepositorioConfiguracion,
  probarRepositorioConservacion,
  probarRepositorioOperacion,
  type SiembraConservacion,
  type SiembraOperacion,
  requerir,
} from './operacion.contrato.js';
import {
  asegurarBucketSeaweedFs,
  crearAlmacenFotosSeaweedFs,
  opcionesSeaweedFsDesdeEntorno,
} from './seaweedfs.js';

/**
 * Baterías de contrato contra el stack de Docker (001/research.md D-14; T029, T077). Las corre
 * `pnpm test:docker`, que levanta PostgreSQL, PostgREST y el almacén, genera credenciales de un
 * solo uso y las borra al terminar; también corre en el CI. Sin las variables de entorno, se
 * saltan.
 */
const entorno = process.env;
const conAlmacen = Boolean(entorno['OBRAVECINA_S3_ENDPOINT']);
const conPostgrest = Boolean(entorno['OBRAVECINA_POSTGREST_URL'] && entorno['PGRST_JWT_SECRET']);
const codigoPunto = entorno['OBRAVECINA_CONTRATO_PUNTO'] ?? 'K7MPQ2RX';

let bucketListo = false;

probarAlmacenFotos(
  'SeaweedFS (Docker)',
  async () => {
    const opciones = opcionesSeaweedFsDesdeEntorno();
    if (!bucketListo) {
      await asegurarBucketSeaweedFs(opciones);
      bucketListo = true;
    }
    return { almacen: crearAlmacenFotosSeaweedFs(opciones), subir: subirConPostFirmado };
  },
  { saltar: !conAlmacen, tiempoMs: 20_000 },
);

const opcionesPostgrest = { saltar: !conPostgrest, tiempoMs: 20_000 };

probarRepositorioPuntos(
  'PostgREST (Docker)',
  async () => ({
    repo: new RepositorioPuntosPostgrest(opcionesPostgrestDesdeEntorno()),
    codigoExistente: codigoPunto,
  }),
  opcionesPostgrest,
);

probarRepositorioCapturas(
  'PostgREST (Docker)',
  async () => {
    const opciones = opcionesPostgrestDesdeEntorno();
    const punto = await new RepositorioPuntosPostgrest(opciones).porCodigo(codigoPunto);
    if (!punto) throw new Error('OBRAVECINA_CONTRATO_PUNTO no existe en PostgREST');
    return { repo: new RepositorioCapturasPostgrest(opciones), puntoId: punto.id };
  },
  opcionesPostgrest,
);

probarProveedorClaves(
  'PostgREST (Docker)',
  async () => ({ proveedor: new ProveedorClavesPostgrest(opcionesPostgrestDesdeEntorno()) }),
  opcionesPostgrest,
);

probarRegistroCron(
  'PostgREST (Docker)',
  async () => ({ registro: new RegistroCronPostgrest(opcionesPostgrestDesdeEntorno()) }),
  opcionesPostgrest,
);

/**
 * 009 (T046): la batería de contrato de operación, configuración y conservación sobre PostgREST.
 * Las siembras escriben como `service_role` lo que ningún puerto de 009 ofrece (activar una
 * administradora, una obra, un punto, una captura).
 */
async function escribirComoServicio(
  metodo: string,
  ruta: string,
  cuerpo?: unknown,
): Promise<unknown> {
  const url = `${entorno['OBRAVECINA_POSTGREST_URL']}/${ruta}`;
  const r = await fetch(url, {
    method: metodo,
    headers: {
      Authorization: `Bearer ${jwtServicio(entorno['PGRST_JWT_SECRET'] ?? '')}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Prefer: 'return=representation',
    },
    ...(cuerpo !== undefined && { body: JSON.stringify(cuerpo) }),
  });
  const texto = await r.text();
  if (!r.ok) throw new Error(`${metodo} ${ruta}: ${r.status} ${texto}`);
  return texto ? (JSON.parse(texto) as unknown) : undefined;
}

const alfabetoPunto = '23456789ABCDEFGHJKMNPQRSTVWXYZ';
const alAzar = (n: number, alfabeto: string): string =>
  Array.from({ length: n }, () => alfabeto[Math.floor(Math.random() * alfabeto.length)]).join('');

const siembraPostgrest: SiembraOperacion = {
  async obraConArea(id, estado, area) {
    await escribirComoServicio('POST', 'obras', {
      municipalidad_id: id,
      cui: `MAP-${alAzar(8, alfabetoPunto)}`,
      nombre: 'Área de prueba',
      estado,
      area,
    });
  },
  async activarAdministradora(id) {
    await escribirComoServicio('PATCH', `funcionarios?id=eq.${id}`, { estado: 'activo' });
  },
};

const siembraConservacionPostgrest: SiembraConservacion = {
  async obraConPunto(municipalidadId) {
    const [obra] = (await escribirComoServicio('POST', 'obras', {
      municipalidad_id: municipalidadId,
      cui: `PLZ-${alAzar(8, alfabetoPunto)}`,
      nombre: 'Obra de prueba de conservación',
      estado: 'activa',
    })) as { id: string }[];
    const [punto] = (await escribirComoServicio('POST', 'puntos_foto', {
      obra_id: requerir(obra).id,
      codigo: alAzar(8, alfabetoPunto),
      nombre_publico: 'Punto de prueba',
      lat: -12.05,
      lng: -77.04,
      radio_m: 25,
      rumbo_ref: 90,
      inclinacion_ref: 0,
      estado: 'activo',
    })) as { id: string }[];
    return { obraId: requerir(obra).id, puntoId: requerir(punto).id };
  },
  async captura(puntoId, estado, enviadaEn, objeto) {
    const [c] = (await escribirComoServicio('POST', 'capturas', {
      punto_id: puntoId,
      capturada_en: enviadaEn.toISOString(),
      enviada_en: enviadaEn.toISOString(),
      modo_guia: 'completa',
      id_anonimo_dia: alAzar(43, 'abcdefghijklmnopqrstuvwxyz0123456789'),
      estado,
      objeto,
    })) as { id: string }[];
    const almacen = crearAlmacenFotosSeaweedFs(opcionesSeaweedFsDesdeEntorno());
    await almacen.guardar(objeto, new Uint8Array([1, 2, 3]), 'image/webp');
    return requerir(c).id;
  },
  async estadoObra(obraId, estado, terminadaEn) {
    await escribirComoServicio('PATCH', `obras?id=eq.${obraId}`, { estado });
    if (estado === 'terminada' && terminadaEn) {
      await escribirComoServicio('PATCH', `obras?id=eq.${obraId}`, {
        terminada_en: terminadaEn.toISOString(),
      });
    }
  },
  async existeCaptura(id) {
    const filas = (await escribirComoServicio(
      'GET',
      `capturas?id=eq.${id}&select=id`,
    )) as unknown[];
    return filas.length > 0;
  },
};

probarRepositorioOperacion(
  'PostgREST (Docker)',
  async () => ({
    operacion: new RepositorioOperacionPostgrest(opcionesPostgrestDesdeEntorno()),
    puntos: new RepositorioPuntosPostgrest(opcionesPostgrestDesdeEntorno()),
    siembra: siembraPostgrest,
  }),
  opcionesPostgrest,
);

probarRepositorioConfiguracion(
  'PostgREST (Docker)',
  async () => {
    const opciones = opcionesPostgrestDesdeEntorno();
    return {
      operacion: new RepositorioOperacionPostgrest(opciones),
      configuracion: new RepositorioConfiguracionPostgrest(opciones),
      siembra: siembraPostgrest,
    };
  },
  opcionesPostgrest,
);

probarRepositorioConservacion(
  'PostgREST (Docker + SeaweedFS)',
  async () => {
    const opciones = opcionesPostgrestDesdeEntorno();
    const seaweed = opcionesSeaweedFsDesdeEntorno();
    if (!bucketListo) {
      await asegurarBucketSeaweedFs(seaweed);
      bucketListo = true;
    }
    const almacen = crearAlmacenFotosSeaweedFs(seaweed);
    const reducidas = new RepositorioReducidasPostgrest(opciones);
    return {
      operacion: new RepositorioOperacionPostgrest(opciones),
      siembra: siembraPostgrest,
      conservacion: new RepositorioConservacionPostgrest({ ...opciones, almacen, reducidas }),
      almacen,
      reducidas,
      siembraConservacion: siembraConservacionPostgrest,
    };
  },
  { saltar: !conPostgrest || !conAlmacen, tiempoMs: 30_000 },
);

/**
 * SC-001: la app Hono con los repositorios de PostgREST del stack (no solo los repositorios) y un
 * teléfono con 4G simulado (150 ms de ida y vuelta, más 4 Mbit/s) debe crear el caso con un p90
 * menor que 3 s. El teléfono pone la espera; el servidor y la base ponen el resto, medidos.
 */
describe.skipIf(!conPostgrest)('SC-001: preguntar con código de caso', () => {
  const OBRA_CUI = entorno['OBRAVECINA_CONTRATO_OBRA_CASOS'] ?? 'PROP-0001';
  const IDA_Y_VUELTA_4G_MS = 150;
  const BITS_POR_MS_4G = 4_000;

  it('SC-001: el p90 de POST /casos es menor que 3 s con 4G simulado', async () => {
    const opciones = opcionesPostgrestDesdeEntorno();
    const app = crearApp({
      v1: {
        puntos: new RepositorioPuntosEnMemoria([]),
        capturas: {} as never,
        claves: new ProveedorClavesPostgrest(opciones),
        almacen: new AlmacenFotosEnMemoria(),
        reloj: new RelojDelSistema(),
        casos: new RepositorioCasosPostgrest(opciones),
      },
    });
    const duraciones: number[] = [];
    for (let i = 0; i < 20; i += 1) {
      const cuerpo = JSON.stringify({
        obraCui: OBRA_CUI,
        via: 'consulta',
        pregunta: `¿Cuándo termina la obra? (medición ${i})`,
        // Un teléfono distinto por medición: el cupo diario no es lo que se mide.
        tokenDispositivo: Buffer.from(`sc001-${i}-`.padEnd(32, 'x'))
          .toString('base64url')
          .slice(0, 43),
      });
      const t0 = performance.now();
      const res = await app.request('/api/v1/casos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: cuerpo,
      });
      const cuerpoRespuesta = await res.text();
      const servidorMs = performance.now() - t0;
      expect(res.status, cuerpoRespuesta).toBe(201);
      const redMs =
        IDA_Y_VUELTA_4G_MS + ((cuerpo.length + cuerpoRespuesta.length) * 8) / BITS_POR_MS_4G;
      duraciones.push(servidorMs + redMs);
    }
    duraciones.sort((a, b) => a - b);
    const p90 = duraciones[Math.ceil(duraciones.length * 0.9) - 1] ?? Infinity;
    expect(p90).toBeLessThan(3_000);
  }, 60_000);
});
