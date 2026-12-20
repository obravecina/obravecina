import { randomInt, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import {
  AlmacenFotosEnMemoria,
  crearMemoriaWebhooks,
  crearOrigenPedidoLocal,
  IdentidadEnMemoria,
  ProveedorClavesEnMemoria,
  RelojFijo,
  RepositorioCapturasEnMemoria,
  RepositorioPuntosEnMemoria,
} from '@obravecina/adapters-local';
import type {
  ActividadPanel,
  EntradaAuditoriaNueva,
  PerfilPanel,
  RepositorioCargasCsv,
  RepositorioPanel,
} from '@obravecina/ports';
import { crearApp } from '../../app.js';
import { perfil } from './prueba-panel-casos.js';

/**
 * Apoyo de las pruebas del panel de integración (008): la app con sesiones en memoria, perfiles
 * de cada rol y las cargas CSV que se le pasen. Solo para pruebas.
 */

export const AHORA_PRUEBA = new Date('2026-12-19T15:00:00Z');

export interface OpcionesPanelIntegracion {
  /** Cargas CSV; por omisión, las de memoria. */
  readonly cargasCsv?: (memoria: ReturnType<typeof crearMemoriaWebhooks>) => RepositorioCargasCsv;
  /** Perfiles extra además de los de cada rol (`admin`, `mod`, `lect`, `demo`). */
  readonly perfiles?: Readonly<Record<string, PerfilPanel>>;
}

export function montarPanelIntegracion(opciones: OpcionesPanelIntegracion = {}) {
  const reloj = new RelojFijo(AHORA_PRUEBA);
  const memoria = crearMemoriaWebhooks({ reloj });
  const identidad = new IdentidadEnMemoria({
    ahora: () => AHORA_PRUEBA,
    duracionSesionSegundos: 43200,
  });
  const perfiles = new Map<string, PerfilPanel>([
    ['admin', perfil('admin', 'administracion')],
    ['mod', perfil('mod', 'moderacion')],
    ['lect', perfil('lect', 'lectura')],
    ['demo', { ...perfil('demo', 'administracion'), cuentaDemo: true, municipioDemo: true }],
    ...Object.entries(opciones.perfiles ?? {}),
  ]);
  const contrasena = randomUUID();
  const codigos = new Map<string, string>();
  for (const [id, p] of perfiles) {
    const codigo = String(randomInt(100000, 1000000));
    codigos.set(id, codigo);
    identidad.registrar({
      id,
      correo: `${id}@example.test`,
      nombre: id,
      contrasena,
      ...(p.cuentaDemo ? { demostracion: true } : { codigo }),
    });
  }
  const actividad = new Map<string, ActividadPanel>();
  const auditoria: EntradaAuditoriaNueva[] = [];
  const datos = {
    perfil: async (id: string) => perfiles.get(id) ?? null,
    actividad: async (id: string) => actividad.get(id) ?? null,
    registrar: async (id: string, valor: ActividadPanel) => void actividad.set(id, valor),
    activar: async () => {},
    auditar: async (e: EntradaAuditoriaNueva) => void auditoria.push(e),
  } as unknown as RepositorioPanel;

  const app = crearApp({
    panel: {
      identidad,
      reloj,
      datos,
      clavesApi: memoria.claves,
      webhooks: memoria.webhooks,
      cargasCsv: opciones.cargasCsv ? opciones.cargasCsv(memoria) : memoria.cargas,
      plantillaCsv: readFileSync(
        new URL('../../contrato/plantilla-obras.csv', import.meta.url),
        'utf8',
      ),
    },
    v1: {
      puntos: new RepositorioPuntosEnMemoria([]),
      capturas: new RepositorioCapturasEnMemoria(),
      claves: new ProveedorClavesEnMemoria(),
      almacen: new AlmacenFotosEnMemoria(),
      reloj,
      origen: crearOrigenPedidoLocal(),
      clavesApi: memoria.claves,
      obrasApi: memoria.obras,
      contadorLimites: memoria.contadores,
    },
  });

  async function cookieDe(id: string): Promise<string> {
    const p = perfiles.get(id);
    const r = p?.cuentaDemo
      ? await app.request('/api/v1/panel/sesion/demostracion', { method: 'POST' })
      : await app.request('/api/v1/panel/sesion', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            correo: `${id}@example.test`,
            contrasena,
            codigo: codigos.get(id),
          }),
        });
    if (r.status !== 200) throw new Error(`No se pudo entrar como ${id}: ${r.status}`);
    return (r.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
  }

  return { app, memoria, auditoria, cookieDe };
}
