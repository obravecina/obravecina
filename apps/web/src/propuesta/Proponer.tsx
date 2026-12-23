import {
  evaluarLugar,
  numeroVigente,
  rumbo as rumboHacia,
  type AreaGeoJson,
} from '@obravecina/domain';
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { encolarPropuesta, pedirEnvioEnSegundoPlano } from '../cola/cola.js';
import { enviarEntrada } from '../cola/envio.js';
import { Enlace } from '../componentes/Enlace.js';
import { placasBajoMetaPublicado } from '../difuminado/detectores.js';
import { Revision, type FotoProtegida } from '../difuminado/Revision.js';
import { tokenDispositivo } from '../dispositivo/token.js';
import { MinimapaPMTiles } from '../mapa/MinimapaPMTiles.js';
import { AvisoPrivacidad } from '../privacidad/AvisoPrivacidad.js';
import { aceptarAviso, avisoAceptado } from '../privacidad/privacidad.js';
import { pedirPermisoOrientacion, useSensores } from '../sensores/sensores.js';
import { MapaPropuesta, type AreaMapa } from './MapaPropuesta.js';
import { guardarMiPropuesta } from './mis-propuestas.js';

interface Disponibilidad {
  readonly aceptaPropuestas: boolean;
  readonly motivo?: 'obra_sin_area' | 'obra_cerrada';
  readonly enMaximo: boolean;
  readonly area?: AreaMapa;
  readonly parametros: {
    readonly distanciaMaxM: number;
    readonly motivoMaxCaracteres: number;
    readonly esperaGpsS: number;
  };
}

type Carga =
  | { readonly estado: 'cargando' | 'no_encontrada' | 'error' }
  | { readonly estado: 'ok'; readonly datos: Disponibilidad };

type Paso = 'privacidad' | 'ubicacion' | 'rumbo' | 'revision' | 'motivo' | 'enviada';

/** `/obras/:cui/proponer` (US1; FR-001..FR-003, FR-012, FR-013, FR-021). */
export function Proponer({ cui }: { cui: string }) {
  const { t } = useTranslation();
  const [carga, setCarga] = useState<Carga>({ estado: 'cargando' });
  useEffect(() => {
    let vigente = true;
    const consultar = async (): Promise<Carga> => {
      try {
        const r = await fetch(`/api/v1/obras/${encodeURIComponent(cui)}/propuestas/disponibilidad`);
        if (r.status === 404) return { estado: 'no_encontrada' };
        if (!r.ok) return { estado: 'error' };
        return { estado: 'ok', datos: (await r.json()) as Disponibilidad };
      } catch {
        return { estado: 'error' };
      }
    };
    void consultar().then((c) => vigente && setCarga(c));
    return () => {
      vigente = false;
    };
  }, [cui]);

  if (carga.estado !== 'ok')
    return carga.estado === 'cargando' ? (
      <p role="status">{t('propuesta.cargando')}</p>
    ) : (
      <p role="alert">
        {carga.estado === 'no_encontrada' ? t('propuesta.obraNoEncontrada') : t('propuesta.error')}
      </p>
    );
  const datos: Disponibilidad = carga.datos;
  return (
    <main>
      <h1>{t('propuesta.titulo')}</h1>
      <p role="note">
        <strong>{t('propuesta.noIngreses')}</strong>
      </p>
      {!datos.aceptaPropuestas || !datos.area ? (
        <p role="alert">
          {datos.motivo === 'obra_sin_area'
            ? t('propuesta.noAcepta.obra_sin_area')
            : t('propuesta.noAcepta.obra_cerrada')}
        </p>
      ) : (
        <Flujo cui={cui} datos={datos} area={datos.area} />
      )}
    </main>
  );
}

