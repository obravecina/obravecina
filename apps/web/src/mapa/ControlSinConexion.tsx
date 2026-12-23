import { claveZona } from './zonas.js';
import type { CopiaZona } from './zona.js';
import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Aviso } from '../componentes/ui/index.js';
import type { AlmacenMapa, MetadatosMapa } from './sin-conexion/almacen.js';
import {
  descargarMapa,
  remotoCambio,
  sondearRemoto,
  type MotivoDescarga,
  type Progreso,
} from './sin-conexion/descarga.js';

type MotivoError = Exclude<MotivoDescarga, 'cancelada'> | 'otro';

type Fase =
  | { readonly fase: 'reposo' }
  | { readonly fase: 'descargando'; readonly progreso: Progreso }
  | { readonly fase: 'error'; readonly motivo: MotivoError };

const MB = 1_000_000;
const TONO_ERROR = 'error';

const CLAVE_ERROR = {
  red: 'mapa.sinConexion.errorRed',
  respuesta: 'mapa.sinConexion.errorRespuesta',
  incompleto: 'mapa.sinConexion.errorIncompleto',
  sin_espacio: 'mapa.sinConexion.errorSinEspacio',
  otro: 'mapa.sinConexion.errorOtro',
} as const;

function motivoDe(error: unknown): MotivoDescarga | 'otro' {
  const motivo = (error as { motivo?: string } | undefined)?.motivo;
  if (motivo === 'sin_espacio' || motivo === 'incompleto') return motivo;
  if (motivo === 'red' || motivo === 'respuesta' || motivo === 'cancelada') return motivo;
  return 'otro';
}

/**
 * Descarga opt-in del `.pmtiles` completo para usar el mapa sin conexión: nada se baja hasta que
 * la persona lo pide. El mapa que se guarda vive en OPFS o IndexedDB, no en el precaché del service worker.
 */
