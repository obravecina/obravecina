import { useEffect, useRef, useState, type ComponentProps } from 'react';
import { useTranslation } from 'react-i18next';
import { Enlace } from '../componentes/Enlace.js';
import { Revision } from '../difuminado/Revision.js';
import { placasBajoMetaPublicado } from '../difuminado/detectores.js';
import { CamaraSimulada } from './CamaraSimulada.js';
import { EtiquetaSimulacion } from './EtiquetaSimulacion.js';
import { useMarcaPublica } from './demostracion.js';

type Punto = { codigo: string; obra: { cui?: string }; siluetaUrl?: string | null };
type Motivo = Parameters<ComponentProps<typeof Revision>['onError']>[0];
type Paso =
  { tipo: 'camara'; error?: Motivo } | { tipo: 'revision'; foto: Blob } | { tipo: 'final' };

export default function Simulacion({ punto }: { punto: Punto }) {
  const { t } = useTranslation();
  const permitido = useMarcaPublica(punto.obra.cui);
  if (permitido === undefined) return <p role="status">{t('punto.cargando')}</p>;
  if (!permitido)
    return (
      <>
        <p role="status">{t('simulacion.noDisponible')}</p>
        <Volver codigo={punto.codigo} />
      </>
    );
  return <Recorrido punto={punto} />;
}
export { Simulacion };

function Recorrido({ punto }: { punto: Punto }) {
  const { t } = useTranslation();
  const [paso, cambiar] = useState<Paso>({ tipo: 'camara' });
  const [placas, setPlacas] = useState(false);
  const titulo = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    void placasBajoMetaPublicado().then(setPlacas);
  }, []);
  useEffect(() => {
    titulo.current?.focus();
  }, [paso]);
  return (
    <section className="simulacion">
      <EtiquetaSimulacion />
      <h2 ref={titulo} tabIndex={-1}>
        {t(`simulacion.${paso.tipo}`)}
      </h2>
      <p>{t('simulacion.explicacion')}</p>
      {paso.tipo === 'camara' && (
        <>
          {paso.error && <p role="alert">{t(`errores.difuminado.${paso.error}`)}</p>}
          <CamaraSimulada
            silueta={punto.siluetaUrl}
            onFoto={(foto) => cambiar({ tipo: 'revision', foto })}
          />
        </>
      )}
      {paso.tipo === 'revision' && (
        <Revision
          simulacion
          original={paso.foto}
          placasBajoMeta={placas}
          onLista={() => cambiar({ tipo: 'final' })}
          onError={(error) => cambiar({ tipo: 'camara', error })}
        />
      )}
      {paso.tipo === 'final' && (
        <button
          type="button"
          className="boton boton-primario"
          onClick={() => cambiar({ tipo: 'camara' })}
        >
          {t('simulacion.otra')}
        </button>
      )}
      <Volver codigo={punto.codigo} />
    </section>
  );
}

function Volver({ codigo }: { codigo: string }) {
  const { t } = useTranslation();
  return (
    <p>
      <Enlace
        className="boton boton-secundario enlace-simulacion"
        href={`/p/${encodeURIComponent(codigo)}`}
      >
        {t('simulacion.volver')}
      </Enlace>
    </p>
  );
}
