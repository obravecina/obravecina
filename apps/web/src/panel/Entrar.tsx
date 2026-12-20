import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { numeroVigente } from '@obravecina/domain';
import { AltaTotp } from '../componentes/AltaTotp.js';
import type { ErrorPanelWeb, SesionWeb } from './tipos.js';
import '../estilos/administracion.css';
import './entrar.css';

const api = '/api/v1/panel/sesion';
const apiDemo = '/api/v1/panel/sesion/demostracion';
type Paso = 'cuenta' | 'configurar' | 'codigo' | 'recuperacion';

export interface PropsEntrar {
  readonly ocupadoInicial?: boolean;
  readonly errorInicial?: ErrorPanelWeb | undefined;
  readonly onSesion: (sesion: SesionWeb) => void;
}

export function Entrar({ ocupadoInicial = false, errorInicial, onSesion }: PropsEntrar) {
  const { t } = useTranslation();
  const [paso, cambiarPaso] = useState<Paso>('cuenta');
  const [secreto, guardarSecreto] = useState('');
  const [correo, guardarCorreo] = useState('');
  const [error, avisar] = useState<ErrorPanelWeb | undefined>(errorInicial);
  const [ocupado, esperar] = useState(ocupadoInicial);
  const campo = useRef<HTMLInputElement>(null);

  useEffect(() => {
    esperar(ocupadoInicial);
  }, [ocupadoInicial]);

  useEffect(() => {
    if (errorInicial !== undefined) avisar(errorInicial);
  }, [errorInicial]);

  useEffect(() => {
    if (!ocupado) campo.current?.focus();
  }, [paso, ocupado]);

  function volver() {
    cambiarPaso('cuenta');
    guardarSecreto('');
    guardarCorreo('');
    avisar(undefined);
  }

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const datos = Object.fromEntries(new FormData(evento.currentTarget));
    if (typeof datos['correo'] === 'string') guardarCorreo(datos['correo']);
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
      onSesion((await r.json()) as SesionWeb);
      volver();
    } catch {
      avisar('conexion');
    } finally {
      esperar(false);
    }
  }

  async function entrarDemo() {
    esperar(true);
    avisar(undefined);
    try {
      const r = await fetch(apiDemo, { method: 'POST' });
      if (!r.ok) {
        avisar(r.status === 404 ? 'demo_no_disponible' : 'conexion');
        return;
      }
      onSesion((await r.json()) as SesionWeb);
    } catch {
      avisar('conexion');
    } finally {
      esperar(false);
    }
  }

  return (
    <>
      <h1>{t('panel.titulo')}</h1>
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
            <input name="contrasena" type="password" autoComplete="current-password" required />
          </label>
        </div>
        {paso !== 'cuenta' && (
          <>
            {paso === 'configurar' && <AltaTotp correo={correo} secreto={secreto} />}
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
      <div className="panel-demo-bloque">
        <button
          disabled={ocupado}
          type="button"
          className="secundario"
          onClick={() => void entrarDemo()}
        >
          {t('panel.entrarDemo')}
        </button>
        <p className="panel-demo-nota">
          {t('panel.demoAviso', { horas: numeroVigente('demo.reinicio_horas') })}
        </p>
      </div>
      {ocupado && <p role="status">{t('panel.espera')}</p>}
      {error && <p role="alert">{t(`errores.panel.${error}`)}</p>}
    </>
  );
}
