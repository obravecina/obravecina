import type { OpcionesApp } from './app.js';
import { valorVigente } from '@obravecina/domain';
import type { LlmProvider } from '@obravecina/ports';
import { crearContenedor, ErrorConfiguracion, type Contenedor } from './contenedor.js';
import {
  tareaAnonimizarAuditoria,
  tareaReinicioDemostracion,
  tareaSesionesVencidas,
  tareaClavesVencidas,
  tareaHuellasVencidas,
  tareaReservasVencidas,
  tareaRevisionesPendientes,
  tareaPropuestasVencidas,
  tareaCuposPropuestaVencidos,
  tareaAreaPropuestas,
  tareaPropuestasArchivadas,
  tareaCasos,
  tareaFotosPropuestaVencidas,
  tareaRevisionesPropuestas,
  tareaPaginaPublica,
  tareaReducidas,
} from './rutas/cron.js';
import type { DependenciasV1 } from './rutas/v1/dependencias.js';

type Entorno = Readonly<Record<string, string | undefined>>;

export interface Arranque {
  readonly opciones: Omit<OpcionesApp, 'registrador'>;
  /** Avisos para el registro del servidor. Nombran variables, nunca sus valores. */
  readonly avisos: readonly string[];
}

/**
 * Qué monta el servidor según el entorno (T078; ADR 0009; research.md D-05).
 *
 * - Sin `OBRAVECINA_NUBE` no hay adaptadores: la API solo sirve `/api/salud`. Así `pnpm dev`
 *   arranca sin nube.
 * - Con `OBRAVECINA_NUBE`, el contenedor valida las variables. Si falta alguna, las rutas /v1 y
 *   el cron no se montan y se avisa con los nombres de las variables. El servidor sigue arriba:
 *   también sirve la PWA, y una variable olvidada no debe tumbar el sitio entero.
 * - Sin `CRON_SECRET`, `POST /api/cron` no se monta y se avisa.
 */
