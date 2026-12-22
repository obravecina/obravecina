/**
 * Verifica el `index.html` del build de la web (014, FR-013): trae la meta CSP esperada (la misma
 * que arma `politicaSeguridad` con `OBRAVECINA_CSP_ORIGENES`), antes de cualquier script o estilo,
 * sin `frame-ancestors` (FR-018), y sin scripts ni estilos en línea (FR-004, D-197).
 *
 * Uso: `pnpm csp:verificar` después del build de la web (lee `apps/web/dist/index.html`).
 */
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  leerOrigenesCsp,
  politicaSeguridad,
} from '../../packages/domain/src/seguridad/politica.ts';

export const INDICE = 'apps/web/dist/index.html';

const META_CSP = /<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]*)"\s*\/?>/gi;

const desescapar = (texto: string) =>
  texto
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&amp;/g, '&');

/** Devuelve los problemas del HTML (lista vacía si está bien). */
export function verificarCsp(html: string, cspEsperada: string): string[] {
  const problemas: string[] = [];
  const metas = [...html.matchAll(META_CSP)];
  if (metas.length !== 1) {
    problemas.push(`Se esperaba una meta CSP y hay ${metas.length}.`);
  }
  const meta = metas[0];
  if (meta) {
    const csp = desescapar(meta[1] ?? '');
    if (csp !== cspEsperada) {
      problemas.push(
        `La meta CSP no es la esperada.\n  hay:      ${csp}\n  esperada: ${cspEsperada}`,
      );
    }
    if (csp.includes('frame-ancestors')) {
      problemas.push('La meta CSP lleva frame-ancestors, que una meta no admite.');
    }
    const antes = html.slice(0, meta.index);
    if (/<script|<link|<style/i.test(antes)) {
      problemas.push('Hay scripts o estilos antes de la meta CSP: no quedarían cubiertos.');
    }
  }
  for (const etiqueta of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    if (!/\bsrc=/.test(etiqueta[1] ?? '') || (etiqueta[2] ?? '').trim() !== '') {
      problemas.push('Hay un script en línea en index.html.');
    }
  }
  if (/<style\b/i.test(html)) problemas.push('Hay un <style> en línea en index.html.');
  if (/\sstyle=/i.test(html)) problemas.push('Hay un atributo style en index.html.');
  if (/\son[a-z]+=/i.test(html))
    problemas.push('Hay un manejador de eventos en línea en index.html.');
  return problemas;
}

function main(): void {
  if (!existsSync(INDICE)) {
    console.error(`No existe ${INDICE}: corre antes el build de la web.`);
    process.exit(1);
  }
  const esperada = politicaSeguridad({
    origenesFotos: leerOrigenesCsp(process.env['OBRAVECINA_CSP_ORIGENES']),
  }).cspMeta;
  const problemas = verificarCsp(readFileSync(INDICE, 'utf8'), esperada);
  if (problemas.length > 0) {
    for (const p of problemas) console.error(p);
    process.exit(1);
  }
  console.log(`${INDICE} trae la meta CSP esperada y ningún script ni estilo en línea.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
