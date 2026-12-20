import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  MOTIVO_RETIRO_MAX,
  numeroVigente,
  puedePublicar,
  textoPublicoRespuesta,
  type RolPanel,
} from '@obravecina/domain';
import { Enlace } from '../componentes/Enlace.js';
import type {
  CapturaAprobadaWeb,
  ComentarioAprobadoWeb,
  ErrorPanelWeb,
  RespuestaWeb,
} from './tipos.js';
import { Insignia } from '../componentes/ui/Insignia.js';

const CODIGOS_ERROR = new Set<ErrorPanelWeb>([
  'prohibido',
  'no_encontrado',
  'pedido_invalido',
  'ya_moderado',
  'motivo_invalido',
  'texto_muy_largo',
  'cita_invalida',
  'captura_invalida',
  'ingles_desactivado',
  'ingles_sin_aprobacion',
  'traduccion_no_disponible',
  'traduccion_fallida',
  'ya_publicada',
]);

async function leerCodigoError(r: Response): Promise<ErrorPanelWeb> {
  try {
    const cuerpo = (await r.json()) as { codigo?: string };
    if (cuerpo.codigo && CODIGOS_ERROR.has(cuerpo.codigo as ErrorPanelWeb)) {
      return cuerpo.codigo as ErrorPanelWeb;
    }
  } catch {
    // Respuesta sin cuerpo JSON.
  }
  return r.status === 403 ? 'prohibido' : 'conexion';
}