export function ControlSinConexion({
  url,
  copia,
  versionNueva = false,
  almacen,
  guardado,
  alGuardar,
  alBorrar,
}: {
  url: string;
  copia?: CopiaZona | undefined;
  versionNueva?: boolean;
  almacen: AlmacenMapa;
  guardado: MetadatosMapa | undefined;
  alGuardar: (blob: Blob, meta: MetadatosMapa) => void;
  alBorrar: () => void;
}) {
  const { t, i18n } = useTranslation();
  const [estado, setEstado] = useState<Fase>({ fase: 'reposo' });
  const [tamano, setTamano] = useState<number | undefined>(copia?.bytes);
  const [hayNueva, setHayNueva] = useState(false);
  const [borrado, setBorrado] = useState(false);
  const control = useRef<AbortController | null>(null);
  const titulo = useId();

  // Tamaño aproximado antes de que la persona decida (si el servidor lo dice).
  useEffect(() => {
    if (guardado || copia) return;
    const c = new AbortController();
    void sondearRemoto(url, fetch, c.signal).then((r) => setTamano(r.tam));
    return () => c.abort();
  }, [url, guardado, copia]);

  // ¿Cambió el archivo remoto desde que se guardó? Solo se pregunta con red.
  useEffect(() => {
    setHayNueva(false);
    if (copia || !guardado || navigator.onLine === false) return;
    let vigente = true;
    void remotoCambio(guardado).then((cambio) => vigente && setHayNueva(cambio === true));
    return () => {
      vigente = false;
    };
  }, [guardado, copia]);

  useEffect(() => () => control.current?.abort(), []);

  const guardar = async () => {
    setBorrado(false);
    const c = new AbortController();
    control.current = c;
    setEstado({ fase: 'descargando', progreso: { recibido: 0 } });
    // Mejor esfuerzo: pide que el navegador no desaloje el mapa guardado.
    void navigator.storage?.persist?.().catch(() => undefined);
    try {
      const meta = await descargarMapa({
        url,
        almacen,
        copia,
        signal: c.signal,
        onProgreso: (progreso) => setEstado({ fase: 'descargando', progreso }),
      });
      const leida = await almacen.leer(copia?.clave);
      if (c.signal.aborted) return;
      setEstado({ fase: 'reposo' });
      if (leida) alGuardar(leida.blob, meta);
      else setEstado({ fase: 'error', motivo: 'otro' });
    } catch (error) {
      const motivo = motivoDe(error);
      setEstado(motivo === 'cancelada' ? { fase: 'reposo' } : { fase: 'error', motivo });
    }
  };

  const borrar = async (conAviso = true) => {
    await almacen.borrar(
      guardado?.municipalidadId && guardado.version
        ? claveZona(guardado.municipalidadId, guardado.version)
        : copia?.clave,
    );
    setBorrado(conAviso);
    alBorrar();
  };

  const actualizar = async () => {
    if (!copia) await borrar(false);
    await guardar();
  };

  const mb = (n: number) =>
    (n / MB).toLocaleString(
      i18n.language,
      n < MB / 10 ? { maximumSignificantDigits: 1 } : { maximumFractionDigits: 1 },
    );

  return (
    <section className="mapa-sin-conexion-barra" aria-labelledby={titulo}>
      <h2 className="solo-lectores" id={titulo}>
        {t('mapa.sinConexion.titulo')}
      </h2>

      {estado.fase === 'descargando' && (
        <div>
          {estado.progreso.total === undefined ? (
            <progress aria-label={t('mapa.sinConexion.titulo')} />
          ) : (
            <progress
              aria-label={t('mapa.sinConexion.titulo')}
              max={estado.progreso.total}
              value={estado.progreso.recibido}
            />
          )}
          <p>
            {estado.progreso.total === undefined
              ? t('mapa.sinConexion.guardandoSinTotal', { mb: mb(estado.progreso.recibido) })
              : t('mapa.sinConexion.guardando', {
                  porcentaje: Math.min(
                    100,
                    Math.floor((estado.progreso.recibido / estado.progreso.total) * 100),
                  ),
                })}
          </p>
          <button
            type="button"
            className="boton boton-secundario"
            onClick={() => control.current?.abort()}
          >
            {t('mapa.sinConexion.cancelar')}
          </button>
        </div>
      )}

      {estado.fase !== 'descargando' && guardado && (
        <div>
          <p role="status">{t('mapa.sinConexion.disponible')}</p>
          {(versionNueva || hayNueva) && (
            <p>
              {versionNueva
                ? t('mapa.sinConexion.versionNueva')
                : t('mapa.sinConexion.nuevaVersion')}{' '}
              <button
                type="button"
                className="boton boton-secundario"
                onClick={() => void actualizar()}
              >
                {t('mapa.sinConexion.actualizar')}
              </button>
            </p>
          )}
          <button type="button" className="boton boton-secundario" onClick={() => void borrar()}>
            {t('mapa.sinConexion.borrar')}
          </button>
        </div>
      )}

      {estado.fase !== 'descargando' && !guardado && (
        <div>
          <p>
            {tamano === undefined
              ? t('mapa.sinConexion.disponible')
              : t('mapa.sinConexion.barra', { tamano: mb(tamano) })}
          </p>
          <button
            type="button"
            aria-label={t('mapa.sinConexion.guardar')}
            title={t('mapa.sinConexion.guardar')}
            className="boton boton-primario mapa-descarga"
            onClick={() => void guardar()}
          >
            <span className="solo-lectores">{t('mapa.sinConexion.accion')}</span>
            {t('mapa.flecha')}
          </button>
          {borrado && <p role="status">{t('mapa.sinConexion.borrado')}</p>}
        </div>
      )}

      {estado.fase === 'error' && (
        <Aviso tono={TONO_ERROR} vivo>
          {t(CLAVE_ERROR[estado.motivo])}
        </Aviso>
      )}
    </section>
  );
}
