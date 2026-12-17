import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { numeroVigente } from '@obravecina/domain';
import { SelectorIdioma } from '../componentes/SelectorIdioma.js';
import './entrar.css';

const api = '/api/v1/panel/sesion';
type Paso = 'cuenta' | 'configurar' | 'codigo' | 'recuperacion';
type Sesion = { venceEn: string; codigos?: string[] | undefined; inactivaEn?: string };
type ErrorPanel = 'credenciales_invalidas' | 'sin_sesion' | 'conexion';

export function Entrar() {
  const { t } = useTranslation();
  const [paso, cambiarPaso] = useState<Paso>('cuenta');
  const [secreto, guardarSecreto] = useState('');
  const [sesion, mostrarSesion] = useState<Sesion>();
  const [error, avisar] = useState<ErrorPanel>();
  const [ocupado, esperar] = useState(true);
  const campo = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const control = new AbortController();
    void (async () => {
      try {
        const r = await fetch(api, { signal: control.signal, cache: 'no-store' });
        if (r.ok) mostrarSesion((await r.json()) as Sesion);
      } catch {
        if (!control.signal.aborted) avisar('conexion');
      } finally {
        if (!control.signal.aborted) esperar(false);
      }
    })();
    return () => control.abort();
  }, []);

  useEffect(() => {
    if (!sesion) return;
    const hasta = Date.parse(sesion.inactivaEn ?? sesion.venceEn);
    const timer = window.setTimeout(() => {
      mostrarSesion(undefined);
      avisar('sin_sesion');
    }, hasta - Date.now());
    return () => window.clearTimeout(timer);
  }, [sesion]);

  useEffect(() => {
    if (!ocupado) campo.current?.focus();
  }, [paso, ocupado]);

  function volver() {
    cambiarPaso('cuenta');
    guardarSecreto('');
    avisar(undefined);
  }

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const datos = Object.fromEntries(new FormData(evento.currentTarget));
    esperar(true);
    avisar(undefined);
    try {
      const r = await fetch(api, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(datos),
      });
      if (!r.ok) {
        avisar(r.status === 401 ? 'credenciales_invalidas' : 'conexion');
        return;
      }
      if (r.status === 202) {
        const alta = (await r.json()) as { paso: 'codigo' | 'configurar'; secreto?: string };
        guardarSecreto(alta.secreto ?? '');
        cambiarPaso(alta.paso);
        return;
      }
      mostrarSesion((await r.json()) as Sesion);
      volver();
    } catch {
      avisar('conexion');
    } finally {
      esperar(false);
    }
  }

  async function cerrar() {
    esperar(true);
    try {
      const r = await fetch(api, { method: 'DELETE' });
      if (!r.ok) {
        avisar('conexion');
        return;
      }
      mostrarSesion(undefined);
      volver();
    } catch {
      avisar('conexion');
    } finally {
      esperar(false);
    }
  }

  return (
    <div className="panel-acceso">
      <header>
        <strong>{t('app.nombre')}</strong>
        <SelectorIdioma />
      </header>
      <main>
        <h1>{t('panel.titulo')}</h1>
        {sesion ? (
          <section>
            <p role="status">{t('panel.activa')}</p>
            {sesion.codigos && (
              <>
                <h2>{t('panel.codigos')}</h2>
                <p>{t('panel.guardar')}</p>
                <ul>
                  {sesion.codigos.map((c) => (
                    <li key={c}>
                      <code>{c}</code>
                    </li>
                  ))}
                </ul>
                <button onClick={() => mostrarSesion({ ...sesion, codigos: undefined })}>
                  {t('panel.guardados')}
                </button>
              </>
            )}
            <button disabled={ocupado} onClick={() => void cerrar()}>
              {t('panel.cerrar')}
            </button>
          </section>
        ) : (
          <>
            <aside role="note">
              <strong>{t('panel.privacidad')}</strong>
              <p>
                {t('panel.aviso', {
                  horas: numeroVigente('panel.sesion_max_horas'),
                  intervalo: numeroVigente('cron.intervalo_horas'),
                })}
              </p>
            </aside>
            <form aria-label={t('panel.titulo')} onSubmit={(e) => void enviar(e)}>
              <div hidden={paso !== 'cuenta'}>
                <label>
                  {t('panel.correo')}
                  <input name="correo" type="email" autoComplete="username" required />
                </label>
                <label>
                  {t('panel.contrasena')}
                  <input
                    name="contrasena"
                    type="password"
                    autoComplete="current-password"
                    required
                  />
                </label>
              </div>
              {paso !== 'cuenta' && (
                <>
                  {paso === 'configurar' && (
                    <>
                      <p>{t('panel.configurar')}</p>
                      <code>{secreto}</code>
                    </>
                  )}
                  {paso === 'codigo' && <p>{t('panel.verificar')}</p>}
                  {paso === 'recuperacion' ? (
                    <label>
                      {t('panel.recuperacion')}
                      <input
                        key="recuperacion"
                        name="recuperacion"
                        ref={campo}
                        autoComplete="off"
                        required
                      />
                    </label>
                  ) : (
                    <label>
                      {t('panel.codigo')}
                      <input
                        key="codigo"
                        name="codigo"
                        ref={campo}
                        inputMode="numeric"
                        pattern="[0-9]{6}"
                        maxLength={6}
                        autoComplete="one-time-code"
                        required
                      />
                    </label>
                  )}
                </>
              )}
              <button disabled={ocupado} type="submit">
                {t(paso === 'cuenta' ? 'panel.continuar' : 'panel.entrar')}
              </button>
              {paso === 'codigo' && (
                <button
                  disabled={ocupado}
                  type="button"
                  className="secundario"
                  onClick={() => {
                    avisar(undefined);
                    cambiarPaso('recuperacion');
                  }}
                >
                  {t('panel.recuperar')}
                </button>
              )}
              {paso !== 'cuenta' && (
                <button disabled={ocupado} type="button" className="secundario" onClick={volver}>
                  {t('panel.volver')}
                </button>
              )}
            </form>
          </>
        )}
        {ocupado && <p role="status">{t('panel.espera')}</p>}
        {error && <p role="alert">{t(`errores.panel.${error}`)}</p>}
      </main>
    </div>
  );
}
