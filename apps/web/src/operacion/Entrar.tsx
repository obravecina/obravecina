import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { AltaTotp } from '../componentes/AltaTotp.js';
import type { ErrorOperacion, SesionOperadorWeb } from './tipos.js';
import '../panel/entrar.css';

const api = '/api/v1/operacion/sesion';
type Paso = 'cuenta' | 'configurar' | 'codigo' | 'codigos';

export interface PropsEntrarOperacion {
  readonly onSesion: (sesion: SesionOperadorWeb) => void;
}

/** Correo y clave del enlace de primer ingreso: van en el `#`, que el navegador no envía. */
function datosDelEnlace(): { correo: string; clave: string } {
  const p = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  return { correo: p.get('correo') ?? '', clave: p.get('clave') ?? '' };
}

/**
 * Ingreso a `/operacion` (FR-001). Contraseña; en el primer ingreso, el secreto TOTP y el código;
 * y los códigos de recuperación, que hay que guardar antes de ver el panel.
 */
export function Entrar({ onSesion }: PropsEntrarOperacion) {
  const { t } = useTranslation();
  const [inicial] = useState(datosDelEnlace);
  const [paso, cambiarPaso] = useState<Paso>('cuenta');
  const [secreto, guardarSecreto] = useState('');
  const [correo, guardarCorreo] = useState('');
  const [sesion, guardarSesion] = useState<SesionOperadorWeb>();
  const [guardados, marcarGuardados] = useState(false);
  const [error, avisar] = useState<ErrorOperacion>();
  const [ocupado, esperar] = useState(false);
  const campo = useRef<HTMLInputElement>(null);

  useEffect(() => {
    // La clave temporal no se queda en la barra de direcciones ni en el historial.
    if (window.location.hash)
      window.history.replaceState(window.history.state, '', window.location.pathname);
  }, []);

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
    if (paso === 'codigos') return;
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
      const nueva = (await r.json()) as SesionOperadorWeb;
      if (nueva.codigos?.length) {
        guardarSesion(nueva);
        cambiarPaso('codigos');
        return;
      }
      onSesion(nueva);
    } catch {
      avisar('conexion');
    } finally {
      esperar(false);
    }
  }

  return (
    <>
      <h1>{t('operacion.entrar.titulo')}</h1>
      <aside role="note">
        <p>{t('operacion.entrar.aviso')}</p>
      </aside>
      <form aria-label={t('operacion.entrar.titulo')} onSubmit={(e) => void enviar(e)}>
        <div hidden={paso !== 'cuenta'}>
          <label>
            {t('operacion.entrar.correo')}
            <input
              name="correo"
              type="email"
              autoComplete="username"
              defaultValue={inicial.correo}
              required
            />
          </label>
          <label>
            {t('operacion.entrar.contrasena')}
            <input
              name="contrasena"
              type="password"
              autoComplete="current-password"
              defaultValue={inicial.clave}
              required
            />
          </label>
        </div>
        {(paso === 'configurar' || paso === 'codigo') && (
          <>
            {paso === 'configurar' ? (
              <AltaTotp correo={correo} secreto={secreto} />
            ) : (
              <p>{t('operacion.entrar.verificar')}</p>
            )}
            <label>
              {t('operacion.entrar.codigo')}
              <input
                name="codigo"
                ref={campo}
                inputMode="numeric"
                pattern="[0-9]{6}"
                maxLength={6}
                autoComplete="one-time-code"
                required
              />
            </label>
          </>
        )}
        {paso === 'codigos' && sesion?.codigos && (
          <section aria-label={t('operacion.entrar.codigosTitulo')}>
            <h2>{t('operacion.entrar.codigosTitulo')}</h2>
            <p>{t('operacion.entrar.codigosAviso')}</p>
            <ul>
              {sesion.codigos.map((c) => (
                <li key={c}>
                  <code>{c}</code>
                </li>
              ))}
            </ul>
            <label>
              <input
                type="checkbox"
                checked={guardados}
                onChange={(e) => marcarGuardados(e.target.checked)}
              />
              {t('operacion.entrar.codigosGuardados')}
            </label>
            <button
              type="button"
              disabled={!guardados}
              onClick={() => {
                const { operadorId, nombre, venceEn, avisos } = sesion;
                onSesion({ operadorId, nombre, venceEn, avisos });
              }}
            >
              {t('operacion.entrar.seguir')}
            </button>
          </section>
        )}
        {paso !== 'codigos' && (
          <button disabled={ocupado} type="submit">
            {t(paso === 'cuenta' ? 'operacion.entrar.continuar' : 'operacion.entrar.entrar')}
          </button>
        )}
        {(paso === 'configurar' || paso === 'codigo') && (
          <button disabled={ocupado} type="button" className="secundario" onClick={volver}>
            {t('operacion.entrar.volver')}
          </button>
        )}
      </form>
      {ocupado && <p role="status">{t('operacion.entrar.espera')}</p>}
      {error && <p role="alert">{t(`operacion.errores.${error}`)}</p>}
    </>
  );
}