function formatearFecha(iso: string, idioma: string): string {
  const fecha = new Date(iso);
  if (Number.isNaN(fecha.getTime())) return iso;
  return new Intl.DateTimeFormat(idioma.startsWith('es') ? 'es-PE' : 'en', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(fecha);
}

/**
 * T046 (US5): respuestas «nos dijeron, hicimos» (FR-012 a FR-014, FR-028 a FR-030, FR-036).
 * Lectura ve solo las publicadas. Moderación y administración redactan, traducen, publican,
 * editan y retiran.
 */
export function Respuestas({
  obraId,
  rol,
  puedeConfigurarIngles,
}: {
  readonly obraId: string;
  readonly rol: RolPanel;
  readonly puedeConfigurarIngles: boolean;
}) {
  const { t, i18n } = useTranslation();
  const puedeActuar = puedePublicar(rol);
  const maxRespuesta = numeroVigente('panel.respuesta_max_caracteres');
  const maxCita = numeroVigente('opinion.comentario_max_caracteres');
  const idioma = i18n.language.startsWith('en') ? 'en' : 'es';

  const [publicarEnIngles, setPublicarEnIngles] = useState(false);
  const [lista, setLista] = useState<readonly RespuestaWeb[]>();
  const [comentarios, setComentarios] = useState<readonly ComentarioAprobadoWeb[]>([]);
  const [capturas, setCapturas] = useState<readonly CapturaAprobadaWeb[]>([]);
  const [errorCarga, setErrorCarga] = useState(false);
  const [aviso, setAviso] = useState<string>();
  const [errorAccion, setErrorAccion] = useState<ErrorPanelWeb>();
  const [ocupado, setOcupado] = useState(false);

  // Borrador nuevo
  const [textoEs, setTextoEs] = useState('');
  const [citaOpinionId, setCitaOpinionId] = useState('');
  const [citaFragmento, setCitaFragmento] = useState('');
  const [capturaId, setCapturaId] = useState('');

  // Edición en línea
  const [editandoId, setEditandoId] = useState<string>();
  const [editTextoEs, setEditTextoEs] = useState('');
  const [editTextoEn, setEditTextoEn] = useState('');

  // Retiro en línea
  const [retirandoId, setRetirandoId] = useState<string>();
  const [motivoRetiro, setMotivoRetiro] = useState('');

  useEffect(() => {
    const control = new AbortController();
    setLista(undefined);
    setErrorCarga(false);
    void (async () => {
      try {
        const resLista = await fetch(
          `/api/v1/panel/obras/${encodeURIComponent(obraId)}/respuestas`,
          { signal: control.signal, cache: 'no-store' },
        );
        if (!resLista.ok) {
          setErrorCarga(true);
          return;
        }
        const datos = (await resLista.json()) as {
          publicarEnIngles: boolean;
          respuestas: readonly RespuestaWeb[];
        };
        setPublicarEnIngles(datos.publicarEnIngles);
        setLista(datos.respuestas);

        if (puedeActuar) {
          const resOpc = await fetch(
            `/api/v1/panel/obras/${encodeURIComponent(obraId)}/respuestas/opciones`,
            { signal: control.signal, cache: 'no-store' },
          );
          if (resOpc.ok) {
            const opc = (await resOpc.json()) as {
              comentarios: readonly ComentarioAprobadoWeb[];
              capturas: readonly CapturaAprobadaWeb[];
            };
            setComentarios(opc.comentarios);
            setCapturas(opc.capturas);
          }
        }
      } catch {
        if (!control.signal.aborted) setErrorCarga(true);
      }
    })();
    return () => control.abort();
  }, [obraId, puedeActuar]);

  function reemplazar(actualizada: RespuestaWeb) {
    setLista((prev) => prev?.map((r) => (r.id === actualizada.id ? actualizada : r)));
  }

  async function alternarIngles() {
    if (!puedeConfigurarIngles || ocupado) return;
    setOcupado(true);
    setAviso(undefined);
    setErrorAccion(undefined);
    try {
      const r = await fetch('/api/v1/panel/configuracion/ingles', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ activo: !publicarEnIngles }),
      });
      if (!r.ok) {
        setErrorAccion(await leerCodigoError(r));
        return;
      }
      const res = (await r.json()) as { activo: boolean };
      setPublicarEnIngles(res.activo);
      setAviso(t('panel.respuestas.inglesConfigurado'));
    } catch {
      setErrorAccion('conexion');
    } finally {
      setOcupado(false);
    }
  }

  async function guardarBorrador(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!puedeActuar || ocupado) return;
    setOcupado(true);
    setAviso(undefined);
    setErrorAccion(undefined);
    try {
      const cuerpo: Record<string, unknown> = { textoEs: textoEs.trim() };
      if (citaOpinionId) {
        cuerpo['citaOpinionId'] = citaOpinionId;
        cuerpo['citaFragmento'] = citaFragmento.trim();
      }
      if (capturaId) cuerpo['capturaId'] = capturaId;

      const r = await fetch(`/api/v1/panel/obras/${encodeURIComponent(obraId)}/respuestas`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(cuerpo),
      });
      if (!r.ok) {
        setErrorAccion(await leerCodigoError(r));
        return;
      }
      const creada = (await r.json()) as RespuestaWeb;
      setLista((prev) => (prev ? [creada, ...prev] : [creada]));
      setTextoEs('');
      setCitaOpinionId('');
      setCitaFragmento('');
      setCapturaId('');
      setAviso(t('panel.respuestas.borradorGuardado'));
    } catch {
      setErrorAccion('conexion');
    } finally {
      setOcupado(false);
    }
  }

  async function guardarEdicion(r: RespuestaWeb) {
    if (!puedeActuar || ocupado) return;
    setOcupado(true);
    setAviso(undefined);
    setErrorAccion(undefined);
    try {
      const cuerpo: Record<string, unknown> = { textoEs: editTextoEs.trim() };
      if (publicarEnIngles && editTextoEs.trim() === r.textoEs) {
        const enLimpio = editTextoEn.trim();
        cuerpo['textoEn'] = enLimpio.length > 0 ? enLimpio : null;
      }
      const res = await fetch(`/api/v1/panel/respuestas/${encodeURIComponent(r.id)}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(cuerpo),
      });
      if (!res.ok) {
        setErrorAccion(await leerCodigoError(res));
        return;
      }
      reemplazar((await res.json()) as RespuestaWeb);
      setEditandoId(undefined);
      setAviso(t('panel.respuestas.editadaOk'));
    } catch {
      setErrorAccion('conexion');
    } finally {
      setOcupado(false);
    }
  }

  async function postAccion(
    id: string,
    ruta: 'traducir' | 'aprobar-ingles' | 'publicar' | 'retirar',
    mensajeOk: string,
    cuerpo?: unknown,
  ) {
    if (!puedeActuar || ocupado) return false;
    setOcupado(true);
    setAviso(undefined);
    setErrorAccion(undefined);
    try {
      const r = await fetch(`/api/v1/panel/respuestas/${encodeURIComponent(id)}/${ruta}`, {
        method: 'POST',
        ...(cuerpo !== undefined && {
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(cuerpo),
        }),
      });
      if (!r.ok) {
        setErrorAccion(await leerCodigoError(r));
        return false;
      }
      reemplazar((await r.json()) as RespuestaWeb);
      setAviso(mensajeOk);
      return true;
    } catch {
      setErrorAccion('conexion');
      return false;
    } finally {
      setOcupado(false);
    }
  }

  return (
    <section className="panel-cola">
      <p>
        <Enlace href={`/panel/obras/${encodeURIComponent(obraId)}`}>{t('panel.volverObra')}</Enlace>
      </p>
      <h1>{t('panel.respuestas.titulo')}</h1>
      <p className="panel-demo-nota">{t('panel.respuestas.intro')}</p>
      {!puedeActuar && <p className="panel-demo-nota">{t('panel.respuestas.soloLectura')}</p>}

      {puedeConfigurarIngles && (
        <section className="panel-filtros" aria-label={t('panel.respuestas.inglesTitulo')}>
          <h2>{t('panel.respuestas.inglesTitulo')}</h2>
          <p>
            {publicarEnIngles
              ? t('panel.respuestas.inglesActivo')
              : t('panel.respuestas.inglesInactivo')}
          </p>
          <button
            type="button"
            className="secundario"
            disabled={ocupado}
            onClick={() => void alternarIngles()}
          >
            {publicarEnIngles
              ? t('panel.respuestas.desactivarIngles')
              : t('panel.respuestas.activarIngles')}
          </button>
        </section>
      )}

      {puedeActuar && (
        <form
          className="panel-filtros panel-rechazo-form"
          onSubmit={(e) => void guardarBorrador(e)}
        >
          <h2>{t('panel.respuestas.nuevoTitulo')}</h2>
          <label>
            {t('panel.respuestas.textoEsLabel', { max: maxRespuesta })}
            <textarea
              required
              rows={3}
              maxLength={maxRespuesta}
              value={textoEs}
              onChange={(e) => setTextoEs(e.target.value)}
            />
          </label>
          <label>
            {t('panel.respuestas.citaOpinionLabel')}
            <select
              value={citaOpinionId}
              onChange={(e) => {
                const nuevoId = e.target.value;
                setCitaOpinionId(nuevoId);
                const elegido = comentarios.find((c) => c.id === nuevoId);
                setCitaFragmento(elegido ? elegido.comentario.slice(0, maxCita) : '');
              }}
            >
              <option value="">{t('panel.respuestas.sinCita')}</option>
              {comentarios.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.comentario}
                </option>
              ))}
            </select>
          </label>
          {citaOpinionId && (
            <label>
              {t('panel.respuestas.citaFragmentoLabel')}
              <input
                type="text"
                required
                maxLength={maxCita}
                value={citaFragmento}
                onChange={(e) => setCitaFragmento(e.target.value)}
              />
            </label>
          )}
          <label>
            {t('panel.respuestas.capturaLabel')}
            <select value={capturaId} onChange={(e) => setCapturaId(e.target.value)}>
              <option value="">{t('panel.respuestas.sinCaptura')}</option>
              {capturas.map((cap) => (
                <option key={cap.id} value={cap.id}>
                  {cap.puntoNombre ?? cap.id}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" disabled={ocupado}>
            {t('panel.respuestas.guardarBorrador')}
          </button>
        </form>
      )}

      {aviso && <p role="status">{aviso}</p>}
      {errorAccion && <p role="alert">{t(`errores.panel.${errorAccion}`)}</p>}

      {errorCarga ? (
        <p role="alert">{t('errores.panel.conexion')}</p>
      ) : !lista ? (
        <p role="status">{t('panel.cargando')}</p>
      ) : lista.length === 0 ? (
        <p>{t('panel.respuestas.vacia')}</p>
      ) : (
        <ul className="panel-cola-lista">
          {lista.map((r) => {
            const vistaPublica = textoPublicoRespuesta(
              {
                estado: r.estado,
                textoEs: r.textoEs,
                textoEn: r.textoEn,
                textoEnEstado: r.textoEnEstado,
              },
              idioma,
              publicarEnIngles,
            );
            const editando = editandoId === r.id;
            const retirando = retirandoId === r.id;
            return (
              <li key={r.id} className="panel-foto-tarjeta panel-tarjeta-simple">
                <ul className="panel-insignias">
                  <li>
                    <Insignia>{t(`panel.respuestas.estados.${r.estado}`)}</Insignia>
                  </li>
                  {r.editada && (
                    <li>
                      <Insignia>{t('panel.respuestas.editadaMarca')}</Insignia>
                    </li>
                  )}
                  {publicarEnIngles && (
                    <li>
                      <Insignia>{t(`panel.respuestas.inglesEstado.${r.textoEnEstado}`)}</Insignia>
                    </li>
                  )}
                </ul>

                {r.publicadaEn && (
                  <p className="panel-demo-nota">
                    {t('panel.respuestas.publicadaEn', {
                      fecha: formatearFecha(r.publicadaEn, i18n.language),
                    })}
                  </p>
                )}
                {r.retiradaEn && (
                  <p className="panel-demo-nota">
                    {t('panel.respuestas.retiradaEn', {
                      fecha: formatearFecha(r.retiradaEn, i18n.language),
                    })}
                  </p>
                )}
                {r.motivoRetiro && (
                  <p className="panel-demo-nota">
                    {t('panel.respuestas.motivoRetiroTexto', { motivo: r.motivoRetiro })}
                  </p>
                )}

                {editando ? (
                  <form
                    className="panel-rechazo-form"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void guardarEdicion(r);
                    }}
                  >
                    <label>
                      {t('panel.respuestas.textoEsLabel', { max: maxRespuesta })}
                      <textarea
                        required
                        rows={3}
                        maxLength={maxRespuesta}
                        value={editTextoEs}
                        onChange={(e) => setEditTextoEs(e.target.value)}
                      />
                    </label>
                    {publicarEnIngles && editTextoEs.trim() === r.textoEs && (
                      <label>
                        {t('panel.respuestas.textoEnEditLabel', { max: maxRespuesta })}
                        <textarea
                          rows={3}
                          maxLength={maxRespuesta}
                          value={editTextoEn}
                          onChange={(e) => setEditTextoEn(e.target.value)}
                        />
                      </label>
                    )}
                    <div className="panel-acciones-fila">
                      <button type="submit" disabled={ocupado}>
                        {t('panel.respuestas.guardarCambios')}
                      </button>
                      <button
                        type="button"
                        className="secundario"
                        disabled={ocupado}
                        onClick={() => setEditandoId(undefined)}
                      >
                        {t('panel.respuestas.cancelar')}
                      </button>
                    </div>
                  </form>
                ) : (
                  <>
                    <p>{r.textoEs}</p>
                    {r.citaFragmento && (
                      <blockquote className="panel-cita">
                        {t('panel.respuestas.citaEtiqueta', { fragmento: r.citaFragmento })}
                      </blockquote>
                    )}
                    {r.capturaId && (
                      <p className="panel-demo-nota">
                        {t('panel.respuestas.fotoAdjunta', { id: r.capturaId })}
                      </p>
                    )}
                    {r.textoEn && (
                      <div className="panel-cita">
                        <strong>{t('panel.respuestas.textoEnEtiqueta')}</strong>
                        <p>{r.textoEn}</p>
                      </div>
                    )}
                    {vistaPublica?.etiqueta === 'traduccion_aprobada' && (
                      <p className="panel-demo-nota">
                        {t('panel.respuestas.etiquetaTraduccionAprobada')}
                      </p>
                    )}
                    {vistaPublica?.etiqueta === 'publicado_en_espanol' && (
                      <p className="panel-demo-nota">
                        {t('panel.respuestas.etiquetaPublicadoEspanol')}
                      </p>
                    )}
                  </>
                )}

                {puedeActuar && r.estado !== 'retirada' && !editando && (
                  <div className="panel-acciones-fila">
                    <button
                      type="button"
                      className="secundario"
                      disabled={ocupado}
                      onClick={() => {
                        setEditandoId(r.id);
                        setEditTextoEs(r.textoEs);
                        setEditTextoEn(r.textoEn ?? '');
                        setRetirandoId(undefined);
                      }}
                    >
                      {t('panel.respuestas.editar')}
                    </button>
                    {publicarEnIngles && (
                      <button
                        type="button"
                        className="secundario"
                        disabled={ocupado}
                        onClick={() =>
                          void postAccion(r.id, 'traducir', t('panel.respuestas.traducidaOk'))
                        }
                      >
                        {t('panel.respuestas.proponerIngles')}
                      </button>
                    )}
                    {publicarEnIngles && r.textoEnEstado === 'propuesta' && (
                      <button
                        type="button"
                        className="secundario"
                        disabled={ocupado}
                        onClick={() =>
                          void postAccion(
                            r.id,
                            'aprobar-ingles',
                            t('panel.respuestas.inglesAprobadoOk'),
                          )
                        }
                      >
                        {t('panel.respuestas.aprobarIngles')}
                      </button>
                    )}
                    {r.estado === 'borrador' && (
                      <>
                        <button
                          type="button"
                          disabled={ocupado}
                          onClick={() =>
                            void postAccion(r.id, 'publicar', t('panel.respuestas.publicadaOk'), {})
                          }
                        >
                          {t('panel.respuestas.publicar')}
                        </button>
                        {publicarEnIngles && r.textoEnEstado === 'propuesta' && (
                          <button
                            type="button"
                            disabled={ocupado}
                            onClick={() =>
                              void postAccion(r.id, 'publicar', t('panel.respuestas.publicadaOk'), {
                                aprobarIngles: true,
                              })
                            }
                          >
                            {t('panel.respuestas.publicarConIngles')}
                          </button>
                        )}
                      </>
                    )}
                    {r.estado === 'publicada' && !retirando && (
                      <button
                        type="button"
                        className="secundario"
                        disabled={ocupado}
                        onClick={() => {
                          setRetirandoId(r.id);
                          setMotivoRetiro('');
                        }}
                      >
                        {t('panel.respuestas.retirar')}
                      </button>
                    )}
                  </div>
                )}

                {puedeActuar && retirando && (
                  <form
                    className="panel-rechazo-form"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void postAccion(r.id, 'retirar', t('panel.respuestas.retiradaOk'), {
                        motivo: motivoRetiro.trim(),
                      }).then((ok) => {
                        if (ok) setRetirandoId(undefined);
                      });
                    }}
                  >
                    <label>
                      {t('panel.respuestas.motivoRetiroLabel', { max: MOTIVO_RETIRO_MAX })}
                      <input
                        type="text"
                        required
                        maxLength={MOTIVO_RETIRO_MAX}
                        value={motivoRetiro}
                        onChange={(e) => setMotivoRetiro(e.target.value)}
                      />
                    </label>
                    <div className="panel-acciones-fila">
                      <button type="submit" disabled={ocupado}>
                        {t('panel.respuestas.confirmarRetiro')}
                      </button>
                      <button
                        type="button"
                        className="secundario"
                        disabled={ocupado}
                        onClick={() => setRetirandoId(undefined)}
                      >
                        {t('panel.respuestas.cancelar')}
                      </button>
                    </div>
                  </form>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
