import './estilos.css';
import { zonaHorariaDe } from '@obravecina/domain/paises';
import { crearReproductor, type CuadroMarco } from './reproductor.js';
import { textos } from './textos.generados.js';

/**
 * Marco insertable de la página de una obra (007 US5; FR-012, FR-013; contracts/insertar.md).
 * Script clásico sin React ni i18next: pinta el texto primero y las imágenes después. Se arma solo
 * con la API del DOM (nunca `innerHTML`), así que nada de lo que llega de la API se interpreta
 * como HTML. Corre en un iframe con `sandbox` sin `allow-same-origin`: sin cookies ni almacenamiento.
 */
type Idioma = 'es' | 'en';
type Vars = Readonly<Record<string, string | number>>;

interface PuntoMarco {
  readonly codigo: string;
  readonly nombre: string;
  readonly total: number;
  readonly ultimo: CuadroMarco | null;
}

interface ResultadoMarco {
  readonly ventana: string;
  readonly base: number;
  readonly pocasOpiniones: boolean;
  readonly promedio: number | null;
  readonly temasTop: readonly { readonly tema: string; readonly cantidad: number }[] | null;
}

interface VistaMarco {
  readonly obra: { readonly cui: string; readonly nombre: string; readonly municipalidad: string };
  readonly resultado: ResultadoMarco;
  readonly puntos: readonly PuntoMarco[];
  readonly respuestas: readonly {
    readonly publicadaEn: string;
    readonly texto: { readonly texto: string; readonly idioma: Idioma };
  }[];
}

export interface OpcionesMarco {
  /** `location.search`, p. ej. `?lang=en&punto=H4TWN8CE`. */
  readonly consulta: string;
  readonly cui: string;
  /** `navigator.languages`, en orden de preferencia. */
  readonly navegador: readonly string[];
  readonly pedir: typeof fetch;
  readonly reducido: boolean;
}

const CODIGO_PUNTO = /^[A-Z0-9]{8}$/;

/** Principio IX: `?lang=`, luego el navegador (español si es español, inglés en cualquier otro caso). */
export function idiomaDelMarco(consulta: string, navegador: readonly string[]): Idioma {
  const pedido = new URLSearchParams(consulta).get('lang')?.trim().toLowerCase();
  if (pedido === 'es' || pedido === 'en') return pedido;
  return navegador[0]?.split('-')[0]?.toLowerCase() === 'es' ? 'es' : 'en';
}

/** El pedido si es de la obra; si no, el de la foto más reciente (Q5; igual que `puntoPorDefecto`). */
export function puntoInicial(
  puntos: readonly PuntoMarco[],
  codigo: string | null,
): PuntoMarco | undefined {
  const pedido = codigo !== null && CODIGO_PUNTO.test(codigo);
  const elegido = pedido ? puntos.find((p) => p.codigo === codigo) : undefined;
  if (elegido) return elegido;
  let mejor: PuntoMarco | undefined;
  let mejorFecha = -Infinity;
  for (const p of puntos) {
    const f = p.ultimo ? Date.parse(p.ultimo.capturadaEn) : -Infinity;
    if (mejor === undefined || f > mejorFecha) {
      mejor = p;
      mejorFecha = f;
    }
  }
  return mejor;
}

function traductor(lang: Idioma) {
  const catalogo: Readonly<Record<string, string>> = textos[lang];
  return (clave: string, vars: Vars = {}): string =>
    (catalogo[clave] ?? clave).replace(/\{\{\s*(\w+)\s*\}\}/g, (_, v: string) =>
      String(vars[v] ?? ''),
    );
}

function fechaLima(iso: string, lang: Idioma, zonaHoraria: string = zonaHorariaDe()): string {
  const fecha = new Date(iso);
  if (Number.isNaN(fecha.getTime())) return iso;
  return new Intl.DateTimeFormat(lang === 'es' ? 'es-PE' : 'en', {
    dateStyle: 'long',
    timeZone: zonaHoraria,
  }).format(fecha);
}

function el<K extends keyof HTMLElementTagNameMap>(
  etiqueta: K,
  texto?: string,
): HTMLElementTagNameMap[K] {
  const nodo = document.createElement(etiqueta);
  if (texto !== undefined) nodo.textContent = texto;
  return nodo;
}

