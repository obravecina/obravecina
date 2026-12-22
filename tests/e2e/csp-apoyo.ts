import type { Page } from '@playwright/test';

/** El origen de fotos del build del proyecto `produccion` (playwright.config.ts). */
export const ORIGEN_FOTOS = 'http://localhost:8333';

export interface Vigilancia {
  /** Violaciones de CSP: eventos `securitypolicyviolation` y avisos del navegador. */
  readonly violaciones: string[];
  /** Orígenes de terceros pedidos (ni el propio ni el de fotos). */
  readonly terceros: string[];
  /** Workers que no cargaron y errores sin capturar de la página (D-199). */
  readonly errores: string[];
}

/**
 * Anota cada violación de CSP (014 SC-001) y cada pedido a un origen de terceros (SC-002). Hay que
 * llamarla antes de abrir la página.
 */
export async function vigilar(page: Page, origenPropio: string): Promise<Vigilancia> {
  const v: Vigilancia = { violaciones: [], terceros: [], errores: [] };
  page.on('console', (mensaje) => {
    if (/Content Security Policy/i.test(mensaje.text())) v.violaciones.push(mensaje.text());
    if (/Worker failed to load|Cross-Origin-(Embedder|Resource)-Policy/i.test(mensaje.text())) {
      v.errores.push(mensaje.text());
    }
  });
  page.on('pageerror', (error) => v.errores.push(error.message));
  page.on('request', (pedido) => {
    const url = pedido.url();
    if (url.startsWith('data:') || url.startsWith('blob:')) return;
    const origen = new URL(url).origin;
    if (origen !== origenPropio && origen !== ORIGEN_FOTOS) v.terceros.push(origen);
  });
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => {
      console.error(`Content Security Policy: ${e.effectiveDirective} ${e.blockedURI}`);
    });
  });
  return v;
}
