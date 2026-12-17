import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ResultadoDifuminado } from '@obravecina/edge-blur';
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

/**
 * Pantalla de revisión (T019; FR-004, FR-012, FR-018). El progreso se anuncia; la foto no se
 * envía hasta que el vecino pulsa Enviar. El original no sale de esta pantalla.
 */
export function Revision({
  original,
  placasBajoMeta,
  onLista,
  onError,
}: {
  original: Blob;
  placasBajoMeta: boolean;
  onLista: (foto: FotoProtegida) => void;
  onError: (motivo: Motivo) => void;
}) {
  const { t } = useTranslation();
  const [valor, setValor] = useState(5);
  const [url, setUrl] = useState<string>();
  const [lista, setLista] = useState<FotoProtegida>();

  useEffect(() => {
    let vigente = true;
    let objeto: string | undefined;
    void procesarFotoTelefono(original, {
      placasBajoMeta,
      alProgreso: (siguiente) => {
        if (vigente) setValor(siguiente);
      },
    }).then((resultado: ResultadoDifuminado) => {
      if (!vigente) return;
      if (resultado.estado !== 'ok') {
        onError(esMotivo(resultado.motivo) ? resultado.motivo : 'fallo_deteccion');
        return;
      }
      const foto = new Blob([new Uint8Array(resultado.archivo)], { type: resultado.tipoMime });
      objeto = URL.createObjectURL(foto);
      setUrl(objeto);
      setLista({
        foto,
        zonasAuto: resultado.zonasAuto,
        zonasVecino: resultado.zonasVecino,
        versionDetectoresTel: resultado.versionDetectores,
        placasBajoMeta: resultado.placasBajoMeta === true,
      });
      setValor(100);
    });
    return () => {
      vigente = false;
      if (objeto) URL.revokeObjectURL(objeto);
    };
  }, [original, placasBajoMeta, onError]);

  return (
    <section>
      {placasBajoMeta && <p role="note">{t('difuminado.placasBajoMeta.aviso')}</p>}
      {!lista && (
        <div
          role="progressbar"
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
          <p role="status">{t('difuminado.revision')}</p>
          <img src={url} alt={t('difuminado.fotoProtegida')} />
          <button type="button" onClick={() => onLista(lista)}>
            {t('difuminado.enviar')}
          </button>
        </>
      )}
    </section>
  );
}
