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
  ProveedorClavesPostgrest,
  RepositorioCasosPostgrest,
  RegistroCronPostgrest,
  RepositorioCapturasPostgrest,
  RepositorioPuntosPostgrest,
  opcionesPostgrestDesdeEntorno,
} from './postgrest.js';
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
