/**
 * Idioma de una pregunta, sin IA y sin red (006 FR-005, SC-004; research.md D-76). Puntúa las
 * palabras frecuentes de cada idioma y suma las letras propias del español. Si ninguno gana con
 * claridad, devuelve `otro`. Citado: data-model.md `casos.idioma`.
 */

export type IdiomaCaso = 'es' | 'en' | 'otro';

const ES = new Set(
  (
    'de la el los las un una unos unas que en es y o por para con sin del al se me mi tu su ' +
    'hay son esta este esto como cuando donde cual cuales cuanto cuanta quien quienes porque ' +
    'obra calle quiero saber costo hasta hora trabajan trabajar ruido noche normal termina ' +
    'empieza construye puedo ver gracias hola habra van vecinos vecina'
  ).split(' '),
);

const EN = new Set(
  (
    'the is are was were what when where how who which why will would does do did can could ' +
    'my your our this that these those of to and in on for with from it be been work project ' +
    'cost much many street finish contractor built here there closed tomorrow today want know ' +
    'thanks hello neighbors please'
  ).split(' '),
);

function palabrasDe(texto: string): string[] {
  return texto
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .split(/[^\p{L}]+/u)
    .filter(Boolean);
}

export function detectarIdioma(texto: string): IdiomaCaso {
  let es = 0;
  let en = 0;
  for (const p of palabrasDe(texto)) {
    if (ES.has(p)) es++;
    if (EN.has(p)) en++;
  }
  // Letras y signos propios del español (antes de quitar las marcas).
  es += (texto.match(/[ñÑ¿¡áéíóúÁÉÍÓÚ]/g) ?? []).length;
  if (es === en) return 'otro';
  return es > en ? (es > 0 ? 'es' : 'otro') : en > 0 ? 'en' : 'otro';
}