/** Dibuja el marco dentro de `raiz`. Devuelve cuando el texto ya está pintado y los cuadros pedidos. */
export async function montar(raiz: HTMLElement, o: OpcionesMarco): Promise<void> {
  const lang = idiomaDelMarco(o.consulta, o.navegador);
  const t = traductor(lang);
  document.documentElement.lang = lang === 'es' ? 'es-PE' : 'en';
  const estado = el('p', t('cargando'));
  estado.setAttribute('role', 'status');
  raiz.replaceChildren(estado);

  const fallo = (clave: string, rol: 'alert' | 'status') => {
    const p = el('p', t(clave));
    p.setAttribute('role', rol);
    raiz.replaceChildren(p);
  };

  let vista: VistaMarco;
  try {
    const r = await o.pedir(`/api/v1/publica/obras/${encodeURIComponent(o.cui)}?lang=${lang}`);
    if (r.status === 404) return fallo('noEncontrada', 'alert');
    if (!r.ok) throw new Error('respuesta');
    vista = (await r.json()) as VistaMarco;
  } catch {
    return fallo('error', 'alert');
  }

  document.title = vista.obra.nombre;
  const titulo = el('h1', vista.obra.nombre);
  const cuerpo = el('main');
  cuerpo.append(titulo);

  // Selector nativo de punto.
  const inicial = puntoInicial(vista.puntos, new URLSearchParams(o.consulta).get('punto'));
  const zonaReproductor = el('div');
  let detener: (() => void) | undefined;
  let secuencia = 0;

  async function abrirPunto(punto: PuntoMarco): Promise<void> {
    const mia = ++secuencia;
    detener?.();
    detener = undefined;
    zonaReproductor.replaceChildren();
    if (punto.total === 0) {
      zonaReproductor.append(el('p', t('sinFotos')));
      return;
    }
    try {
      const r = await o.pedir(
        `/api/v1/publica/obras/${encodeURIComponent(vista.obra.cui)}/puntos/${encodeURIComponent(punto.codigo)}/cuadros`,
      );
      if (!r.ok) throw new Error('respuesta');
      const datos = (await r.json()) as { cuadros: readonly CuadroMarco[] };
      if (mia !== secuencia) return;
      if (datos.cuadros.length === 0) {
        zonaReproductor.append(el('p', t('sinFotos')));
        return;
      }
      const reproductor = crearReproductor({
        cuadros: datos.cuadros,
        reducido: o.reducido,
        formatoFecha: (iso) => fechaLima(iso, lang),
        textos: {
          etiqueta: t('reproductor.etiqueta', { punto: punto.nombre }),
          reproducir: t('reproductor.reproducir'),
          pausar: t('reproductor.pausar'),
          anterior: t('reproductor.anterior'),
          siguiente: t('reproductor.siguiente'),
          movimientoReducido: t('reproductor.movimientoReducido'),
          posicion: (n, total) => t('reproductor.posicion', { n, total }),
          alt: (fecha) => t('reproductor.cuadroAlt', { punto: punto.nombre, fecha }),
        },
      });
      detener = reproductor.detener;
      zonaReproductor.replaceChildren(reproductor.elemento);
    } catch {
      if (mia === secuencia) zonaReproductor.replaceChildren(el('p', t('error')));
    }
  }

  if (inicial) {
    const etiqueta = el('label', t('selectorPunto'));
    const selector = el('select');
    selector.id = 'marco-punto';
    etiqueta.htmlFor = selector.id;
    for (const p of vista.puntos) {
      const opcion = el('option', t('puntoConFotos', { punto: p.nombre, n: p.total }));
      opcion.value = p.codigo;
      opcion.selected = p.codigo === inicial.codigo;
      selector.append(opcion);
    }
    selector.addEventListener('change', () => {
      const elegido = vista.puntos.find((p) => p.codigo === selector.value);
      if (elegido) void abrirPunto(elegido);
    });
    cuerpo.append(etiqueta, selector, zonaReproductor);
  }

  // Ánimo y temas, con la regla de 10 ya aplicada por la API.
  const animo = el('section');
  animo.append(el('h2', t('animoTitulo')));
  const { resultado } = vista;
  if (resultado.pocasOpiniones || resultado.promedio === null) {
    animo.append(el('p', t('pocasOpiniones')));
  } else {
    const semanas = /(\d+)/.exec(resultado.ventana)?.[1] ?? '';
    animo.append(
      el('p', t('base', { base: resultado.base, semanas })),
      el('p', t('promedio', { valor: resultado.promedio })),
    );
    if (resultado.temasTop && resultado.temasTop.length > 0) {
      animo.append(el('p', t('temasTitulo')));
      const lista = el('ul');
      for (const tema of resultado.temasTop) {
        lista.append(el('li', t('tema', { tema: tema.tema, cantidad: tema.cantidad })));
      }
      animo.append(lista);
    }
  }
  cuerpo.append(animo);

  // Última respuesta de la municipalidad, siempre firmada por ella (FR-005).
  const ultima = vista.respuestas[0];
  if (ultima) {
    const seccion = el('section');
    seccion.append(el('h2', t('ultimaRespuesta', { nombre: vista.obra.municipalidad })));
    const texto = el('p', ultima.texto.texto);
    texto.lang = ultima.texto.idioma;
    seccion.append(texto, el('p', fechaLima(ultima.publicadaEn, lang)));
    cuerpo.append(seccion);
  }

  const enlace = el('a', t('verObra'));
  enlace.href = `/obras/${encodeURIComponent(vista.obra.cui)}?lang=${lang}`;
  enlace.target = '_blank';
  enlace.rel = 'noopener';
  const pie = el('p');
  pie.className = 'marco-enlace';
  pie.append(enlace);
  cuerpo.append(pie);

  // El texto va primero; las imágenes se piden después de pintarlo.
  raiz.replaceChildren(cuerpo);
  if (inicial) await abrirPunto(inicial);
}

const raizMarco = typeof document === 'undefined' ? null : document.getElementById('marco');
if (raizMarco) {
  const cui = decodeURIComponent(/\/insertar\/obras\/([^/?#]+)/.exec(location.pathname)?.[1] ?? '');
  void montar(raizMarco, {
    consulta: location.search,
    cui,
    navegador: navigator.languages.length > 0 ? navigator.languages : [navigator.language],
    pedir: (...args) => fetch(...args),
    reducido: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  });
}
