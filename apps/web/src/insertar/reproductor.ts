/**
 * Reproductor del time-lapse del marco insertable (007 US5; FR-003, FR-015, FR-017). Misma conducta
 * que `publica/Timelapse.tsx` sin React: botones, flechas ← →, `aria-live` al moverse a mano y
 * `prefers-reduced-motion`. Los textos llegan ya traducidos: este archivo no tiene ninguno.
 */
export interface CuadroMarco {
  readonly clave: string;
  readonly capturadaEn: string;
}

export interface TextosReproductor {
  readonly etiqueta: string;
  readonly reproducir: string;
  readonly pausar: string;
  readonly anterior: string;
  readonly siguiente: string;
  readonly movimientoReducido: string;
  readonly posicion: (n: number, total: number) => string;
  readonly alt: (fecha: string) => string;
}

export interface OpcionesReproductor {
  /** Del más reciente al más antiguo, como los entrega la API. */
  readonly cuadros: readonly CuadroMarco[];
  readonly textos: TextosReproductor;
  readonly formatoFecha: (iso: string) => string;
  readonly reducido: boolean;
}

export interface Reproductor {
  readonly elemento: HTMLElement;
  readonly detener: () => void;
}

/** Tiempo que se ve cada cuadro al reproducir (presentación, no regla de negocio). */
const MS_POR_CUADRO = 700;
const ANCHO_PX = 480;
const ALTO_PX = 360;
const PRECARGA = 2;

export const urlImagen = (clave: string) => `/api/v1/publica/imagenes/${clave}-480.webp`;

function boton(texto: string, alPulsar: () => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = texto;
  b.addEventListener('click', alPulsar);
  return b;
}

export function crearReproductor(o: OpcionesReproductor): Reproductor {
  // Se reproduce del más antiguo al más reciente.
  const secuencia = [...o.cuadros].reverse();
  const ultimo = secuencia.length - 1;
  let indice = ultimo;
  let reloj: ReturnType<typeof setInterval> | undefined;

  const raiz = document.createElement('div');
  raiz.setAttribute('role', 'group');
  raiz.setAttribute('aria-label', o.textos.etiqueta);
  raiz.tabIndex = 0;

  if (o.reducido) {
    const aviso = document.createElement('p');
    aviso.textContent = o.textos.movimientoReducido;
    raiz.append(aviso);
  }

  const cuadros = document.createElement('div');
  cuadros.className = 'marco-cuadros';
  const imagenes = secuencia.map((c, i) => {
    const img = document.createElement('img');
    img.alt = o.textos.alt(o.formatoFecha(c.capturadaEn));
    img.width = ANCHO_PX;
    img.height = ALTO_PX;
    img.decoding = 'async';
    // El cuadro con el que abre carga de inmediato; los demás esperan (FR-017).
    if (i !== ultimo) img.loading = 'lazy';
    img.src = urlImagen(c.clave);
    img.hidden = i !== indice;
    cuadros.append(img);
    return img;
  });
  raiz.append(cuadros);

  const posicion = document.createElement('p');
  const anuncio = document.createElement('p');
  anuncio.className = 'solo-lectores';
  anuncio.setAttribute('aria-live', 'polite');
  raiz.append(posicion, anuncio);

  const bAnterior = boton(o.textos.anterior, () => irA(indice - 1));
  const bReproducir = boton(o.textos.reproducir, () => reproducir());
  const bPausar = boton(o.textos.pausar, () => pausar());
  const bSiguiente = boton(o.textos.siguiente, () => irA(indice + 1));
  const controles = document.createElement('div');
  controles.className = 'marco-controles';
  controles.append(bAnterior, bReproducir, bPausar, bSiguiente);
  raiz.append(controles);

  function pintar(): void {
    imagenes.forEach((img, i) => {
      img.hidden = i !== indice;
    });
    const c = secuencia[indice];
    posicion.textContent = c
      ? `${o.textos.posicion(indice + 1, secuencia.length)} · ${o.formatoFecha(c.capturadaEn)}`
      : '';
    bReproducir.disabled = reloj !== undefined || secuencia.length < 2;
    bPausar.disabled = reloj === undefined;
    for (let paso = 1; paso <= PRECARGA; paso++) {
      const siguiente = secuencia[(indice + paso) % secuencia.length];
      if (siguiente) new Image().src = urlImagen(siguiente.clave);
    }
  }

  function pausar(): void {
    if (reloj !== undefined) clearInterval(reloj);
    reloj = undefined;
    pintar();
  }

  function reproducir(): void {
    if (reloj !== undefined || secuencia.length < 2) return;
    reloj = setInterval(() => {
      indice = indice >= ultimo ? 0 : indice + 1;
      pintar();
    }, MS_POR_CUADRO);
    pintar();
  }

  function irA(nuevo: number): void {
    indice = nuevo < 0 ? ultimo : nuevo > ultimo ? 0 : nuevo;
    pausar();
    const c = secuencia[indice];
    if (c) {
      anuncio.textContent = `${o.textos.posicion(indice + 1, secuencia.length)}, ${o.formatoFecha(c.capturadaEn)}`;
    }
  }

  raiz.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      irA(indice - 1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      irA(indice + 1);
    }
  });

  pintar();
  if (!o.reducido) reproducir();
  return { elemento: raiz, detener: pausar };
}
