import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { EntradaAuditoriaWeb, ObraResumen } from './tipos.js';

const ACCIONES_AUDITORIA = [
  ['foto.aprobada', 'panel.auditoriaVista.acciones.foto_aprobada'],
  ['foto.rechazada', 'panel.auditoriaVista.acciones.foto_rechazada'],
  ['foto.retirada', 'panel.auditoriaVista.acciones.foto_retirada'],
  ['comentario.aprobado', 'panel.auditoriaVista.acciones.comentario_aprobado'],
  ['comentario.rechazado', 'panel.auditoriaVista.acciones.comentario_rechazado'],
  ['grupo.decidido', 'panel.auditoriaVista.acciones.grupo_decidido'],
  ['funcionario.invitado', 'panel.auditoriaVista.acciones.funcionario_invitado'],
  ['funcionario.baja', 'panel.auditoriaVista.acciones.funcionario_baja'],
  ['rol.cambiado', 'panel.auditoriaVista.acciones.rol_cambiado'],
  ['segundo_factor.reiniciado', 'panel.auditoriaVista.acciones.segundo_factor_reiniciado'],
  ['respuesta.publicada', 'panel.auditoriaVista.acciones.respuesta_publicada'],
  ['respuesta.editada', 'panel.auditoriaVista.acciones.respuesta_editada'],
  ['respuesta.retirada', 'panel.auditoriaVista.acciones.respuesta_retirada'],
  ['respuesta.ingles_aprobado', 'panel.auditoriaVista.acciones.respuesta_ingles_aprobado'],
  ['configuracion.ingles_cambiado', 'panel.auditoriaVista.acciones.configuracion_ingles_cambiado'],
] as const;

/** T036 (US6): consulta de auditoría solo-lectura con filtros por obra, persona y acción (FR-015). */
export function Auditoria() {
  const { t, i18n } = useTranslation();
  const [obras, setObras] = useState<readonly ObraResumen[]>([]);
  const [obraId, setObraId] = useState('');
  const [personaId, setPersonaId] = useState('');
  const [accion, setAccion] = useState('');
  const [consulta, setConsulta] = useState('');
  const [entradas, setEntradas] = useState<readonly EntradaAuditoriaWeb[]>();
  const [error, setError] = useState<'conexion' | 'prohibido'>();

  useEffect(() => {
    const control = new AbortController();
    void (async () => {
      try {
        const r = await fetch('/api/v1/panel/obras', {
          signal: control.signal,
          cache: 'no-store',
        });
        if (r.ok) setObras((await r.json()) as ObraResumen[]);
      } catch {
        // Los demás filtros siguen funcionando sin el listado de obras.
      }
    })();
    return () => control.abort();
  }, []);

  useEffect(() => {
    const control = new AbortController();
    setEntradas(undefined);
    setError(undefined);
    void (async () => {
      try {
        const url = consulta ? `/api/v1/panel/auditoria?${consulta}` : '/api/v1/panel/auditoria';
        const r = await fetch(url, { signal: control.signal, cache: 'no-store' });
        if (r.status === 403) {
          setError('prohibido');
          return;
        }
        if (!r.ok) {
          setError('conexion');
          return;
        }
        setEntradas((await r.json()) as EntradaAuditoriaWeb[]);
      } catch {
        if (!control.signal.aborted) setError('conexion');
      }
    })();
    return () => control.abort();
  }, [consulta]);

  function aplicarFiltros(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const params = new URLSearchParams();
    if (obraId) params.set('obraId', obraId);
    if (personaId.trim()) params.set('personaId', personaId.trim());
    if (accion) params.set('accion', accion);
    setConsulta(params.toString());
  }

  function limpiarFiltros() {
    setObraId('');
    setPersonaId('');
    setAccion('');
    setConsulta('');
  }

  const idioma = i18n.language === 'en' ? 'en' : 'es-PE';

  return (
    <section className="panel-cola">
      <h1>{t('panel.auditoriaVista.titulo')}</h1>
      <p className="panel-demo-nota">{t('panel.auditoriaVista.soloLectura')}</p>

      <form className="panel-filtros" onSubmit={aplicarFiltros}>
        <label>
          {t('panel.auditoriaVista.filtroObra')}
          <select value={obraId} onChange={(e) => setObraId(e.target.value)}>
            <option value="">{t('panel.auditoriaVista.todas')}</option>
            {obras.map((o) => (
              <option key={o.id} value={o.id}>
                {o.nombre}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t('panel.auditoriaVista.filtroPersona')}
          <input
            type="text"
            value={personaId}
            onChange={(e) => setPersonaId(e.target.value)}
            placeholder={t('panel.auditoriaVista.filtroPersonaPlaceholder')}
          />
        </label>
        <label>
          {t('panel.auditoriaVista.filtroAccion')}
          <select value={accion} onChange={(e) => setAccion(e.target.value)}>
            <option value="">{t('panel.auditoriaVista.todas')}</option>
            {ACCIONES_AUDITORIA.map(([codigo, clave]) => (
              <option key={codigo} value={codigo}>
                {t(clave)}
              </option>
            ))}
          </select>
        </label>
        <div className="panel-acciones-fila">
          <button type="submit">{t('panel.auditoriaVista.filtrar')}</button>
          <button type="button" className="secundario" onClick={limpiarFiltros}>
            {t('panel.auditoriaVista.limpiar')}
          </button>
        </div>
      </form>

      {error === 'prohibido' ? (
        <p>{t('panel.noDisponible')}</p>
      ) : error === 'conexion' ? (
        <p role="alert">{t('errores.panel.conexion')}</p>
      ) : !entradas ? (
        <p role="status">{t('panel.cargando')}</p>
      ) : entradas.length === 0 ? (
        <p>{t('panel.auditoriaVista.vacia')}</p>
      ) : (
        <ul className="panel-cola-lista">
          {entradas.map((item) => {
            const fecha = new Date(item.creadaEn).toLocaleString(idioma);
            const persona = item.personaNombre ?? t('panel.auditoriaVista.anonimizada');
            const par = ACCIONES_AUDITORIA.find(([codigo]) => codigo === item.accion);
            const etiquetaAccion = par ? t(par[1]) : item.accion;
            return (
              <li key={item.id} className="panel-foto-tarjeta panel-tarjeta-simple">
                <h2>{etiquetaAccion}</h2>
                <p className="panel-demo-nota">
                  {t('panel.auditoriaVista.meta', { persona, fecha })}
                </p>
                {item.elementoTipo && (
                  <p>
                    {t('panel.auditoriaVista.elemento', {
                      tipo: item.elementoTipo,
                      id: item.elementoId ?? '',
                    })}
                  </p>
                )}
                {item.motivo && <p>{t('panel.auditoriaVista.motivo', { motivo: item.motivo })}</p>}
                {item.notaInterna && (
                  <p className="panel-demo-nota">
                    {t('panel.auditoriaVista.nota', { nota: item.notaInterna })}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
