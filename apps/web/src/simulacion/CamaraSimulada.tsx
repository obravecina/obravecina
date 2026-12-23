import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
function motivo(error: unknown) {
  switch ((error as { name?: string })?.name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'denegada';
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'sinCamara';
    default:
      return 'ocupada';
  }
}
export function CamaraSimulada({
  silueta,
  onFoto,
}: {
  silueta: string | null | undefined;
  onFoto: (foto: Blob) => void;
}) {
  const { t } = useTranslation();
  const video = useRef<HTMLVideoElement>(null);
  const [lista, setLista] = useState(false);
  const [error, setError] = useState<ReturnType<typeof motivo>>();
  useEffect(() => {
    const visor = video.current;
    if (!visor || error) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('sinCamara');
      return;
    }
    let vigente = true;
    let flujo: MediaStream | undefined;
    function detener(stream: MediaStream) {
      for (const pista of stream.getTracks()) pista.stop();
    }
    void navigator.mediaDevices
      .getUserMedia({ video: { facingMode: 'environment' }, audio: false })
      .then((stream) => {
        if (!vigente) {
          detener(stream);
          return;
        }
        flujo = stream;
        visor.srcObject = stream;
      })
      .catch((e) => {
        if (vigente) setError(motivo(e));
      });
    return () => {
      vigente = false;
      if (flujo) detener(flujo);
      visor.srcObject = null;
    };
  }, [error]);
  function tomar() {
    const visor = video.current;
    if (!visor || !lista) return;
    setLista(false);
    const lienzo = document.createElement('canvas');
    lienzo.width = visor.videoWidth;
    lienzo.height = visor.videoHeight;
    try {
      const ctx = lienzo.getContext('2d');
      if (!ctx) throw Error();
      ctx.drawImage(visor, 0, 0);
      lienzo.toBlob((foto) => {
        if (video.current !== visor) return;
        if (foto) onFoto(foto);
        else setError('ocupada');
      }, 'image/jpeg');
    } catch {
      setError('ocupada');
    }
  }
  if (error) return <p role="alert">{t(`simulacion.${error}`)}</p>;
  return (
    <>
      <div className="visor-simulacion">
        <video
          ref={video}
          autoPlay
          playsInline
          muted
          onLoadedData={() => setLista(true)}
          onError={() => setError('ocupada')}
        />
        {silueta && <img className="silueta-simulacion" src={silueta} alt={t('captura.silueta')} />}
      </div>
      {!silueta && <p>{t('simulacion.sinSilueta')}</p>}
      <button type="button" className="boton boton-primario" disabled={!lista} onClick={tomar}>
        {t('simulacion.tomar')}
      </button>
    </>
  );
}
