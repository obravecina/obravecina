import { dentroDelRadio, distanciaM, rumbo } from '@obravecina/domain';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Captura } from '../captura/Captura.js';
import { Enlace, navegar } from '../componentes/Enlace.js';
import { ExplicacionPermisos } from '../componentes/ExplicacionPermisos.js';
import { useSensores } from '../sensores/sensores.js';
import { usePunto, type PuntoPublico } from './punto.js';

/** `/p/:codigo`, `/p/:codigo/llegada` y `/p/:codigo/captura` (contracts/pantallas.md). */
export function PantallaPunto({ codigo, paso }: { codigo: string; paso: string | undefined }) {
  const { t } = useTranslation();
  const carga = usePunto(codigo);
  if (carga.estado !== 'ok') {
    const clave =
      carga.estado === 'cargando'
        ? 'punto.cargando'
        : carga.estado === 'no_encontrado'
          ? 'errores.captura.punto_no_encontrado'
          : 'punto.error';
    return <p role="status">{t(clave)}</p>;
  }
  const { punto } = carga;
  return (
    <main>
      <h1>{punto.nombrePublico}</h1>
      <p>{t('punto.obra', { nombre: punto.obra.nombre })}</p>
      {punto.estado === 'inactivo' ? (
        <p>{t('punto.inactivo')}</p>
      ) : paso === 'llegada' ? (
        <Llegada punto={punto} />
      ) : paso === 'captura' ? (
        <Captura punto={punto} />
      ) : (
        <Ficha punto={punto} />
      )}
    </main>
  );
}

function Ficha({ punto }: { punto: PuntoPublico }) {
  const { t } = useTranslation();
  return (
    <>
      {punto.siluetaUrl && (
        <img src={punto.siluetaUrl} alt={t('captura.silueta')} style={{ width: '100%' }} />
      )}
      <ExplicacionPermisos />
      <p>
        <Enlace href={`/p/${encodeURIComponent(punto.codigo)}/llegada`}>
          {t('punto.irAlPunto')}
        </Enlace>
      </p>
      {punto.obra.cui && (
        <p>
          <Enlace href={`/obras/${encodeURIComponent(punto.obra.cui)}/proponer`}>
            {t('propuesta.enlace')}
          </Enlace>
        </p>
      )}
    </>
  );
}

/** FR-003: habilita la cámara dentro del radio; con GPS impreciso espera `esperaGpsS`. */
function Llegada({ punto }: { punto: PuntoPublico }) {
  const { t } = useTranslation();
  const { posicion, ubicacionDenegada } = useSensores(false);
  const [desde] = useState(() => Date.now());
  const [ahora, setAhora] = useState(desde);
  useEffect(() => {
    const id = window.setInterval(() => setAhora(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  if (ubicacionDenegada) return <p role="alert">{t('llegada.sinUbicacion')}</p>;
  if (!posicion) return <p role="status">{t('llegada.buscando')}</p>;

  const radio = dentroDelRadio(posicion, punto, punto.radioM);
  const esperando = radio === 'impreciso' && ahora - desde < punto.parametros.esperaGpsS * 1000;
  const habilitado = radio === 'dentro' || (radio === 'impreciso' && !esperando);
  return (
    <>
      <p>
        {t('llegada.distancia', {
          metros: Math.round(distanciaM(posicion, punto)),
          grados: Math.round(rumbo(posicion, punto)),
        })}
      </p>
      <p role="status">
        {esperando
          ? t('llegada.esperandoGps')
          : radio === 'fuera'
            ? t('llegada.fuera')
            : radio === 'impreciso'
              ? t('llegada.imprecisa')
              : null}
      </p>
      <button
        type="button"
        disabled={!habilitado}
        onClick={() => navegar(`/p/${encodeURIComponent(punto.codigo)}/captura`)}
      >
        {t('llegada.abrirCamara')}
      </button>
    </>
  );
}
