import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { Rect, ResultadoDifuminado } from '@obravecina/edge-blur';
import { procesarFotoTelefono } from './cliente.js';

const MOTIVOS = [
  'modelo_no_carga',
  'huella_invalida',
  'fallo_deteccion',
  'fallo_codificacion',
] as const;

type Motivo = (typeof MOTIVOS)[number];

function esMotivo(valor: string): valor is Motivo {
  return (MOTIVOS as readonly string[]).includes(valor);
}

export interface FotoProtegida {
  readonly foto: Blob;
  readonly zonasAuto: number;
  readonly zonasVecino: number;
  readonly versionDetectoresTel: string;
  readonly placasBajoMeta: boolean;
}

const LADO_INICIAL = 48;
const PASO_TECLADO = 12;

/**
 * Pantalla de revisión (T019, T029; FR-004, FR-005, FR-012, FR-018).
 * El vecino toca o usa el teclado para agregar zonas; deshacer quita solo las suyas.
 * Las zonas automáticas no se pueden quitar. El original no sale de esta pantalla.
 */
export function Revision({
  simulacion = false,
  original,
  placasBajoMeta,
  onLista,
  onError,
}: {
  simulacion?: boolean;
  original: Blob;
  placasBajoMeta: boolean;
  onLista: (foto: FotoProtegida) => void;
  onError: (motivo: Motivo) => void;
}) {
  const { t } = useTranslation();
  const [valor, setValor] = useState(5);
  const [url, setUrl] = useState<string>();
  const [lista, setLista] = useState<FotoProtegida>();
  const [zonas, setZonas] = useState<Rect[]>([]);
  const [procesando, setProcesando] = useState(true);
  const imagen = useRef<HTMLImageElement>(null);
  const avisarError = useRef(onError);
  avisarError.current = onError;
  const medidas = useRef({ ancho: 1, alto: 1 });
  const cursor = useRef({ x: 0.5, y: 0.5, lado: LADO_INICIAL });
  const arrastre = useRef<{ x: number; y: number; movio: boolean } | undefined>(undefined);

  useEffect(() => {
    let vigente = true;
    void createImageBitmap(original)
      .then((bitmap) => {
        medidas.current = { ancho: bitmap.width, alto: bitmap.height };
        cursor.current = {
          x: bitmap.width / 2,
          y: bitmap.height / 2,
          lado: Math.max(LADO_INICIAL, Math.round(Math.min(bitmap.width, bitmap.height) * 0.12)),
        };
        bitmap.close();
      })
      .catch(() => undefined);
    return () => {
      vigente = false;
      void vigente;
    };
  }, [original]);

  useEffect(() => {
    let vigente = true;
    let objeto: string | undefined;
    setProcesando(true);
    void procesarFotoTelefono(original, {
      placasBajoMeta,
      zonasVecino: zonas,
      alProgreso: (siguiente) => {
        if (vigente) setValor(siguiente);
      },
    }).then((resultado: ResultadoDifuminado) => {
      if (!vigente) return;
      if (resultado.estado !== 'ok') {
        avisarError.current(esMotivo(resultado.motivo) ? resultado.motivo : 'fallo_deteccion');
        return;
      }
      const foto = new Blob([new Uint8Array(resultado.archivo)], { type: resultado.tipoMime });
      objeto = URL.createObjectURL(foto);
      setUrl((anterior) => {
        if (anterior) URL.revokeObjectURL(anterior);
        return objeto;
      });
      setLista({
        foto,
        zonasAuto: resultado.zonasAuto,
        zonasVecino: resultado.zonasVecino,
        versionDetectoresTel: resultado.versionDetectores,
        placasBajoMeta: resultado.placasBajoMeta === true,
      });
      setValor(100);
      setProcesando(false);
    });
    return () => {
      vigente = false;
      if (objeto) URL.revokeObjectURL(objeto);
    };
  }, [original, placasBajoMeta, zonas]);

  function zonaEn(x: number, y: number, lado: number): Rect {
    const { ancho, alto } = medidas.current;
    const mitad = lado / 2;
    const x0 = Math.max(0, Math.min(ancho - 1, x - mitad));
    const y0 = Math.max(0, Math.min(alto - 1, y - mitad));
    return {
      x: x0,
      y: y0,
      ancho: Math.max(8, Math.min(lado, ancho - x0)),
      alto: Math.max(8, Math.min(lado, alto - y0)),
    };
  }

  function puntoDe(evento: { clientX: number; clientY: number }): { x: number; y: number } {
    const caja = imagen.current?.getBoundingClientRect();
    const { ancho, alto } = medidas.current;
    if (!caja || caja.width === 0 || caja.height === 0) return { x: ancho / 2, y: alto / 2 };
    return {
      x: ((evento.clientX - caja.left) / caja.width) * ancho,
      y: ((evento.clientY - caja.top) / caja.height) * alto,
    };
  }

  function agregar(x: number, y: number, lado = cursor.current.lado) {
    setZonas((previas) => [...previas, zonaEn(x, y, lado)]);
  }

  function deshacer() {
    setZonas((previas) => previas.slice(0, -1));
  }

  function alPunteroAbajo(evento: PointerEvent<HTMLDivElement>) {
    const punto = puntoDe(evento);
    arrastre.current = { x: punto.x, y: punto.y, movio: false };
    evento.currentTarget.setPointerCapture(evento.pointerId);
  }

  function alPunteroMueve(evento: PointerEvent<HTMLDivElement>) {
    const inicio = arrastre.current;
    if (!inicio) return;
    const punto = puntoDe(evento);
    const distancia = Math.hypot(punto.x - inicio.x, punto.y - inicio.y);
    if (distancia < 4) return;
    inicio.movio = true;
    const lado = Math.max(8, Math.round(distancia * 2));
    cursor.current.lado = lado;
    setZonas((previas) => {
      if (previas.length === 0) return [zonaEn(inicio.x, inicio.y, lado)];
      const copia = [...previas];
      copia[copia.length - 1] = zonaEn(inicio.x, inicio.y, lado);
      return copia;
    });
  }

  function alPunteroArriba() {
    const inicio = arrastre.current;
    arrastre.current = undefined;
    if (!inicio || inicio.movio) return;
    agregar(inicio.x, inicio.y);
  }

  function alTeclado(evento: KeyboardEvent<HTMLDivElement>) {
    const { ancho, alto } = medidas.current;
    if (evento.key === 'ArrowLeft') cursor.current.x = Math.max(0, cursor.current.x - PASO_TECLADO);
    else if (evento.key === 'ArrowRight')
      cursor.current.x = Math.min(ancho, cursor.current.x + PASO_TECLADO);
    else if (evento.key === 'ArrowUp')
      cursor.current.y = Math.max(0, cursor.current.y - PASO_TECLADO);
    else if (evento.key === 'ArrowDown')
      cursor.current.y = Math.min(alto, cursor.current.y + PASO_TECLADO);
    else if (evento.key === '+' || evento.key === '=')
      cursor.current.lado = Math.min(Math.max(ancho, alto), cursor.current.lado + PASO_TECLADO);
    else if (evento.key === '-' || evento.key === '_')
      cursor.current.lado = Math.max(8, cursor.current.lado - PASO_TECLADO);
    else if (evento.key === 'Enter' || evento.key === ' ') {
      evento.preventDefault();
      agregar(cursor.current.x, cursor.current.y);
      return;
    } else if (evento.key === 'Backspace' || evento.key === 'Delete') {
      evento.preventDefault();
      deshacer();
      return;
    } else return;
    evento.preventDefault();
  }

  return (
    <section>
      {placasBajoMeta && <p role="note">{t('difuminado.placasBajoMeta.aviso')}</p>}
      {procesando && (
        <div
          role="progressbar"
          aria-label={t('difuminado.progreso')}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={valor}
          aria-valuetext={t('difuminado.progreso')}
        >
          <p role="status">{t('difuminado.progreso')}</p>
        </div>
      )}
      {lista && url && (
        <>
          <p role="status">{t(simulacion ? 'difuminado.fotoProtegida' : 'difuminado.revision')}</p>
          <p>{t('difuminado.zonasAyuda')}</p>
          <div
            role="application"
            tabIndex={0}
            aria-label={t('difuminado.lienzo')}
            onPointerDown={alPunteroAbajo}
            onPointerMove={alPunteroMueve}
            onPointerUp={() => alPunteroArriba()}
            onKeyDown={alTeclado}
          >
            <img ref={imagen} src={url} alt={t('difuminado.fotoProtegida')} />
          </div>
          <p data-testid="zonas-vecino" data-cantidad={String(zonas.length)}>
            {t('difuminado.zonasVecino', { n: zonas.length })}
          </p>
          <button type="button" onClick={deshacer} disabled={zonas.length === 0 || procesando}>
            {t('difuminado.deshacer')}
          </button>
          <button type="button" onClick={() => onLista(lista)} disabled={procesando}>
            {t(simulacion ? 'simulacion.confirmar' : 'difuminado.enviar')}
          </button>
        </>
      )}
    </section>
  );
}
