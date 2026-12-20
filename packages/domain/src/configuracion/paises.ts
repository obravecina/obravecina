/**
 * Registro de perfiles de país (009 US6; research.md D-141; FR-015, FR-017). Los perfiles viven en
 * `config/paises/<código>.json`; `pnpm parametros:generar` los reúne en `datos/paises.json`, que se
 * importa al compilar. Así un país nuevo es un archivo JSON, sus textos y una migración generada,
 * sin tocar el código (SC-006). Puro, sin nube.
 */
import perfiles from '../datos/paises.json' with { type: 'json' };
import type { EmergenciaPais, PerfilPais } from './perfil-pais.js';

/** El país de una municipalidad que no dice otro (`municipalidades.pais` vale `pe` por defecto). */
export const PAIS_POR_DEFECTO = 'pe';

export interface RegistroPerfiles {
  /** El perfil del país; falla con un código que no existe (nunca cae en otro país). */
  perfilDe(codigo?: string): PerfilPais;
  codigos(): readonly string[];
}

export function crearRegistroPerfiles(
  porCodigo: Readonly<Record<string, PerfilPais>>,
): RegistroPerfiles {
  return {
    perfilDe(codigo = PAIS_POR_DEFECTO) {
      const perfil = porCodigo[codigo];
      if (!perfil) throw new Error(`No hay perfil de país para «${codigo}»`);
      return perfil;
    },
    codigos: () => Object.keys(porCodigo).sort(),
  };
}

const registro = crearRegistroPerfiles(perfiles as unknown as Record<string, PerfilPais>);

export const perfilDe = registro.perfilDe;
export const codigosDePaises = registro.codigos;

/** Zona horaria del país (`America/Lima` para Perú): define el día y la semana locales. */
export function zonaHorariaDe(codigo?: string): string {
  return perfilDe(codigo).zonaHoraria;
}

/** Expresión (anclada) del identificador oficial de obra del país: el CUI en Perú. */
export function patronIdentificadorObra(codigo?: string): string {
  return perfilDe(codigo).identificadorObra.patron;
}

/** Los teléfonos de emergencia del país, con la clave del servicio (`policia`, `bomberos`, …). */
export function emergenciasDe(
  codigo?: string,
): readonly (EmergenciaPais & { readonly clave: string })[] {
  return perfilDe(codigo).emergencias.map((e) => ({
    ...e,
    clave: e.servicio.split('.').at(-1) ?? '',
  }));
}
