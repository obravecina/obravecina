import lista from './datos/nombres-frecuentes.json' with { type: 'json' };

/**
 * Filtro determinista de datos personales (FR-008; research.md D-42). Sin IA.
 * Oculta DNI, teléfonos peruanos y nombres de personas. El texto original no se guarda:
 * quien llama solo recibe el texto ya reemplazado.
 */

export const DATO_OCULTO_ES = '[dato oculto]';
export const DATO_OCULTO_EN = '[hidden]';

interface ListaNombres {
  readonly nombres: readonly string[];
  readonly apellidos: readonly string[];
}

const NOMBRES = new Set((lista as ListaNombres).nombres.map(normalizarNombre));
const APELLIDOS = new Set((lista as ListaNombres).apellidos.map(normalizarNombre));

function normalizarNombre(valor: string): string {
  return valor.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

function oculto(idioma: 'es' | 'en'): string {
  return idioma === 'en' ? DATO_OCULTO_EN : DATO_OCULTO_ES;
}

interface Tramo {
  readonly inicio: number;
  readonly fin: number;
}

function agregar(tramos: Tramo[], inicio: number, fin: number): void {
  if (fin <= inicio) return;
  tramos.push({ inicio, fin });
}

function buscar(texto: string, patron: RegExp, tramos: Tramo[]): void {
  patron.lastIndex = 0;
  for (const hallazgo of texto.matchAll(patron)) {
    if (hallazgo.index === undefined) continue;
    agregar(tramos, hallazgo.index, hallazgo.index + hallazgo[0].length);
  }
}

const TELEFONO_MOVIL = /(?<!\d)(?:\+?\s*51[\s.-]*)?9(?:[\s.-]*\d){8}(?!\d)/g;
const TELEFONO_LIMA = /(?<!\d)0?1[\s.-]*(?:\d[\s.-]*){6}\d(?!\d)/g;
const TELEFONO_PROVINCIA = /(?<!\d)0[2-9]\d(?:[\s.-]*\d){6}(?!\d)/g;
const DNI_SEGUIDO = /(?<!\d)\d{8}(?!\d)/g;
const DNI_SEPARADO =
  /(?<!\d)(?:\d{2}[.\s-]\d{3}[.\s-]\d{3}|\d{4}[.\s-]\d{4}|\d{2}\s\d{3}\s\d{3})(?!\d)/g;

const TRATAMIENTO =
  /(?:llamen\s+a|pregunten\s+por|hablar\s+con|el\s+ingeniero|la\s+ingeniera|ingeniero|ingeniera|el\s+se[nñ]or|la\s+se[nñ]ora|se[nñ]or|se[nñ]ora|ing\.?|sra\.?|sr\.?|do[nñ]a|don)\s+/giu;

const PALABRA_NOMBRE = /^[A-ZÁÉÍÓÚÑ][\p{L}'’-]*/u;

function cubrirTelefonosYDni(texto: string, tramos: Tramo[]): void {
  buscar(texto, TELEFONO_MOVIL, tramos);
  buscar(texto, TELEFONO_LIMA, tramos);
  buscar(texto, TELEFONO_PROVINCIA, tramos);
  buscar(texto, DNI_SEPARADO, tramos);
  buscar(texto, DNI_SEGUIDO, tramos);
}

function solapa(tramos: readonly Tramo[], inicio: number, fin: number): boolean {
  return tramos.some((t) => inicio < t.fin && fin > t.inicio);
}

function cubrirNombres(texto: string, tramos: Tramo[]): void {
  TRATAMIENTO.lastIndex = 0;
  for (const hallazgo of texto.matchAll(TRATAMIENTO)) {
    if (hallazgo.index === undefined) continue;
    let cursor = hallazgo.index + hallazgo[0].length;
    const inicioNombre = cursor;
    let palabras = 0;
    while (palabras < 3 && cursor < texto.length) {
      const resto = texto.slice(cursor);
      const palabra = PALABRA_NOMBRE.exec(resto);
      if (!palabra) break;
      cursor += palabra[0].length;
      palabras += 1;
      if (texto[cursor] === ' ') cursor += 1;
      else break;
    }
    if (palabras > 0) agregar(tramos, inicioNombre, cursor - (texto[cursor - 1] === ' ' ? 1 : 0));
  }

  const palabras = [...texto.matchAll(/[A-ZÁÉÍÓÚÑ][\p{L}'’-]*/gu)];
  for (let i = 0; i < palabras.length - 1; i++) {
    const a = palabras[i];
    const b = palabras[i + 1];
    if (!a || !b || a.index === undefined || b.index === undefined) continue;
    const entre = texto.slice(a.index + a[0].length, b.index);
    if (!/^\s+$/.test(entre)) continue;
    if (!NOMBRES.has(normalizarNombre(a[0])) || !APELLIDOS.has(normalizarNombre(b[0]))) continue;
    const inicio = a.index;
    const fin = b.index + b[0].length;
    if (!solapa(tramos, inicio, fin)) agregar(tramos, inicio, fin);
  }
}

function fusionar(tramos: readonly Tramo[]): Tramo[] {
  const orden = [...tramos].sort((a, b) => a.inicio - b.inicio || a.fin - b.fin);
  const salida: Tramo[] = [];
  for (const tramo of orden) {
    const ultimo = salida[salida.length - 1];
    if (!ultimo || tramo.inicio > ultimo.fin) salida.push({ ...tramo });
    else if (tramo.fin > ultimo.fin)
      salida[salida.length - 1] = { inicio: ultimo.inicio, fin: tramo.fin };
  }
  return salida;
}

/**
 * Reemplaza nombres, DNI y teléfonos por el texto del catálogo del idioma.
 * El idioma es el de la municipalidad (D-42).
 */
export function filtrarDatosPersonales(texto: string, idioma: 'es' | 'en'): string {
  const tramos: Tramo[] = [];
  cubrirTelefonosYDni(texto, tramos);
  cubrirNombres(texto, tramos);
  const unidos = fusionar(tramos);
  if (unidos.length === 0) return texto;
  const marca = oculto(idioma);
  let salida = '';
  let cursor = 0;
  for (const tramo of unidos) {
    salida += texto.slice(cursor, tramo.inicio) + marca;
    cursor = tramo.fin;
  }
  salida += texto.slice(cursor);
  return salida;
}

/** Comentario listo para guardar: texto filtrado, o `null` si no queda nada. */
export function filtrarComentario(
  texto: string | null,
  idioma: 'es' | 'en',
): { readonly comentario: string | null; readonly tuvoOcultamiento: boolean } {
  if (texto === null) return { comentario: null, tuvoOcultamiento: false };
  const filtrado = filtrarDatosPersonales(texto, idioma);
  const tuvoOcultamiento = filtrado !== texto;
  const limpio = filtrado.trim();
  return { comentario: limpio.length === 0 ? null : limpio, tuvoOcultamiento };
}
