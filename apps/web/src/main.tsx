import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { I18nextProvider } from 'react-i18next';
import { App } from './App.js';
import './estilos/fuentes.js';
import './estilos/tokens.css';
import './estilos/base.css';
import './estilos/componentes.css';
import './estilos/vistas.css';
import {
  CLAVE_IDIOMA_GUARDADO,
  PARAMETRO_IDIOMA,
  crearI18n,
  detectarIdioma,
  sincronizarDocumento,
  urlConIdioma,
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
  detectarIdioma({
    consulta: new URLSearchParams(window.location.search).get(PARAMETRO_IDIOMA),
    guardado: almacen?.getItem(CLAVE_IDIOMA_GUARDADO),
    navegador: navigator.languages,
  }),
);
sincronizarDocumento(i18n, {
  almacen,
  alCambiarIdioma: (idioma) =>
    window.history.replaceState(
      window.history.state,
      '',
      urlConIdioma(window.location.href, idioma),
    ),
});

const raiz = document.getElementById('root');
if (!raiz) throw new Error('#root not found');

createRoot(raiz).render(
  <StrictMode>
    <I18nextProvider i18n={i18n}>
      <App />
    </I18nextProvider>
  </StrictMode>,
);

// Service worker de la PWA (research.md D-24; T031): se actualiza solo al haber versión nueva.
registerSW({ immediate: true });
