import { randomInt, randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import {
  IdentidadEnMemoria,
  RelojFijo,
  RepositorioCasosEnMemoria,
  RepositorioPaginaPublicaEnMemoria,
  type CasoEnMemoria,
} from '@obravecina/adapters-local';
import {
  ErrorLlm,
  type ActividadPanel,
  type EntradaAuditoriaNueva,
  type LlmProvider,
  type PedidoLlm,
  type PerfilPanel,
  type RepositorioPanel,
  type RespuestaLlm,
} from '@obravecina/ports';
import { crearApp } from '../../app.js';
import { AHORA, MUNICIPALIDAD_ID, PUNTO } from './prueba-apoyo.js';

/** Apoyo de las pruebas del panel de casos (006 US2): panel con roles, casos en memoria y una IA espía. */

export const OBRA_ID = PUNTO.obraId;
export const MODELO = 'us.amazon.nova-2-lite-v1:0';
export const BORRADOR_BUENO = JSON.stringify({
  respuesta: 'La obra termina en marzo de 2027, según la ficha oficial de la obra.',
  fuera_de_tema: false,
});

export function perfil(id: string, rol: PerfilPanel['rol']): PerfilPanel {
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

/** Una IA que cuenta los pedidos y responde lo que se le pide; nunca toca la red. */
export class LlmEspia implements LlmProvider {
  readonly pedidos: PedidoLlm[] = [];
  respuesta: string | Error = BORRADOR_BUENO;
  tokens = { entrada: 1_000, salida: 200 };
  async completar(pedido: PedidoLlm): Promise<RespuestaLlm> {
    this.pedidos.push(pedido);
    if (this.respuesta instanceof Error) throw this.respuesta;
    return {
      texto: this.respuesta,
      tokensEntrada: this.tokens.entrada,
      tokensSalida: this.tokens.salida,
      modelo: pedido.modelo,
    };
  }
}

export const errorLlm = (tipo: ConstructorParameters<typeof ErrorLlm>[0]) =>
  new ErrorLlm(tipo, 'falla de prueba');

export function prepararCasos(opciones: { conIa?: boolean } = {}) {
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
  const datos = {
    perfil: async (id: string) => perfiles.get(id) ?? null,
    actividad: async (id: string) => actividad.get(id) ?? null,
    registrar: async (id: string, valor: ActividadPanel) => void actividad.set(id, valor),
    activar: async () => {},
    publicarEnIngles: async () => true,
    auditar: async (entrada: EntradaAuditoriaNueva) => void auditoria.push(entrada),
  } as unknown as RepositorioPanel;

  const casos = new RepositorioCasosEnMemoria({ ahora: () => reloj.ahora() });
  casos.sembrarObra({
    id: OBRA_ID,
    municipalidadId: MUNICIPALIDAD_ID,
    cui: '1234567',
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
  const sembrar = (cambios: Partial<CasoEnMemoria> = {}) =>
    casos.sembrarCaso({
      obraId: OBRA_ID,
      codigoHash: `h${randomUUID().replaceAll('-', '')}`.padEnd(43, 'x'),
      ...cambios,
    });
  const consulta = sembrar({ pregunta: '¿Hasta cuándo dura la obra?' });
  const sensible = sembrar({
    pregunta: 'Pidieron plata para dejarme pasar',
    marca: 'sensible',
    barrera: 'lista',
    requierePersona: true,
    estado: 'atencion_personal',
  });
  const denuncia = sembrar({
    via: 'denuncia',
    pregunta: 'Quiero denunciar un abuso',
    barrera: 'boton',
    requierePersona: true,
    estado: 'atencion_personal',
  });

  const llm = new LlmEspia();
  // 007 FR-010: la página pública de la obra; publicar o retirar una pregunta frecuente la regenera.
  const paginaPublica = new RepositorioPaginaPublicaEnMemoria();
  paginaPublica.sembrarObra(OBRA_ID, 'DEMO-0001', 'activa', {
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
    panel: {
      identidad,
      reloj,
      datos,
      paginaPublica,
      casos,
      preguntasFrecuentes: casos,
      ...(opciones.conIa !== false && {
        consumoIa: casos,
        traductor: { llm, modelo: MODELO },
      }),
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
  async function enviar(id: string, ruta: string, cuerpo?: unknown, metodo = 'POST') {
    const cookie = await cookieDe(id);
    return app.request(`/api/v1/panel${ruta}`, {
      method: metodo,
      headers: { cookie, 'content-type': 'application/json' },
      ...(cuerpo !== undefined && { body: JSON.stringify(cuerpo) }),
    });
  }
  const leer = (id: string, ruta: string) => enviar(id, ruta, undefined, 'GET');
  return {
    app,
    casos,
    llm,
    auditoria,
    reloj,
    paginaPublica,
    enviar,
    leer,
    consulta,
    sensible,
    denuncia,
    sembrar,
  };
}
