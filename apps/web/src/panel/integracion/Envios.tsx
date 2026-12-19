import { useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { EnvioFallidoWeb, SuscripcionWebhookWeb, TipoEventoWeb } from '../tipos.js';

/**
 * 008 US3 (FR-011, FR-021, FR-022): suscripciones de webhooks y envíos fallidos de la
 * municipalidad, solo administración. No muestra secretos ni cuerpos de eventos: la lista trae lo
 * que el servidor ya filtró. Desactivar pide confirmación; reintentar vuelve a poner el envío en
 * la cola.
 */

const RUTA = '/api/v1/panel/integracion';
type ErrorEnvios = 'conexion' | 'prohibido' | 'pedido_invalido' | 'no_encontrado';

function codigoDeError(estado: number): ErrorEnvios {
  if (estado === 403) return 'prohibido';
  if (estado === 404) return 'no_encontrado';
  if (estado === 422) return 'pedido_invalido';
  return 'conexion';
}

const claveTipo = (tipo: TipoEventoWeb) => tipo.replace('.', '_') as TipoEventoClave;
type TipoEventoClave =
  | 'captura_aprobada'
  | 'punto_actualizado'
  | 'resumen_semanal'
  | 'respuesta_publicada'
  | 'punto_sin_fotos';

const MOTIVOS_CONOCIDOS = [
  'tiempo',
  'destino_no_permitido',
  'redireccion',
  'red',
  'suscripcion_desactivada',
  'plazo_vencido',
] as const;

export function Envios() {
  const { t, i18n } = useTranslation();
  const idConfirmar = useId();
  const [suscripciones, setSuscripciones] = useState<readonly SuscripcionWebhookWeb[]>();
  const [fallidos, setFallidos] = useState<readonly EnvioFallidoWeb[]>();
  const [errorCarga, setErrorCarga] = useState<ErrorEnvios>();
  const [errorAccion, setErrorAccion] = useState<ErrorEnvios>();
  const [aviso, setAviso] = useState<string>();
  const [ocupado, setOcupado] = useState(false);
  const [pendiente, setPendiente] = useState<SuscripcionWebhookWeb>();

  async function cargar(senal?: AbortSignal) {
    const [rs, rf] = await Promise.all([
      fetch(`${RUTA}/suscripciones`, { ...(senal && { signal: senal }), cache: 'no-store' }),
      fetch(`${RUTA}/envios-fallidos`, { ...(senal && { signal: senal }), cache: 'no-store' }),
    ]);
    if (!rs.ok) throw new ErrorHttp(rs.status);
    if (!rf.ok) throw new ErrorHttp(rf.status);
    setSuscripciones((await rs.json()) as SuscripcionWebhookWeb[]);
    setFallidos((await rf.json()) as EnvioFallidoWeb[]);
  }

  useEffect(() => {
    const control = new AbortController();
    cargar(control.signal).catch((e: unknown) => {
      if (!control.signal.aborted)
        setErrorCarga(e instanceof ErrorHttp ? codigoDeError(e.estado) : 'conexion');
    });
    return () => control.abort();
  }, []);

  async function accion(ruta: string, exito: string) {
    if (ocupado) return;
    setOcupado(true);
    setAviso(undefined);
    setErrorAccion(undefined);
    try {
      const r = await fetch(`${RUTA}/${ruta}`, { method: 'POST' });
      if (!r.ok) {
        setErrorAccion(codigoDeError(r.status));
        return;
      }
      setAviso(exito);
      await cargar();
    } catch {
      setErrorAccion('conexion');
    } finally {
      setPendiente(undefined);
      setOcupado(false);
    }
  }

  const fecha = (iso: string) => new Date(iso).toLocaleString(i18n.language);
  const motivo = (e: EnvioFallidoWeb): string => {
    const m = e.ultimoMotivo;
    if (m !== null && (MOTIVOS_CONOCIDOS as readonly string[]).includes(m))
      return t(`panel.integracion.envios.motivos.${m as (typeof MOTIVOS_CONOCIDOS)[number]}`);
    const http = m === null ? null : /^http_(\d{3})$/.exec(m);
    if (http) return t('panel.integracion.envios.motivos.http', { codigo: http[1] ?? '' });
    return t('panel.integracion.envios.motivos.desconocido');
  };

  if (errorCarga === 'prohibido') return <p>{t('panel.noDisponible')}</p>;

  return (
    <section className="panel-cola">
      <h1>{t('panel.integracion.envios.titulo')}</h1>
      <p className="panel-demo-nota">{t('panel.integracion.envios.nota')}</p>

      {aviso && <p role="status">{aviso}</p>}
      {errorAccion && <p role="alert">{t(`errores.panel.${errorAccion}`)}</p>}

      {pendiente && (
        <div role="alertdialog" aria-modal={true} aria-labelledby={idConfirmar}>
          <p id={idConfirmar}>
            {t('panel.integracion.envios.confirmarDesactivar', { url: pendiente.url })}
          </p>
          <div className="panel-acciones-fila">
            <button
              type="button"
              disabled={ocupado}
              onClick={() =>
                void accion(
                  `suscripciones/${encodeURIComponent(pendiente.id)}/desactivar`,
                  t('panel.integracion.envios.desactivada'),
                )
              }
            >
              {t('panel.integracion.envios.confirmar')}
            </button>
            <button type="button" className="secundario" onClick={() => setPendiente(undefined)}>
              {t('panel.integracion.envios.cancelar')}
            </button>
          </div>
        </div>
      )}

      {errorCarga ? (
        <p role="alert">{t(`errores.panel.${errorCarga}`)}</p>
      ) : !suscripciones || !fallidos ? (
        <p role="status">{t('panel.cargando')}</p>
      ) : (
        <>
          <h2>{t('panel.integracion.envios.suscripcionesTitulo')}</h2>
          {suscripciones.length === 0 ? (
            <p>{t('panel.integracion.envios.suscripcionesVacia')}</p>
          ) : (
            <ul
              className="panel-cola-lista"
              aria-label={t('panel.integracion.envios.suscripcionesTitulo')}
            >
              {suscripciones.map((s) => (
                <li key={s.id} className="panel-foto-tarjeta panel-tarjeta-simple">
                  <h3>{s.url}</h3>
                  <ul className="panel-insignias">
                    {s.tipos.map((tipo) => (
                      <li key={tipo} className="panel-insignia">
                        {t(`panel.integracion.envios.tipos.${claveTipo(tipo)}`)}
                      </li>
                    ))}
                    <li
                      className={
                        s.estado === 'desactivada'
                          ? 'panel-insignia panel-insignia-alerta'
                          : 'panel-insignia'
                      }
                    >
                      {t(
                        s.estado === 'activa'
                          ? 'panel.integracion.envios.estadoActiva'
                          : 'panel.integracion.envios.estadoDesactivada',
                      )}
                    </li>
                  </ul>
                  {s.rotacionHasta && (
                    <p className="panel-demo-nota">
                      {t('panel.integracion.envios.rotacion')} {fecha(s.rotacionHasta)}
                    </p>
                  )}
                  {s.estado === 'activa' && (
                    <div className="panel-acciones-fila">
                      <button
                        type="button"
                        className="secundario"
                        disabled={ocupado}
                        onClick={() => setPendiente(s)}
                      >
                        {t('panel.integracion.envios.desactivar')}
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}

          <h2>{t('panel.integracion.envios.fallidosTitulo')}</h2>
          {fallidos.length === 0 ? (
            <p>{t('panel.integracion.envios.fallidosVacia')}</p>
          ) : (
            <ul
              className="panel-cola-lista"
              aria-label={t('panel.integracion.envios.fallidosTitulo')}
            >
              {fallidos.map((e) => (
                <li key={e.id} className="panel-foto-tarjeta panel-tarjeta-simple">
                  <h3>{t(`panel.integracion.envios.tipos.${claveTipo(e.tipo)}`)}</h3>
                  <p className="panel-demo-nota">
                    {t('panel.integracion.envios.fecha')}: {fecha(e.creadoEn)}
                  </p>
                  <p>
                    {t('panel.integracion.envios.motivo')}: {motivo(e)}
                  </p>
                  <p className="panel-demo-nota">
                    {t('panel.integracion.envios.intentos')}: {e.intentos}
                  </p>
                  <div className="panel-acciones-fila">
                    <button
                      type="button"
                      className="secundario"
                      disabled={ocupado}
                      onClick={() =>
                        void accion(
                          `envios/${encodeURIComponent(e.id)}/reintentar`,
                          t('panel.integracion.envios.reintentado'),
                        )
                      }
                    >
                      {t('panel.integracion.envios.reintentar')}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}

class ErrorHttp extends Error {
  readonly estado: number;
  constructor(estado: number) {
    super(`HTTP ${estado}`);
    this.estado = estado;
  }
}
