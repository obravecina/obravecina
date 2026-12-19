/**
 * Detección de temas sensibles y peligros, sin IA y con falla cerrada (006 FR-008, FR-020,
 * FR-021; research.md D-75). Función pura: el servidor decide y el teléfono la corre solo para
 * mostrar al instante los teléfonos de emergencia.
 *
 * Citado: data-model.md `palabras_clave.termino`, `palabras_clave.tipo` y `casos.barrera`.
 */
import lista from './datos/palabras-sensibles.json' with { type: 'json' };

export type TipoPalabra = 'sensible' | 'peligro';

export interface PalabraClave {
  readonly termino: string;
  readonly tipo: TipoPalabra;
  readonly idioma?: string;
  readonly tema?: string;
}

export type ResultadoDeteccion = 'peligro' | 'sensible' | 'ninguno' | 'indeterminado';

export interface Deteccion {
  readonly resultado: ResultadoDeteccion;
  /** `true` si hay peligro: se muestran de inmediato los teléfonos de emergencia. */
  readonly mostrarEmergencia: boolean;
}

/** Lista por defecto del dominio. Una municipalidad solo agrega palabras, nunca quita estas. */
export const LISTA_POR_DEFECTO: readonly PalabraClave[] = (lista as { terminos: PalabraClave[] })
  .terminos;

/**
 * Forma de comparación: sin tildes, minúsculas, solo letras y dígitos, con el pliegue fonético
 * del español (`h` muda, `qu`/`k`/`c` → `k`, `z`/`ce`/`ci` → `s`, `v` → `b`, `ll`/`y` → `y`) y
 * las letras repetidas colapsadas (`caaable` → `cable`).
 */
export function plegar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/ch/g, 'x')
    .replace(/ll/g, 'y')
    .replace(/(\p{L})\1+/gu, '$1')
    .replace(/h/g, '')
    .replace(/qu/g, 'k')
    .replace(/c(?=[ei])/g, 's')
    .replace(/c/g, 'k')
    .replace(/z/g, 's')
    .replace(/v/g, 'b')
    .replace(/(\p{L})\1+/gu, '$1')
    .trim();
}

/** Distancia de Damerau-Levenshtein (con transposición de vecinas), cortada en `limite + 1`. */
function distancia(a: string, b: string, limite: number): number {
  if (Math.abs(a.length - b.length) > limite) return limite + 1;
  const ancho = b.length + 1;
  const d = new Array<number>((a.length + 1) * ancho).fill(0);
  const en = (i: number, j: number): number => d[i * ancho + j] ?? 0;
  for (let i = 0; i <= a.length; i++) d[i * ancho] = i;
  for (let j = 0; j <= b.length; j++) d[j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const costo = a[i - 1] === b[j - 1] ? 0 : 1;
      let mejor = Math.min(en(i - 1, j) + 1, en(i, j - 1) + 1, en(i - 1, j - 1) + costo);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        mejor = Math.min(mejor, en(i - 2, j - 2) + 1);
      }
      d[i * ancho + j] = mejor;
    }
  }
  return en(a.length, b.length);
}

/** Errores que se toleran: 0 en palabras de 4 letras o menos, 1 en 5 a 8, 2 en 9 o más. */
function tolerancia(palabra: string): number {
  if (palabra.length <= 4) return 0;
  return palabra.length <= 8 ? 1 : 2;
}

function mismaPalabra(texto: string, termino: string): boolean {
  if (texto === termino) return true;
  const t = tolerancia(termino);
  return t > 0 && distancia(texto, termino, t) <= t;
}

interface TerminoPlegado {
  readonly palabras: readonly string[];
  readonly tipo: TipoPalabra;
}

const preparadas = new WeakMap<readonly PalabraClave[], TerminoPlegado[] | null>();

function preparar(listas: readonly PalabraClave[]): TerminoPlegado[] | null {
  const guardada = preparadas.get(listas);
  if (guardada !== undefined) return guardada;
  let resultado: TerminoPlegado[] | null = [];
  for (const p of listas) {
    const valida =
      p !== null &&
      typeof p === 'object' &&
      typeof p.termino === 'string' &&
      (p.tipo === 'sensible' || p.tipo === 'peligro');
    const palabras = valida ? plegar(p.termino).split(' ').filter(Boolean) : [];
    if (palabras.length === 0) {
      resultado = null;
      break;
    }
    resultado.push({ palabras, tipo: p.tipo });
  }
  preparadas.set(listas, resultado);
  return resultado;
}

const INDETERMINADO: Deteccion = { resultado: 'indeterminado', mostrarEmergencia: false };

/**
 * Busca los términos de `listas` en `texto` (palabras y frases de hasta 4 palabras). Peligro gana
 * a sensible. Una lista vacía o mal formada, un texto que no es texto o cualquier excepción da
 * `indeterminado`, y el servidor lo trata como sensible (falla cerrada).
 */
export function detectarSensible(texto: string, listas: readonly PalabraClave[]): Deteccion {
  try {
    if (typeof texto !== 'string' || !Array.isArray(listas) || listas.length === 0) {
      return INDETERMINADO;
    }
    const terminos = preparar(listas);
    if (terminos === null) return INDETERMINADO;
    const palabras = plegar(texto).split(' ').filter(Boolean);
    let hayPeligro = false;
    let haySensible = false;
    for (const termino of terminos) {
      if (termino.tipo === 'sensible' ? haySensible : hayPeligro) continue;
      const n = termino.palabras.length;
      for (let i = 0; i + n <= palabras.length; i++) {
        if (termino.palabras.every((w, k) => mismaPalabra(palabras[i + k] as string, w))) {
          if (termino.tipo === 'peligro') hayPeligro = true;
          else haySensible = true;
          break;
        }
      }
      if (hayPeligro) break;
    }
    if (hayPeligro) return { resultado: 'peligro', mostrarEmergencia: true };
    if (haySensible) return { resultado: 'sensible', mostrarEmergencia: false };
    return { resultado: 'ninguno', mostrarEmergencia: false };
  } catch {
    return INDETERMINADO;
  }
}
