// Pruebas de tipos de los puertos de la 008 (T045): las revisa `tsc -p .` (pnpm typecheck).
import type {
  AmbitoClave,
  ColaDeEnvios,
  ContadorLimites,
  Drenador,
  EmisorWebhook,
  RepositorioClavesApi,
  RepositorioEventosHechos,
  RepositorioObrasApi,
  RepositorioWebhooks,
  ResolvedorDns,
  ResultadoEnvioWebhook,
  ResultadoGuardarObra,
} from './index.js';

type Igual<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
type Afirmar<T extends true> = T;

export type Comprobaciones = [
  Afirmar<Igual<'limite_api_dia' extends AmbitoClave ? true : false, true>>,
  Afirmar<Igual<ReturnType<ColaDeEnvios['avisar']>, Promise<void>>>,
  Afirmar<Igual<ReturnType<ColaDeEnvios['drenar']>, Promise<number>>>,
  Afirmar<Igual<ReturnType<ResolvedorDns['resolver']>, Promise<readonly string[]>>>,
  Afirmar<Igual<ReturnType<ContadorLimites['contar']>, Promise<number>>>,
  Afirmar<Igual<ReturnType<Drenador>, Promise<number>>>,
  Afirmar<Igual<Awaited<ReturnType<EmisorWebhook['enviar']>>, ResultadoEnvioWebhook>>,
  Afirmar<Igual<Awaited<ReturnType<RepositorioObrasApi['guardar']>>, ResultadoGuardarObra>>,
  Afirmar<
    Igual<
      keyof RepositorioEventosHechos,
      'aprobarCapturaConEvento' | 'guardarPuntoConEvento' | 'idsDeEventos'
    >
  >,
  // `tomar` acepta ids de evento opcionales; `marcarUso` recibe la clave y la hora.
  Afirmar<Igual<Parameters<RepositorioWebhooks['tomar']>[2], readonly string[] | undefined>>,
  Afirmar<Igual<Parameters<RepositorioClavesApi['marcarUso']>, [id: string, ahora: Date]>>,
];

// Una obra `ajena` no lleva versión: no se puede filtrar la de una obra de otra municipalidad.
export const ajena: ResultadoGuardarObra = { resultado: 'ajena' };
// @ts-expect-error `ajena` no admite `version`
export const ajenaConVersion: ResultadoGuardarObra = { resultado: 'ajena', version: 3 };
// El emisor informa el código o un fallo, nunca nada.
// @ts-expect-error falta código o fallo
export const vacio: ResultadoEnvioWebhook = {};
