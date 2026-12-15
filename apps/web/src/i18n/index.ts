import { createInstance, type i18n } from 'i18next';
import { initReactI18next } from 'react-i18next';
import { en } from './en.js';
import { es } from './es.js';
import {
  CLAVE_IDIOMA_GUARDADO,
  IDIOMAS,
  IDIOMA_POR_DEFECTO,
  type Idioma,
  esIdioma,
} from './idiomas.js';

export * from './idiomas.js';

export const recursos = {
  es: { translation: es },
  en: { translation: en },
} as const;

/** Crea una instancia de i18next ya lista (los catálogos van incluidos, sin red). */
export function crearI18n(idioma: Idioma): i18n {
  const instancia = createInstance();
  void instancia.use(initReactI18next).init({
    resources: recursos,
    lng: idioma,
    fallbackLng: IDIOMA_POR_DEFECTO,
    supportedLngs: Object.keys(IDIOMAS),
    initAsync: false,
    interpolation: { escapeValue: false },
    returnNull: false,
  });
  return instancia;
}

export interface OpcionesSincronizacion {
  /** Dónde recordar la elección del selector. */
  readonly almacen?: Pick<Storage, 'setItem'> | undefined;
  /** Se llama al cambiar de idioma, para dejar `?lang=` en la URL. */
  readonly alCambiarIdioma?: ((idioma: Idioma) => void) | undefined;
}

/** Mantiene `<html lang>` y el título en el idioma activo, recuerda la elección y avisa del cambio. */
export function sincronizarDocumento(instancia: i18n, opciones: OpcionesSincronizacion = {}): void {
  const aplicar = (lng: string): Idioma => {
    const idioma = esIdioma(lng) ? lng : IDIOMA_POR_DEFECTO;
    document.documentElement.lang = IDIOMAS[idioma].htmlLang;
    document.title = instancia.t('app.titulo');
    return idioma;
  };
  aplicar(instancia.language);
  instancia.on('languageChanged', (lng) => {
    const idioma = aplicar(lng);
    try {
      opciones.almacen?.setItem(CLAVE_IDIOMA_GUARDADO, idioma);
    } catch {
      // Modo privado o almacenamiento lleno: la elección dura solo esta visita.
    }
    opciones.alCambiarIdioma?.(idioma);
  });
}
