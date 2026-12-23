import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Enlace } from '../componentes/Enlace.js';
import {
  codigoDeError,
  type EntradaAuditoriaWeb,
  type ErrorOperacion,
  type PaginaAuditoriaWeb,
} from './tipos.js';

const ACCIONES = [
  'operador.instalado',
  'operador.invitado',
  'operador.activado',
  'operador.baja',
  'operador.baja_rechazada',
  'operador.factor_reiniciado',
  'municipalidad.creada',
  'municipalidad.mapa_vinculado',
  'municipalidad.mapa_desvinculado',
  'municipalidad.marca_rechazada',
  'administradora.invitada',
  'administradora.factor_reiniciado',
  'configuracion.cambiada',
  'configuracion.restablecida',
  'configuracion.ajustada',
  'acceso.rechazado',
] as const;

/**
 * Auditoría de la instalación (`/operacion/auditoria`, con filtro por acción) o, con
 * `municipalidadId`, solo las acciones del propio operador en esa municipalidad (FR-006).
 */
export function Auditoria({ municipalidadId }: { readonly municipalidadId?: string }) {
  const { t, i18n } = useTranslation();
  const [entradas, setEntradas] = useState<readonly EntradaAuditoriaWeb[]>();
  const [siguiente, setSiguiente] = useState<string | null>(null);
  const [accion, setAccion] = useState('');
  const [error, setError] = useState<ErrorOperacion>();

  const base = municipalidadId
    ? `/api/v1/operacion/municipalidades/${encodeURIComponent(municipalidadId)}/auditoria`
    : '/api/v1/operacion/auditoria';

  const cargar = useCallback(
    async (cursor: string | null, filtro: string, señal?: AbortSignal) => {
      const consulta = new URLSearchParams();
      if (filtro) consulta.set('accion', filtro);
      if (cursor) consulta.set('cursor', cursor);
      const texto = consulta.toString();
      try {
        const r = await fetch(texto ? `${base}?${texto}` : base, {
          cache: 'no-store',
          ...(señal && { signal: señal }),
        });
        if (!r.ok) return setError(await codigoDeError(r));
        const pagina = (await r.json()) as PaginaAuditoriaWeb;
        setError(undefined);
        setEntradas((previas) =>
          cursor && previas ? [...previas, ...pagina.entradas] : pagina.entradas,
        );
        setSiguiente(pagina.siguiente);
      } catch {
        if (!señal?.aborted) setError('conexion');
      }
    },
    [base],
  );

  useEffect(() => {
    const control = new AbortController();
    void cargar(null, '', control.signal);
    return () => control.abort();
  }, [cargar]);

  const formato = new Intl.DateTimeFormat(i18n.language, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'UTC',
    timeZoneName: 'short',
  });
  const sinDato = t('operacion.auditoria.sinDato');

  return (
    <section>
      {municipalidadId ? (
        <h2>{t('operacion.auditoria.tituloPropia')}</h2>
      ) : (
        <h1>{t('operacion.auditoria.titulo')}</h1>
      )}
      {!municipalidadId && (
        <label>
          {t('operacion.auditoria.filtro')}
          <select
            value={accion}
            onChange={(e) => {
              setAccion(e.target.value);
              setEntradas(undefined);
              void cargar(null, e.target.value);
            }}
          >
            <option value="">{t('operacion.auditoria.todas')}</option>
            {ACCIONES.map((a) => (
              <option key={a} value={a}>
                {t(`operacion.auditoria.acciones.${a}`)}
              </option>
            ))}
          </select>
        </label>
      )}
      {!entradas ? (
        !error && <p role="status">{t('operacion.cargando')}</p>
      ) : entradas.length === 0 ? (
        <p>{t('operacion.auditoria.vacia')}</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th scope="col">{t('operacion.auditoria.cabecera.fecha')}</th>
              <th scope="col">{t('operacion.auditoria.cabecera.accion')}</th>
              <th scope="col">{t('operacion.auditoria.cabecera.persona')}</th>
              <th scope="col">{t('operacion.auditoria.cabecera.motivo')}</th>
              <th scope="col">{t('operacion.auditoria.cabecera.canal')}</th>
            </tr>
          </thead>
          <tbody>
            {entradas.map((e) => (
              <tr key={e.id}>
                <td>
                  <time dateTime={e.creadaEn}>{formato.format(new Date(e.creadaEn))}</time>
                </td>
                <td>{t(`operacion.auditoria.acciones.${e.accion}`, { defaultValue: e.accion })}</td>
                <td>{e.personaNombre ?? sinDato}</td>
                <td>{e.motivo ?? sinDato}</td>
                <td>
                  {e.canalVerificacion
                    ? t(`operacion.canales.${e.canalVerificacion}`, {
                        defaultValue: e.canalVerificacion,
                      })
                    : sinDato}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {siguiente && (
        <button type="button" onClick={() => void cargar(siguiente, accion)}>
          {t('operacion.auditoria.masEntradas')}
        </button>
      )}
      {error && <p role="alert">{t(`operacion.errores.${error}`)}</p>}
      {!municipalidadId && (
        <p>
          <Enlace href="/operacion">{t('operacion.operadores.volver')}</Enlace>
        </p>
      )}
    </section>
  );
}
