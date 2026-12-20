import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Enlace } from '../componentes/Enlace.js';
import { codigoDeError, type ErrorOperacion, type OperadorWeb } from './tipos.js';

const api = '/api/v1/operacion/operadores';

/** `/operacion/operadores`: lista, invitación y baja (FR-023, FR-024). */
export function Operadores() {
  const { t } = useTranslation();
  const [lista, setLista] = useState<readonly OperadorWeb[]>();
  const [error, setError] = useState<ErrorOperacion>();
  const [enlace, setEnlace] = useState<string>();
  const [ocupado, setOcupado] = useState(false);
  const [correo, setCorreo] = useState('');
  const [nombre, setNombre] = useState('');

  const cargar = useCallback(async (señal?: AbortSignal) => {
    try {
      const r = await fetch(api, { cache: 'no-store', ...(señal && { signal: señal }) });
      if (!r.ok) return setError(await codigoDeError(r));
      setLista((await r.json()) as OperadorWeb[]);
    } catch {
      if (!señal?.aborted) setError('conexion');
    }
  }, []);

  useEffect(() => {
    const control = new AbortController();
    void cargar(control.signal);
    return () => control.abort();
  }, [cargar]);

  async function invitar(evento: FormEvent) {
    evento.preventDefault();
    setOcupado(true);
    setError(undefined);
    try {
      const r = await fetch(api, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ correo: correo.trim(), nombre: nombre.trim() }),
      });
      if (!r.ok) return setError(await codigoDeError(r));
      const creado = (await r.json()) as { enlacePrimerIngreso?: string };
      setEnlace(creado.enlacePrimerIngreso);
      setCorreo('');
      setNombre('');
      await cargar();
    } catch {
      setError('conexion');
    } finally {
      setOcupado(false);
    }
  }

  async function darDeBaja(id: string) {
    setOcupado(true);
    setError(undefined);
    try {
      const r = await fetch(`${api}/${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (!r.ok) return setError(await codigoDeError(r));
      await cargar();
    } catch {
      setError('conexion');
    } finally {
      setOcupado(false);
    }
  }

  const activos = lista?.filter((o) => o.estado === 'activo').length ?? 0;

  return (
    <section>
      <h1>{t('operacion.operadores.titulo')}</h1>
      {!lista ? (
        !error && <p role="status">{t('operacion.cargando')}</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th scope="col">{t('operacion.operadores.cabecera.nombre')}</th>
              <th scope="col">{t('operacion.operadores.cabecera.correo')}</th>
              <th scope="col">{t('operacion.operadores.cabecera.estado')}</th>
              <th scope="col">{t('operacion.operadores.cabecera.factor')}</th>
              <th scope="col">{t('operacion.operadores.cabecera.acciones')}</th>
            </tr>
          </thead>
          <tbody>
            {lista.map((o) => {
              const ultimo = o.estado === 'activo' && activos === 1;
              const explicacion = `ultimo-activo-${o.id}`;
              return (
                <tr key={o.id}>
                  <td>{o.nombre}</td>
                  <td>{o.correo}</td>
                  <td>{t(`operacion.operadores.estado.${o.estado}`)}</td>
                  <td>
                    {t(
                      o.factorConfigurado
                        ? 'operacion.operadores.factor.configurado'
                        : 'operacion.operadores.factor.pendiente',
                    )}
                  </td>
                  <td>
                    {o.estado !== 'de_baja' && (
                      <>
                        <button
                          type="button"
                          disabled={ocupado || ultimo}
                          {...(ultimo && { 'aria-describedby': explicacion })}
                          onClick={() => void darDeBaja(o.id)}
                        >
                          {t('operacion.operadores.darDeBaja', { nombre: o.nombre })}
                        </button>
                        {ultimo && (
                          <span id={explicacion}>{t('operacion.operadores.ultimoActivo')}</span>
                        )}
                      </>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {enlace && (
        <section aria-label={t('operacion.operadores.enlaceTitulo')}>
          <h2>{t('operacion.operadores.enlaceTitulo')}</h2>
          <p>{t('operacion.operadores.enlaceAviso')}</p>
          <code>{enlace}</code>
          <button type="button" onClick={() => setEnlace(undefined)}>
            {t('operacion.operadores.copiado')}
          </button>
        </section>
      )}
      <form aria-label={t('operacion.operadores.invitarTitulo')} onSubmit={(e) => void invitar(e)}>
        <h2>{t('operacion.operadores.invitarTitulo')}</h2>
        <label>
          {t('operacion.operadores.correo')}
          <input
            type="email"
            name="correo"
            autoComplete="off"
            required
            maxLength={254}
            value={correo}
            onChange={(e) => setCorreo(e.target.value)}
          />
        </label>
        <label>
          {t('operacion.operadores.nombre')}
          <input
            name="nombre"
            autoComplete="off"
            required
            maxLength={120}
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
          />
        </label>
        <button type="submit" disabled={ocupado}>
          {t('operacion.operadores.invitar')}
        </button>
      </form>
      {error && <p role="alert">{t(`operacion.errores.${error}`)}</p>}
      <p>
        <Enlace href="/operacion">{t('operacion.operadores.volver')}</Enlace>
      </p>
    </section>
  );
}
