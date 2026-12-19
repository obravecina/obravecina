import { randomInt, randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import {
  AlmacenFotosEnMemoria,
  IdentidadEnMemoria,
  ProveedorClavesEnMemoria,
  RelojFijo,
  RepositorioCapturasEnMemoria,
  RepositorioDetectoresEnMemoria,
  RepositorioGruposEnMemoria,
  RepositorioHuellasEnMemoria,
  RepositorioOpinionesEnMemoria,
  RepositorioPaginaPublicaEnMemoria,
  RepositorioPuntosEnMemoria,
  RepositorioReducidasEnMemoria,
  RepositorioResultadosEnMemoria,
  RepositorioTemasEnMemoria,
  crearOrigenPedidoLocal,
} from '@obravecina/adapters-local';
import type {
  ActividadPanel,
  CapturaParaModerar,
  EntradaAuditoriaNueva,
  EntradaInstantanea,
  PerfilPanel,
  RepositorioPanel,
} from '@obravecina/ports';
import { crearApp } from '../../app.js';
import { ReductorImagenesFalso } from '../../publica/reductor-sharp.js';
import { AHORA, MUNICIPALIDAD_ID, PUNTO } from './prueba-apoyo.js';

/**
 * Apoyo de las pruebas de la página pública (007): panel con roles, fotos por moderar, almacén,
 * versiones livianas y página pública en memoria. La instantánea se arma como lo hace la base:
 * solo con las capturas aprobadas que tienen versión liviana.
 */

export const OBRA_ID = PUNTO.obraId;
export const CUI = 'DEMO-0001';
export const CAP_A = '00000000-0000-4000-8000-000000000a01';
export const CAP_B = '00000000-0000-4000-8000-000000000a02';
export const CAP_OTRA_MUNI = '00000000-0000-4000-8000-000000000a09';
export const OTRA_MUNICIPALIDAD = '00000000-0000-4000-8000-0000000000ff';

function perfil(id: string, rol: PerfilPanel['rol']): PerfilPanel {
  return {
    id,
    nombre: `Persona ${rol}`,
    municipalidadId: MUNICIPALIDAD_ID,
    rol,
    estado: 'activo',
    cuentaDemo: false,
    municipioDemo: false,
    funcionarioPrueba: false,
    maxHoras: 12,
    inactividadMin: 30,
    conservacionAnios: 5,
  };
}

const BYTES_ORIGINAL = new Uint8Array([1, 2, 3, 4, 5]);

/** Página pública en memoria cuya entrada sale de lo que hay en las capturas y las reducidas. */
class PaginaDePrueba extends RepositorioPaginaPublicaEnMemoria {
  constructor(
    private readonly capturas: Map<string, CapturaParaModerar & { capturadaEn?: Date }>,
    private readonly reducidas: RepositorioReducidasEnMemoria,
  ) {
    super();
  }
  override async entradaInstantanea(obraId: string): Promise<EntradaInstantanea | undefined> {
    const base = await super.entradaInstantanea(obraId);
    if (!base) return undefined;
    const fotos: EntradaInstantanea['fotos'][number][] = [];
    for (const cap of this.capturas.values()) {
      if (cap.estado !== 'aprobada') continue;
      const version = await this.reducidas.deCaptura(cap.id);
      if (!version) continue;
      fotos.push({
        puntoId: cap.puntoId,
        clave: version.clave,
        capturadaEn: cap.capturadaEn ?? AHORA,
      });
    }
    return { ...base, fotos };
  }
}

export function prepararPublica(opciones: { sinReductor?: boolean } = {}) {
  const reloj = new RelojFijo(AHORA);
  const identidad = new IdentidadEnMemoria({ ahora: () => AHORA, duracionSesionSegundos: 43200 });
  const perfiles = new Map<string, PerfilPanel>([
    ['admin', perfil('admin', 'administracion')],
    ['mod', perfil('mod', 'moderacion')],
    ['lect', perfil('lect', 'lectura')],
  ]);
  const contrasena = randomUUID();
  const codigos = new Map<string, string>();
  for (const id of perfiles.keys()) {
    const codigo = String(randomInt(100000, 1000000));
    codigos.set(id, codigo);
    identidad.registrar({ id, correo: `${id}@example.test`, nombre: id, contrasena, codigo });
  }
  const actividad = new Map<string, ActividadPanel>();
  const auditoria: EntradaAuditoriaNueva[] = [];

  const capturas = new Map<string, CapturaParaModerar & { capturadaEn?: Date }>();
  const sembrarCaptura = (
    id: string,
    estado: CapturaParaModerar['estado'],
    extra: Partial<CapturaParaModerar> = {},
  ) => {
    capturas.set(id, {
      id,
      obraId: OBRA_ID,
      municipalidadId: MUNICIPALIDAD_ID,
      puntoId: PUNTO.id,
      estado,
      objeto: estado === 'aprobada' ? `aprobadas/${id}.webp` : `revisadas/${id}.webp`,
      revisadaEn: AHORA,
      notaRechazoMax: 280,
      ...extra,
    });
  };

  const datos = {
    perfil: async (id: string) => perfiles.get(id) ?? null,
    actividad: async (id: string) => actividad.get(id) ?? null,
    registrar: async (id: string, valor: ActividadPanel) => void actividad.set(id, valor),
    activar: async () => {},
    auditar: async (entrada: EntradaAuditoriaNueva) => void auditoria.push(entrada),
    capturaParaModerar: async (muni: string, id: string) => {
      const cap = capturas.get(id);
      return cap && cap.municipalidadId === muni ? cap : null;
    },
    aprobarCaptura: async (_actor: unknown, id: string, d: { objeto: string }) => {
      const cap = capturas.get(id);
      if (!cap || cap.estado !== 'revisada') return false;
      capturas.set(id, { ...cap, estado: 'aprobada', objeto: d.objeto });
      return true;
    },
    retirarCaptura: async (
      _actor: unknown,
      id: string,
      d: { motivo: string; municipalidadId: string },
    ) => {
      const cap = capturas.get(id);
      if (!cap || cap.estado !== 'aprobada' || cap.municipalidadId !== d.municipalidadId)
        return false;
      capturas.set(id, { ...cap, estado: 'retirada' });
      return true;
    },
  } as unknown as RepositorioPanel;

  const almacen = new AlmacenFotosEnMemoria();
  const reductor = new ReductorImagenesFalso();
  const reducidas = new RepositorioReducidasEnMemoria();
  const paginaPublica = new PaginaDePrueba(capturas, reducidas);
  paginaPublica.sembrarObra(OBRA_ID, CUI, 'activa', {
    obra: { cui: CUI, nombre: 'Obra de demostración', estado: 'activa', municipalidad: 'Muni' },
    ficha: null,
    resultados: {
      obra: { base: 0, pocasOpiniones: true, promedio: null, distribucion: null, temasTop: null },
      puntos: {},
    },
    temas: [],
    puntos: [{ id: PUNTO.id, codigo: PUNTO.codigo, nombre: PUNTO.nombrePublico, estado: 'activo' }],
    fotos: [],
    respuestas: [],
    preguntasFrecuentes: [],
  });

  const opiniones = new RepositorioOpinionesEnMemoria();
  const puntos = new RepositorioPuntosEnMemoria([PUNTO]);
  const resultados = new RepositorioResultadosEnMemoria(
    opiniones,
    [PUNTO],
    [{ id: OBRA_ID, cui: '1234567' }],
    reloj,
  );
  const app = crearApp({
    panel: {
      identidad,
      reloj,
      datos,
      almacen,
      resultados,
      paginaPublica,
      reducidas,
      ...(!opciones.sinReductor && { reductor }),
    },
    v1: {
      puntos,
      capturas: new RepositorioCapturasEnMemoria(),
      detectores: new RepositorioDetectoresEnMemoria(),
      temas: new RepositorioTemasEnMemoria(),
      opiniones,
      resultados,
      huellas: new RepositorioHuellasEnMemoria(),
      grupos: new RepositorioGruposEnMemoria(),
      origen: crearOrigenPedidoLocal(),
      claves: new ProveedorClavesEnMemoria(),
      almacen,
      reloj,
      paginaPublica,
      reducidas,
      reductor,
    },
  });

  async function cookieDe(id: string) {
    const r = await app.request('/api/v1/panel/sesion', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ correo: `${id}@example.test`, contrasena, codigo: codigos.get(id) }),
    });
    expect(r.status).toBe(200);
    return (r.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
  }
  async function enviar(id: string, ruta: string, cuerpo?: unknown) {
    const cookie = await cookieDe(id);
    return app.request(`/api/v1/panel${ruta}`, {
      method: 'POST',
      headers: { cookie, 'content-type': 'application/json' },
      ...(cuerpo !== undefined && { body: JSON.stringify(cuerpo) }),
    });
  }

  /** Deja una foto `revisada` con su objeto en el almacén, lista para aprobar. */
  async function fotoPorAprobar(id: string) {
    sembrarCaptura(id, 'revisada');
    await almacen.guardar(`revisadas/${id}.webp`, BYTES_ORIGINAL, 'image/webp');
  }
  /** Deja una foto ya aprobada con sus versiones livianas (como si se hubiera aprobado antes). */
  async function fotoPublicada(id: string, capturadaEn: Date = AHORA) {
    await fotoPorAprobar(id);
    const cap = capturas.get(id);
    if (cap) capturas.set(id, { ...cap, capturadaEn });
    const r = await enviar('mod', `/fotos/${id}/aprobar`);
    expect(r.status).toBe(200);
  }

  return {
    app,
    almacen,
    reductor,
    reducidas,
    paginaPublica,
    reloj,
    auditoria,
    capturas,
    sembrarCaptura,
    fotoPorAprobar,
    fotoPublicada,
    cookieDe,
    enviar,
  };
}
