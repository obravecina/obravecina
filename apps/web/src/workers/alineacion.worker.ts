/**
 * Worker de alineación (research.md D-21, FR-007): reduce cada cuadro de la cámara a 160 px,
 * calcula sus bordes con Sobel y mide la coincidencia con la silueta del punto con la distancia
 * de chaflán. Responde `{ coincidencia }` de 0 a 1; el umbral vive en `@obravecina/domain`.
 */

const ANCHO = 160;
/** Magnitud de Sobel desde la que un píxel cuenta como borde (de 0 a 255 por canal gris). */
const UMBRAL_BORDE = 128;
/** Distancia media, en píxeles a 160 px, a la que la coincidencia llega a 0. */
const DISTANCIA_MAX = 8;

/** Bordes (1) de un cuadro RGBA, con Sobel sobre el gris. */
export function bordes(rgba: Uint8ClampedArray, ancho: number, alto: number): Uint8Array {
  const gris = new Float32Array(ancho * alto);
  for (let i = 0; i < gris.length; i++) {
    gris[i] =
      0.299 * (rgba[i * 4] ?? 0) + 0.587 * (rgba[i * 4 + 1] ?? 0) + 0.114 * (rgba[i * 4 + 2] ?? 0);
  }
  const g = (x: number, y: number) => gris[y * ancho + x] ?? 0;
  const salida = new Uint8Array(ancho * alto);
  for (let y = 1; y < alto - 1; y++) {
    for (let x = 1; x < ancho - 1; x++) {
      const gx =
        g(x + 1, y - 1) +
        2 * g(x + 1, y) +
        g(x + 1, y + 1) -
        g(x - 1, y - 1) -
        2 * g(x - 1, y) -
        g(x - 1, y + 1);
      const gy =
        g(x - 1, y + 1) +
        2 * g(x, y + 1) +
        g(x + 1, y + 1) -
        g(x - 1, y - 1) -
        2 * g(x, y - 1) -
        g(x + 1, y - 1);
      if (Math.hypot(gx, gy) >= UMBRAL_BORDE) salida[y * ancho + x] = 1;
    }
  }
  return salida;
}

/**
 * Coincidencia de 0 a 1: la distancia media de cada borde de la silueta al borde más cercano del
 * cuadro (transformada de distancia de chaflán 3-4, en dos pasadas).
 */
export type Ajuste = 'izquierda' | 'derecha' | 'atras' | 'cerca';
export function evaluar(cuadro: Uint8Array, silueta: Uint8Array, ancho: number, alto: number) {
  const INF = 1e9;
  const d = new Float32Array(ancho * alto);
  for (let i = 0; i < d.length; i++) d[i] = cuadro[i] ? 0 : INF;
  const relajar = (i: number, j: number, costo: number) => {
    if ((d[j] ?? INF) + costo < (d[i] ?? INF)) d[i] = (d[j] ?? INF) + costo;
  };
  for (let y = 0; y < alto; y++) {
    for (let x = 0; x < ancho; x++) {
      const i = y * ancho + x;
      if (x > 0) relajar(i, i - 1, 3);
      if (y > 0) {
        relajar(i, i - ancho, 3);
        if (x > 0) relajar(i, i - ancho - 1, 4);
        if (x < ancho - 1) relajar(i, i - ancho + 1, 4);
      }
    }
  }
  for (let y = alto - 1; y >= 0; y--) {
    for (let x = ancho - 1; x >= 0; x--) {
      const i = y * ancho + x;
      if (x < ancho - 1) relajar(i, i + 1, 3);
      if (y < alto - 1) {
        relajar(i, i + ancho, 3);
        if (x < ancho - 1) relajar(i, i + ancho + 1, 4);
        if (x > 0) relajar(i, i + ancho - 1, 4);
      }
    }
  }
  let suma = 0;
  let n = 0;
  for (let i = 0; i < silueta.length; i++) {
    if (!silueta[i]) continue;
    suma += Math.min((d[i] ?? INF) / 3, DISTANCIA_MAX);
    n++;
  }
  const coincidencia = n === 0 ? 0 : Math.max(0, 1 - suma / n / DISTANCIA_MAX);
  // Compara pequeñas transformaciones con la misma matriz de distancias.
  // Solo sugerir una corrección cuando la mejora es clara y hay suficientes bordes.
  let ajuste: Ajuste | undefined;
  let mejor = Math.max(0.65, coincidencia + 0.12);
  if (n >= 40 && mejor < 1) {
    for (const [nombre, dx, escala] of [
      ['izquierda', -6, 1],
      ['derecha', 6, 1],
      ['atras', 0, 1.12],
      ['cerca', 0, 0.88],
    ] as const) {
      let error = 0;
      for (let i = 0; i < silueta.length; i++) {
        if (!silueta[i]) continue;
        const x = Math.round(((i % ancho) - ancho / 2) * escala + ancho / 2 + dx);
        const y = Math.round((Math.floor(i / ancho) - alto / 2) * escala + alto / 2);
        error +=
          x < 0 || x >= ancho
            ? DISTANCIA_MAX
            : Math.min((d[y * ancho + x] ?? INF) / 3, DISTANCIA_MAX);
      }
      const valor = 1 - error / n / DISTANCIA_MAX;
      if (valor > mejor) {
        mejor = valor;
        ajuste = nombre;
      }
    }
  }
  return { coincidencia, ajuste };
}
export function coincidencia(...args: Parameters<typeof evaluar>): number {
  return evaluar(...args).coincidencia;
}

// En el Worker: la silueta llega una vez y luego los cuadros, unas 8 veces por segundo.
if (typeof self !== 'undefined' && typeof document === 'undefined') {
  let silueta: ImageBitmap | undefined;
  let bordesSilueta: { ancho: number; alto: number; bordes: Uint8Array } | undefined;
  const pixeles = (imagen: ImageBitmap, ancho: number, alto: number) => {
    const ctx = new OffscreenCanvas(ancho, alto).getContext('2d');
    if (!ctx) throw new Error('OffscreenCanvas 2d unavailable');
    ctx.drawImage(imagen, 0, 0, ancho, alto);
    return ctx.getImageData(0, 0, ancho, alto).data;
  };
  self.onmessage = (e: MessageEvent<{ tipo: 'silueta' | 'cuadro'; imagen: ImageBitmap }>) => {
    const { tipo, imagen } = e.data;
    if (tipo === 'silueta') {
      silueta = imagen;
      bordesSilueta = undefined;
      return;
    }
    const alto = Math.max(1, Math.round((ANCHO * imagen.height) / imagen.width));
    const rgba = pixeles(imagen, ANCHO, alto);
    imagen.close();
    if (!silueta) return;
    if (bordesSilueta?.ancho !== ANCHO || bordesSilueta.alto !== alto) {
      // La silueta es un mapa de bordes con transparencia: todo píxel visible es borde.
      const alfa = pixeles(silueta, ANCHO, alto);
      const b = new Uint8Array(ANCHO * alto);
      for (let i = 0; i < b.length; i++) b[i] = (alfa[i * 4 + 3] ?? 0) > 0 ? 1 : 0;
      bordesSilueta = { ancho: ANCHO, alto, bordes: b };
    }
    self.postMessage(evaluar(bordes(rgba, ANCHO, alto), bordesSilueta.bordes, ANCHO, alto));
  };
}