export function opcionesDeArranque(
  entorno: Entorno,
  crear: (entorno: Entorno) => Contenedor = crearContenedor,
): Arranque {
  const avisos: string[] = [];
  const urlBackend = entorno['AMPLIFY_BACKEND_URL'] || undefined;
  const base = { ...(urlBackend && { urlBackend }) };

  if (!entorno['OBRAVECINA_NUBE']) {
    avisos.push('Sin OBRAVECINA_NUBE: solo se sirve /api/salud.');
    return { opciones: base, avisos };
  }

  let contenedor: Contenedor;
  let v1: DependenciasV1;
  try {
    contenedor = crear(entorno);
    v1 = {
      puntos: contenedor.repositorioPuntos(),
      capturas: contenedor.repositorioCapturas(),
      detectores: contenedor.repositorioDetectores(),
      temas: contenedor.repositorioTemas(),
      opiniones: contenedor.repositorioOpiniones(),
      resultados: contenedor.repositorioResultados(),
      huellas: contenedor.repositorioHuellas(),
      grupos: contenedor.repositorioGrupos(),
      ...(contenedor.repositorioPropuestas && { propuestas: contenedor.repositorioPropuestas() }),
      ...(contenedor.repositorioCasos && { casos: contenedor.repositorioCasos() }),
      ...(contenedor.repositorioPreguntasFrecuentes && {
        preguntasFrecuentes: contenedor.repositorioPreguntasFrecuentes(),
      }),
      // Página pública (007 D-104, D-96): solo si el contenedor ofrece los tres.
      ...(contenedor.repositorioPaginaPublica &&
        contenedor.repositorioReducidas &&
        contenedor.reductorImagenes && {
          paginaPublica: contenedor.repositorioPaginaPublica(),
          reducidas: contenedor.repositorioReducidas(),
          reductor: contenedor.reductorImagenes(),
        }),
      origen: contenedor.origenPedido(),
      claves: contenedor.proveedorClaves(),
      almacen: contenedor.almacenFotos(),
      reloj: contenedor.reloj(),
    };
  } catch (error) {
    if (!(error instanceof ErrorConfiguracion)) throw error;
    avisos.push(`${error.message}: no se montan /api/v1 ni /api/cron.`);
    return { opciones: base, avisos };
  }

  const identidad = contenedor.identidad();
  // La IA que propone el inglés es opcional: sin ella el panel sigue y solo la traducción falta.
  let traductor: { llm: LlmProvider; modelo: string } | undefined;
  try {
    const clave = contenedor.eleccion.ia === 'vertex' ? 'ia.modelo_vertex' : 'ia.modelo_bedrock';
    traductor = { llm: contenedor.llm(), modelo: String(valorVigente(clave)) };
  } catch {
    traductor = undefined;
  }
  const panel = identidad
    ? {
        identidad,
        datos: contenedor.repositorioPanel(),
        reloj: v1.reloj,
        almacen: v1.almacen,
        origen: contenedor.origenPedido(),
        ...(v1.resultados && { resultados: v1.resultados }),
        ...(v1.temas && { temas: v1.temas }),
        ...(contenedor.repositorioPropuestasPanel && {
          propuestas: contenedor.repositorioPropuestasPanel(),
        }),
        ...(contenedor.repositorioCasosPanel && { casos: contenedor.repositorioCasosPanel() }),
        ...(contenedor.repositorioPreguntasFrecuentes && {
          preguntasFrecuentes: contenedor.repositorioPreguntasFrecuentes(),
        }),
        ...(contenedor.repositorioCasos && { consumoIa: contenedor.repositorioCasos() }),
        ...(v1.paginaPublica &&
          v1.reducidas &&
          v1.reductor && {
            paginaPublica: v1.paginaPublica,
            reducidas: v1.reducidas,
            reductor: v1.reductor,
          }),
        ...(traductor && { traductor }),
      }
    : undefined;
  if (!panel) avisos.push('Sin BETTER_AUTH_SECRET o DATABASE_URL no se monta el panel.');
  const rutas = { ...base, v1, ...(panel && { panel }) };
  const secreto = entorno['CRON_SECRET'];
  if (!secreto) {
    avisos.push('Sin CRON_SECRET: no se monta /api/cron.');
    return { opciones: rutas, avisos };
  }

  return {
    opciones: {
      ...rutas,
      cron: {
        secreto,
        reloj: v1.reloj,
        registro: contenedor.registroCron(),
        tareas: [
          ...(panel
            ? [
                tareaSesionesVencidas(panel.identidad, panel.datos),
                tareaReinicioDemostracion(
                  panel.datos,
                  v1.reducidas ? { reducidas: v1.reducidas, almacen: v1.almacen } : undefined,
                ),
                tareaAnonimizarAuditoria(panel.datos),
              ]
            : []),
          tareaClavesVencidas(v1.claves),
          ...(v1.huellas ? [tareaHuellasVencidas(v1.huellas, v1.claves)] : []),
          tareaReservasVencidas(v1.capturas),
          tareaRevisionesPendientes({
            capturas: v1.capturas,
            almacen: v1.almacen,
            reloj: v1.reloj,
            ...(v1.detectores && { detectores: v1.detectores }),
          }),
          ...(v1.casos ? [tareaCasos(v1.casos)] : []),
          ...(v1.reducidas && v1.paginaPublica && v1.reductor
            ? [
                tareaReducidas({
                  reducidas: v1.reducidas,
                  paginaPublica: v1.paginaPublica,
                  almacen: v1.almacen,
                  reductor: v1.reductor,
                  reloj: v1.reloj,
                }),
              ]
            : []),
          ...(v1.paginaPublica
            ? [tareaPaginaPublica({ paginaPublica: v1.paginaPublica, reloj: v1.reloj })]
            : []),
          ...(v1.propuestas
            ? [
                tareaPropuestasVencidas(v1.propuestas, v1.almacen),
                tareaCuposPropuestaVencidos(v1.propuestas),
                tareaAreaPropuestas(v1.propuestas),
                tareaPropuestasArchivadas(v1.propuestas),
                ...(panel
                  ? [
                      tareaFotosPropuestaVencidas({
                        propuestas: v1.propuestas,
                        almacen: v1.almacen,
                        datos: panel.datos,
                      }),
                    ]
                  : []),
                tareaRevisionesPropuestas({
                  propuestas: v1.propuestas,
                  almacen: v1.almacen,
                  reloj: v1.reloj,
                  ...(v1.detectores && { detectores: v1.detectores }),
                }),
              ]
            : []),
        ],
      },
    },
    avisos,
  };
}
