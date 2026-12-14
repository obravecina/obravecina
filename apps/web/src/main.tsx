import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { I18nextProvider } from 'react-i18next';
import { App } from './App.js';
import {
  CLAVE_IDIOMA_GUARDADO,
  crearI18n,
  detectarIdioma,
  sincronizarDocumento,
} from './i18n/index.js';

/** `localStorage` puede lanzar un error si el navegador lo bloquea; entonces no se recuerda. */
function almacenLocal(): Storage | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

const almacen = almacenLocal();
const i18n = crearI18n(
  detectarIdioma(almacen?.getItem(CLAVE_IDIOMA_GUARDADO), navigator.languages),
);
sincronizarDocumento(i18n, almacen);

const raiz = document.getElementById('root');
if (!raiz) throw new Error('#root not found');

createRoot(raiz).render(
  <StrictMode>
    <I18nextProvider i18n={i18n}>
      <App />
    </I18nextProvider>
  </StrictMode>,
);
