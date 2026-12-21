import type { TFunction } from 'i18next';
import { useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Enlace } from '../componentes/Enlace.js';
import type { PuntoPublico } from '../punto/punto.js';
import { textoDistancia } from './textos.js';
import type { DistanciaPunto } from './ubicacion.js';

/** Tarjeta compacta del punto elegido en el mapa o en la lista (paso 2 de «elegir y luego ir»). */
export function TarjetaPunto({
  punto,
  distancia,
  alCerrar,
}: {
  punto: PuntoPublico;
  distancia: DistanciaPunto | undefined;
  alCerrar: () => void;
}) {
  const { t, i18n } = useTranslation();
  const titulo = useId();
  const [siluetaRota, setSiluetaRota] = useState(false);
  const cui = punto.obra.cui;

  // Otra silueta, otra oportunidad de cargar.
  useEffect(() => setSiluetaRota(false), [punto.codigo]);

  return (
    <section
      className="mapa-tarjeta"
      aria-labelledby={titulo}
      onKeyDown={(e) => {
        if (e.key === 'Escape') alCerrar();
      }}
    >
      <div className="mapa-tarjeta-cuerpo">
        {punto.siluetaUrl && !siluetaRota && (
          <img
            className="mapa-tarjeta-silueta"
            src={punto.siluetaUrl}
            alt=""
            loading="lazy"
            onError={() => setSiluetaRota(true)}
          />
        )}
        <div className="mapa-tarjeta-texto">
          <h2 id={titulo}>{punto.nombrePublico}</h2>
          <p>{t('mapa.obra', { nombre: punto.obra.nombre })}</p>
          {distancia && <p>{textoDistancia(t as TFunction, i18n.language, distancia)}</p>}
        </div>
        <button
          type="button"
          className="boton boton-secundario mapa-tarjeta-cerrar"
          onClick={alCerrar}
        >
          {t('mapa.tarjeta.cerrar')}
        </button>
      </div>
      <p className="mapa-tarjeta-acciones">
        <Enlace
          className="boton boton-primario"
          href={`/p/${encodeURIComponent(punto.codigo)}/llegada`}
        >
          {t('mapa.ir')}
        </Enlace>
        {cui && (
          <>
            <Enlace className="boton boton-secundario" href={`/obras/${encodeURIComponent(cui)}`}>
              {t('mapa.tarjeta.verObra')}
            </Enlace>
            <Enlace
              className="boton boton-secundario"
              href={`/obras/${encodeURIComponent(cui)}/proponer`}
            >
              {t('propuesta.enlace')}
            </Enlace>
          </>
        )}
      </p>
    </section>
  );
}
