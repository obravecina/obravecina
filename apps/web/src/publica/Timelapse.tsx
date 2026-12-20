import { useEffect, useMemo, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { zonaHorariaDe } from '@obravecina/domain/paises';
import { Enlace } from '../componentes/Enlace.js';

export interface CuadroWeb {
  readonly clave: string;
  readonly capturadaEn: string;
}

export interface BorradosWeb {
  readonly cantidad: number;
  readonly ultimoEn: string;
}

export interface PuntoTimelapse {
  readonly codigo: string;
  readonly nombre: string;
}

/**
 * Tiempo que se ve cada cuadro al reproducir. Es de presentación, no una regla de negocio: no hay
 * clave de catálogo para él (las seis `publica.*` de D-108 son las únicas de la página).
 */
const MS_POR_CUADRO = 700;
/** Ancho de las imágenes que se piden (`publica.reducida_ancho_px`, fijo en el código) y su alto 4:3. */
const ANCHO_PX = 480;
const ALTO_PX = 360;
/** Cuántos cuadros siguientes se precargan al reproducir (D-99). */
const PRECARGA = 2;

export const urlImagen = (clave: string, ancho: 480 | 1280) =>
  `/api/v1/publica/imagenes/${clave}-${ancho}.webp`;

function prefiereMenosMovimiento(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/** Fecha del cuadro en la zona horaria del país, en el idioma de la interfaz (FR-002). */
export function fechaDeCuadro(
  iso: string,
  idioma: string,
  zonaHoraria: string = zonaHorariaDe(),
): string {
  const fecha = new Date(iso);
  if (Number.isNaN(fecha.getTime())) return iso;
  return new Intl.DateTimeFormat(idioma.startsWith('es') ? 'es-PE' : 'en', {
    dateStyle: 'long',
    timeZone: zonaHoraria,
  }).format(fecha);
}

/**
 * Time-lapse de un punto (007 US1; FR-002, FR-003, FR-015, FR-017; D-99). Secuencia de imágenes
 * WebP, sin video. `cuadros` llega del más reciente al más antiguo; se muestra primero el más
 * reciente y al reproducir se recorre del más antiguo al más nuevo. Con `prefers-reduced-motion`
 * no arranca solo.
 */
export function Timelapse({
  punto,
  cuadros,
  borrados,
}: {
  readonly punto: PuntoTimelapse;
  readonly cuadros: readonly CuadroWeb[];
  /** Fotos borradas por plazo de conservación en esta obra (009 US7-2), si hubo. */
  readonly borrados?: BorradosWeb | undefined;
}) {
  const { t, i18n } = useTranslation();
  const reducido = useMemo(prefiereMenosMovimiento, []);
  // Orden de reproducción: del más antiguo al más reciente.
  const secuencia = useMemo(() => [...cuadros].reverse(), [cuadros]);
  const ultimo = secuencia.length - 1;
  const [indice, setIndice] = useState(ultimo);
  const [reproduciendo, setReproduciendo] = useState(!reducido && secuencia.length > 1);
  const [ampliada, setAmpliada] = useState(false);
  const [anuncio, setAnuncio] = useState('');

  useEffect(() => {
    if (!reproduciendo) return;
    const reloj = setInterval(() => {
      setIndice((i) => (i >= ultimo ? 0 : i + 1));
    }, MS_POR_CUADRO);
    return () => clearInterval(reloj);
  }, [reproduciendo, ultimo]);

  // Precarga los dos cuadros siguientes: con `loading="lazy"` los ocultos no se piden solos.
  useEffect(() => {
    if (typeof Image === 'undefined') return;
    for (let paso = 1; paso <= PRECARGA; paso++) {
      const siguiente = secuencia[(indice + paso) % secuencia.length];
      if (siguiente) new Image().src = urlImagen(siguiente.clave, 480);
    }
  }, [indice, secuencia]);

  if (secuencia.length === 0) {
    return (
      <div className="publica-sin-fotos">
        <p>{t('publica.puntos.sinFotos')}</p>
        <p>
          <Enlace href={`/p/${encodeURIComponent(punto.codigo)}`}>
            {t('publica.puntos.participar')}
          </Enlace>
        </p>
      </div>
    );
  }

  const actual = secuencia[indice] ?? secuencia[ultimo];
  const fechaActual = actual ? fechaDeCuadro(actual.capturadaEn, i18n.language) : '';

  function irA(nuevo: number) {
    const fin = secuencia.length - 1;
    const ajustado = nuevo < 0 ? fin : nuevo > fin ? 0 : nuevo;
    setIndice(ajustado);
    setReproduciendo(false);
    const cuadro = secuencia[ajustado];
    if (cuadro) {
      setAnuncio(
        `${t('publica.reproductor.posicion', { n: ajustado + 1, total: secuencia.length })}, ${fechaDeCuadro(cuadro.capturadaEn, i18n.language)}`,
      );
    }
  }

  function alPresionarTecla(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      irA(indice - 1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      irA(indice + 1);
    }
  }

  return (
    <div
      className="publica-timelapse"
      role="group"
      aria-label={t('publica.reproductor.etiqueta', { punto: punto.nombre })}
      tabIndex={0}
      onKeyDown={alPresionarTecla}
    >
      {borrados && borrados.cantidad > 0 && (
        <p className="publica-borrados">
          {t('publica.reproductor.borradosPorPlazo', {
            count: borrados.cantidad,
            fecha: fechaDeCuadro(borrados.ultimoEn, i18n.language),
          })}
        </p>
      )}
      {reducido && <p>{t('publica.reproductor.movimientoReducido')}</p>}
      <div className="publica-cuadros">
        {secuencia.map((cuadro, i) => (
          <img
            key={cuadro.clave}
            src={urlImagen(cuadro.clave, 480)}
            alt={t('publica.reproductor.cuadroAlt', {
              punto: punto.nombre,
              fecha: fechaDeCuadro(cuadro.capturadaEn, i18n.language),
            })}
            width={ANCHO_PX}
            height={ALTO_PX}
            decoding="async"
            // El cuadro que se ve al abrir carga de inmediato; los demás esperan (FR-017).
            {...(i === ultimo ? {} : { loading: 'lazy' as const })}
            hidden={i !== indice}
          />
        ))}
      </div>
      <p>
        {t('publica.reproductor.posicion', { n: indice + 1, total: secuencia.length })}
        {' · '}
        <time dateTime={actual?.capturadaEn}>{fechaActual}</time>
      </p>
      {/* Anuncia la fecha al moverse a mano; al reproducir no se anuncia cada cuadro. */}
      <p aria-live="polite" className="solo-lectores">
        {anuncio}
      </p>
      <div className="publica-controles">
        <button type="button" onClick={() => irA(indice - 1)}>
          {t('publica.reproductor.anterior')}
        </button>
        <button
          type="button"
          disabled={reproduciendo || secuencia.length < 2}
          onClick={() => setReproduciendo(true)}
        >
          {t('publica.reproductor.reproducir')}
        </button>
        <button type="button" disabled={!reproduciendo} onClick={() => setReproduciendo(false)}>
          {t('publica.reproductor.pausar')}
        </button>
        <button type="button" onClick={() => irA(indice + 1)}>
          {t('publica.reproductor.siguiente')}
        </button>
        <button
          type="button"
          aria-pressed={ampliada}
          onClick={() => {
            setReproduciendo(false);
            setAmpliada((v) => !v);
          }}
        >
          {ampliada ? t('publica.reproductor.cerrarAmpliada') : t('publica.reproductor.ampliar')}
        </button>
      </div>
      {ampliada && actual && (
        <figure className="publica-ampliada">
          <img
            src={urlImagen(actual.clave, 1280)}
            alt={t('publica.reproductor.cuadroAlt', { punto: punto.nombre, fecha: fechaActual })}
            width={1280}
            height={960}
            decoding="async"
          />
        </figure>
      )}
    </div>
  );
}
