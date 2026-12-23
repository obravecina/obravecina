import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Enlace } from '../componentes/Enlace.js';
import { PantallaConfiguracion } from '../configuracion/PantallaConfiguracion.js';
import { MapaZona } from './MapaZona.js';
import { Auditoria } from './Auditoria.js';
import { InvitarAdministradora } from './Municipalidades.js';
import { ReinicioFactor } from './ReinicioFactor.js';
import { codigoDeError, type ErrorOperacion, type FichaWeb } from './tipos.js';

/**
 * `/operacion/municipalidades/:id`: datos de alta y administradoras. A propósito no hay pestañas
 * ni enlaces de opiniones, comentarios, preguntas, casos ni fotos (FR-005, US3-2).
 */
export function Ficha({ id }: { readonly id: string }) {
  const { t } = useTranslation();
  const [revision, setRevision] = useState(0);
  const [ficha, setFicha] = useState<FichaWeb>();
  const [error, setError] = useState<ErrorOperacion>();

  const cargar = useCallback(
    async (señal?: AbortSignal) => {
      try {
        const r = await fetch(`/api/v1/operacion/municipalidades/${encodeURIComponent(id)}`, {
          cache: 'no-store',
          ...(señal && { signal: señal }),
        });
        if (!r.ok) return setError(await codigoDeError(r));
        setError(undefined);
        setFicha((await r.json()) as FichaWeb);
      } catch {
        if (!señal?.aborted) setError('conexion');
      }
    },
    [id],
  );

  useEffect(() => {
    const control = new AbortController();
    void cargar(control.signal);
    return () => control.abort();
  }, [cargar]);

  const activas = ficha?.administradoras.filter((a) => a.estado === 'activo') ?? [];
  const unica = activas.length === 1 ? activas[0] : undefined;

  return (
    <section>
      {!ficha ? (
        error ? (
          <p role="alert">{t(`operacion.errores.${error}`)}</p>
        ) : (
          <p role="status">{t('operacion.cargando')}</p>
        )
      ) : (
        <>
          <h1>{ficha.nombre}</h1>
          <dl>
            <dt>{t('operacion.municipalidades.cabecera.pais')}</dt>
            <dd>{ficha.pais}</dd>
            <dt>{t('operacion.municipalidades.cabecera.marca')}</dt>
            <dd>
              {t(
                ficha.demostracion
                  ? 'operacion.municipalidades.marca.demostracion'
                  : 'operacion.municipalidades.marca.normal',
              )}
            </dd>
          </dl>
          <h2>{t('operacion.ficha.administradoras')}</h2>
          {ficha.administradoras.length === 0 ? (
            <p>{t('operacion.ficha.sinAdministradoras')}</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th scope="col">{t('operacion.operadores.cabecera.nombre')}</th>
                  <th scope="col">{t('operacion.operadores.cabecera.correo')}</th>
                  <th scope="col">{t('operacion.operadores.cabecera.estado')}</th>
                </tr>
              </thead>
              <tbody>
                {ficha.administradoras.map((a) => (
                  <tr key={a.id}>
                    <td>{a.nombre}</td>
                    <td>{a.correo}</td>
                    <td>{t(`operacion.ficha.estado.${a.estado}`)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {unica && (
            <ReinicioFactor
              municipalidadId={ficha.id}
              administradora={{ id: unica.id, nombre: unica.nombre }}
              alReiniciar={() => void cargar()}
            />
          )}
          {activas.length === 0 && (
            <InvitarAdministradora municipalidadId={ficha.id} alInvitar={() => void cargar()} />
          )}
          {error && <p role="alert">{t(`operacion.errores.${error}`)}</p>}
          <PantallaConfiguracion
            incrustada
            ambito={{ api: 'operacion', municipalidadId: ficha.id }}
          />
          <Auditoria key={revision} municipalidadId={ficha.id} />
          <MapaZona
            key={ficha.id}
            municipalidadId={ficha.id}
            alCambiar={() => setRevision((v) => v + 1)}
          />
        </>
      )}
      <p>
        <Enlace href="/operacion/municipalidades">{t('operacion.ficha.volver')}</Enlace>
      </p>
    </section>
  );
}
