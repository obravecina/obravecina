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

/** Mantiene `<html lang>` y el título en el idioma activo, y recuerda la elección. */
export function sincronizarDocumento(instancia: i18n, almacen?: Pick<Storage, 'setItem'>): void {
  const aplicar = (lng: string) => {
    const idioma = esIdioma(lng) ? lng : IDIOMA_POR_DEFECTO;
    document.documentElement.lang = IDIOMAS[idioma].htmlLang;
    document.title = instancia.t('app.titulo');
  };
  aplicar(instancia.language);
  instancia.on('languageChanged', (lng) => {
    aplicar(lng);
    try {
      almacen?.setItem(CLAVE_IDIOMA_GUARDADO, lng);
    } catch {
      // Modo privado o almacenamiento lleno: la elección dura solo esta visita.
    }
  });
}
