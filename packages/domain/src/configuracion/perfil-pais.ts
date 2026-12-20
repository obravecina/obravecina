/**
 * Perfil de país (009 research.md D-141; FR-015, FR-016, FR-017). Un archivo por país en
 * `config/paises/<codigo>.json`, con la forma de `contracts/perfil-pais.schema.json`. El esquema
 * valida la forma; `validarPerfilPais` valida lo que el esquema no puede: claves, nivel, rango,
 * sentido de privacidad y detector contra el catálogo y el manifiesto. Puro, sin nube.
 */
import { NIVELES, type Parametro } from './catalogo.js';

export interface EmergenciaPais {
  readonly numero: string;
  /** Clave del catálogo de mensajes es/en (principio IX), por ejemplo `paises.pe.emergencias.policia`. */
  readonly servicio: string;
}

export interface ValorPaisPerfil {
  readonly valor: number | string;
  /** Rango que el país deja a los niveles de abajo (FR-009). */
  readonly rangoAbajo?: { readonly min: number; readonly max: number };
}

export interface PerfilPais {
  /** ISO 3166-1 alfa-2 en minúsculas; igual al nombre del archivo. */
  readonly codigo: string;
  readonly leyDatos: string;
  readonly politicaUrl: string;
  readonly emergencias: readonly EmergenciaPais[];
  readonly identificadorObra: { readonly nombre: string; readonly patron: string };
  readonly zonaHoraria: string;
  readonly idioma: 'es' | 'en';
  readonly detectorPlacas: {
    readonly id: string;
    readonly version: string;
    readonly sha256: string;
  };
  readonly parametros: Readonly<Record<string, ValorPaisPerfil>>;
}

/** Un detector del manifiesto de modelos (`packages/edge-blur/src/manifiesto.ts`). */
export interface DetectorManifiesto {
  readonly nombre: string;
  readonly version: string;
  readonly sha256: string;
}

export type MotivoPerfil =
  | 'codigo_no_coincide'
  | 'clave_desconocida'
  | 'solo_codigo'
  | 'nivel_no_permitido'
  | 'tipo'
  | 'valor_no_permitido'
  | 'fuera_de_rango'
  | 'menos_privado'
  | 'rango_abajo_fuera_de_rango'
  | 'detector_desconocido'
  | 'detector_huella_distinta';

export interface ProblemaPerfil {
  readonly motivo: MotivoPerfil;
  /** Dónde está el problema, por ejemplo `parametros.difuminado.umbral_caras`. */
  readonly ruta: string;
  readonly detalle: string;
}

export type ResultadoPerfil =
  { readonly ok: true } | { readonly ok: false; readonly problemas: readonly ProblemaPerfil[] };

function problemasDeValor(clave: string, entrada: ValorPaisPerfil, p: Parametro): ProblemaPerfil[] {
  const ruta = `parametros.${clave}`;
  const problema = (motivo: MotivoPerfil, detalle: string): ProblemaPerfil[] => [
    { motivo, ruta, detalle },
  ];
  const { valor, rangoAbajo } = entrada;

  if (p.cambiaDesde === 'solo_codigo') {
    return problema('solo_codigo', `${clave} solo se cambia por pull request.`);
  }
  if (NIVELES.indexOf('pais') > NIVELES.indexOf(p.cambiaDesde as (typeof NIVELES)[number])) {
    return problema('nivel_no_permitido', `${clave} no admite un valor a nivel de país.`);
  }

  if (p.tipo === 'texto') {
    if (rangoAbajo) {
      return problema('rango_abajo_fuera_de_rango', `${clave} es un texto y no lleva rango.`);
    }
    if (typeof valor !== 'string' || !p.permitidos.includes(valor)) {
      return problema('valor_no_permitido', `${clave} solo admite: ${p.permitidos.join(', ')}.`);
    }
    return [];
  }

  if (typeof valor !== 'number' || !Number.isFinite(valor)) {
    return problema('tipo', `${clave} es numérico.`);
  }
  if (p.tipo === 'entero' && !Number.isInteger(valor)) {
    return problema('tipo', `${clave} es un entero.`);
  }
  if (valor < p.min || valor > p.max) {
    return problema('fuera_de_rango', `${clave} va de ${p.min} a ${p.max}.`);
  }
  if (
    (p.privacidad === 'solo_bajar' && valor > p.defecto) ||
    (p.privacidad === 'solo_subir' && valor < p.defecto)
  ) {
    return problema(
      'menos_privado',
      `${clave} solo puede ir hacia más privacidad que ${p.defecto}.`,
    );
  }
  if (rangoAbajo) {
    const { min, max } = rangoAbajo;
    if (min > max || min < p.min || max > p.max || valor < min || valor > max) {
      return problema(
        'rango_abajo_fuera_de_rango',
        `El rango ${min}–${max} de ${clave} debe estar dentro de ${p.min}–${p.max} y contener ${valor}.`,
      );
    }
  }
  return [];
}

/**
 * Valida un perfil de país contra el catálogo y el manifiesto de detectores. `archivo` es el
 * nombre del archivo sin extensión: el `codigo` del perfil debe ser igual. Devuelve todos los
 * problemas encontrados, cada uno con su motivo (FR-016).
 */
export function validarPerfilPais(
  perfil: PerfilPais,
  catalogo: readonly Parametro[],
  detectores: readonly DetectorManifiesto[],
  archivo?: string,
): ResultadoPerfil {
  const problemas: ProblemaPerfil[] = [];

  if (archivo !== undefined && perfil.codigo !== archivo) {
    problemas.push({
      motivo: 'codigo_no_coincide',
      ruta: 'codigo',
      detalle: `El código ${perfil.codigo} no coincide con el archivo ${archivo}.`,
    });
  }

  const porClave = new Map(catalogo.map((p) => [p.clave, p]));
  for (const [clave, entrada] of Object.entries(perfil.parametros)) {
    const p = porClave.get(clave);
    if (!p) {
      problemas.push({
        motivo: 'clave_desconocida',
        ruta: `parametros.${clave}`,
        detalle: `${clave} no está en el catálogo de parámetros.`,
      });
      continue;
    }
    problemas.push(...problemasDeValor(clave, entrada, p));
  }

  const { id, version, sha256 } = perfil.detectorPlacas;
  const detector = detectores.find((d) => d.nombre === id && d.version === version);
  if (!detector) {
    problemas.push({
      motivo: 'detector_desconocido',
      ruta: 'detectorPlacas',
      detalle: `El detector ${id} ${version} no está en el manifiesto de modelos.`,
    });
  } else if (detector.sha256 !== sha256) {
    problemas.push({
      motivo: 'detector_huella_distinta',
      ruta: 'detectorPlacas.sha256',
      detalle: `El sha256 de ${id} ${version} no coincide con el del manifiesto.`,
    });
  }

  return problemas.length === 0 ? { ok: true } : { ok: false, problemas };
}