function Flujo({ cui, datos, area }: { cui: string; datos: Disponibilidad; area: AreaMapa }) {
  const { t } = useTranslation();
  const [paso, setPaso] = useState<Paso>('privacidad');
  const [brujulaPermitida, setBrujulaPermitida] = useState(true);
  const sensores = useSensores(false, brujulaPermitida);
  const [rumboMapa, setRumboMapa] = useState<number>();
  const [sinMapaWebgl, setSinMapaWebgl] = useState(false);
  const [original, setOriginal] = useState<Blob>();
  const [protegida, setProtegida] = useState<FotoProtegida>();
  const [capturadaEn, setCapturadaEn] = useState<Date>();
  const [motivo, setMotivo] = useState('');
  const [placasBajoMeta, setPlacasBajoMeta] = useState(false);
  const [error, setError] = useState<boolean>(false);
  const [enviando, setEnviando] = useState(false);
  const [resultado, setResultado] = useState<{
    codigo?: string;
    pendiente?: boolean;
    noAceptada?: string;
  }>();
  const [desde] = useState(() => Date.now());
  const [ahora, setAhora] = useState(desde);
  const ubicacionFijada = useRef(sensores.posicion);

  useEffect(() => {
    void avisoAceptado().then((ok) => ok && setPaso('ubicacion'));
    void placasBajoMetaPublicado().then(setPlacasBajoMeta);
  }, []);
  useEffect(() => {
    const id = window.setInterval(() => setAhora(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const { posicion } = sensores;
  const veredicto = posicion
    ? evaluarLugar({
        ubicacion: posicion,
        precisionM: posicion.precisionM,
        area: area as unknown as AreaGeoJson,
        distanciaMaxM: datos.parametros.distanciaMaxM,
      })
    : undefined;
  const esperando =
    veredicto === 'ubicacion_imprecisa' && ahora - desde < datos.parametros.esperaGpsS * 1000;
  const rumbo = sensores.rumbo !== undefined ? Math.round(sensores.rumbo) : rumboMapa;

  function tomada(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f || !posicion) return;
    ubicacionFijada.current = posicion;
    setCapturadaEn(new Date());
    setOriginal(f);
    setPaso('revision');
  }

  async function enviar() {
    const ub = ubicacionFijada.current;
    if (!ub || !protegida || !capturadaEn || rumbo === undefined) return;
    setEnviando(true);
    const propuesta = {
      rumbo,
      rumboOrigen: sensores.rumbo !== undefined ? ('brujula' as const) : ('mapa' as const),
      ...(sensores.inclinacion !== undefined && { inclinacion: Math.round(sensores.inclinacion) }),
      motivo: motivo.trim(),
    };
    let codigo: string | undefined;
    let rechazo: string | undefined;
    const r = await enviarEntrada(
      {
        puntoCodigo: cui,
        capturadaEn: capturadaEn.toISOString(),
        modoGuia: 'manual',
        capturaManual: true,
        foto: protegida.foto,
        ubicacion: ub,
        propuesta,
      },
      await tokenDispositivo(),
      {
        desdeCola: false,
        onCodigoPropuesta: (c) => (codigo = c),
        onPropuestaRechazada: (c) => (rechazo = c),
      },
    );
    setEnviando(false);
    if (r === 'enviada' && codigo) {
      await guardarMiPropuesta({ cui, enviadaEn: capturadaEn.toISOString(), codigo });
      setResultado({ codigo });
    } else if (r === 'rechazada') {
      await guardarMiPropuesta({
        cui,
        enviadaEn: capturadaEn.toISOString(),
        ...(rechazo && { noAceptada: rechazo }),
      });
      setResultado({ noAceptada: rechazo ?? 'pedido_invalido' });
    } else {
      await encolarPropuesta(
        { cui, capturadaEn, foto: protegida.foto, difuminada: true, ubicacion: ub, propuesta },
        numeroVigente('captura.envio_pendiente_max_horas'),
      );
      pedirEnvioEnSegundoPlano();
      setResultado({ pendiente: true });
    }
    setPaso('enviada');
  }

  return (
    <>
      {datos.enMaximo && <p role="status">{t('propuesta.enMaximo')}</p>}
      {paso === 'privacidad' && (
        <AvisoPrivacidad
          horas={numeroVigente('captura.envio_pendiente_max_horas')}
          onAceptar={() => void aceptarAviso().then(() => setPaso('ubicacion'))}
        />
      )}
      {paso === 'ubicacion' && (
        <section>
          <h2>{t('propuesta.ubicacion.titulo')}</h2>
          {sensores.ubicacionDenegada ? (
            <p role="alert">{t('propuesta.ubicacion.sinPermiso')}</p>
          ) : !posicion || !veredicto ? (
            <p role="status">{t('propuesta.ubicacion.buscando')}</p>
          ) : (
            <p role="status">
              {esperando
                ? t('propuesta.ubicacion.esperando')
                : t(`propuesta.ubicacion.${veredicto}`)}
            </p>
          )}
          <button
            type="button"
            disabled={veredicto !== 'aceptable'}
            onClick={() => setPaso('rumbo')}
          >
            {t('propuesta.seguir')}
          </button>
        </section>
      )}
      {paso === 'rumbo' && posicion && (
        <section>
          <h2>{t('propuesta.rumbo.titulo')}</h2>
          {sensores.rumbo === undefined ? (
            <>
              <p>{t('propuesta.rumbo.mapa')}</p>
              <button
                type="button"
                onClick={() =>
                  void pedirPermisoOrientacion().then((p) => setBrujulaPermitida(p !== 'denegado'))
                }
              >
                {t('propuesta.rumbo.permisoBrujula')}
              </button>
            </>
          ) : (
            <p>{t('propuesta.rumbo.brujula')}</p>
          )}
          {sinMapaWebgl ? (
            <MapaPropuesta area={area} posicion={posicion} rumbo={rumbo} onRumbo={setRumboMapa} />
          ) : (
            <MinimapaPMTiles
              controles
              orientacion={sensores.rumbo}
              centro={{ lng: posicion.lng, lat: posicion.lat }}
              posicion={{ lng: posicion.lng, lat: posicion.lat }}
              area={area as unknown as AreaGeoJson}
              rumbo={rumbo}
              alTocar={(destino) => {
                if (destino.lat === posicion.lat && destino.lng === posicion.lng) return;
                setRumboMapa(Math.round(rumboHacia(posicion, destino)) % 360);
              }}
              etiqueta={t('propuesta.mapa')}
              alFallar={() => setSinMapaWebgl(true)}
              data-testid="mapa-propuesta"
            />
          )}
          {rumbo !== undefined && (
            <p role="status">{t('propuesta.rumbo.actual', { grados: rumbo })}</p>
          )}
          {placasBajoMeta && <p role="note">{t('difuminado.placasBajoMeta.aviso')}</p>}
          <label>
            {t('propuesta.foto.tomar')}
            <input
              type="file"
              accept="image/*"
              capture="environment"
              disabled={rumbo === undefined}
              onChange={tomada}
            />
          </label>
          <button type="button" onClick={() => setPaso('ubicacion')}>
            {t('propuesta.volver')}
          </button>
        </section>
      )}
      {paso === 'revision' && original && (
        <Revision
          original={original}
          placasBajoMeta={placasBajoMeta}
          onLista={(p) => {
            setProtegida(p);
            setPaso('motivo');
          }}
          onError={() => {
            setError(true);
            setOriginal(undefined);
            setPaso('rumbo');
          }}
        />
      )}
      {error && paso === 'rumbo' && <p role="alert">{t('propuesta.foto.sinDifuminado')}</p>}
      {paso === 'motivo' && (
        <section>
          <h2>{t('propuesta.motivo.titulo')}</h2>
          <label>
            {t('propuesta.motivo.etiqueta')}
            <input
              type="text"
              value={motivo}
              maxLength={datos.parametros.motivoMaxCaracteres}
              onChange={(e) => setMotivo(e.target.value)}
            />
          </label>
          <p>{t('propuesta.motivo.aviso')}</p>
          <p>
            {t('propuesta.motivo.contador', {
              n: motivo.length,
              max: datos.parametros.motivoMaxCaracteres,
            })}
          </p>
          <button
            type="button"
            disabled={enviando || motivo.trim().length === 0}
            onClick={() => void enviar()}
          >
            {enviando ? t('propuesta.enviando') : t('propuesta.enviar')}
          </button>
        </section>
      )}
      {paso === 'enviada' && resultado && (
        <section role="status">
          {resultado.codigo ? (
            <>
              <h2>{t('propuesta.enviada.titulo')}</h2>
              <p>{t('propuesta.enviada.codigo', { codigo: resultado.codigo })}</p>
              <p>{t('propuesta.enviada.guarda')}</p>
              <button
                type="button"
                onClick={() => void navigator.clipboard?.writeText(resultado.codigo ?? '')}
              >
                {t('propuesta.enviada.copiar')}
              </button>
            </>
          ) : resultado.pendiente ? (
            <p>{t('propuesta.enviada.pendiente')}</p>
          ) : (
            <>
              <p>{t('propuesta.enviada.rechazada')}</p>
              <p>
                {t(
                  `errores.propuestas.${resultado.noAceptada}` as 'errores.propuestas.pedido_invalido',
                )}
              </p>
            </>
          )}
          <Enlace href="/propuestas">{t('propuesta.mis.enlace')}</Enlace>
        </section>
      )}
    </>
  );
}
