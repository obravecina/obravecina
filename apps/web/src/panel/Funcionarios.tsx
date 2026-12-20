import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ROLES_PANEL, type RolPanel } from '@obravecina/domain';
import type { ErrorPanelWeb, FuncionarioWeb } from './tipos.js';
import { Insignia } from '../componentes/ui/Insignia.js';

const CODIGOS_CONOCIDOS = new Set<ErrorPanelWeb>([
  'prohibido',
  'rol_invalido',
  'ya_existe',
  'dado_de_baja',
  'pedido_invalido',
  'no_encontrado',
]);

async function leerCodigoError(r: Response): Promise<ErrorPanelWeb> {
  try {
    const cuerpo = (await r.json()) as { codigo?: string };
    if (cuerpo.codigo && CODIGOS_CONOCIDOS.has(cuerpo.codigo as ErrorPanelWeb)) {
      return cuerpo.codigo as ErrorPanelWeb;
    }
  } catch {
    // Respuesta sin cuerpo JSON.
  }
  return r.status === 403 ? 'prohibido' : 'conexion';
}

/** T040 (US7): gestión de funcionarios (FR-002, FR-017, FR-018, FR-023). No accesible en demo. */
export function Funcionarios({ actualId }: { readonly actualId?: string | undefined }) {
  const { t } = useTranslation();
  const [lista, setLista] = useState<readonly FuncionarioWeb[]>();
  const [errorCarga, setErrorCarga] = useState<'conexion' | 'prohibido'>();
  const [aviso, setAviso] = useState<string>();
  const [errorAccion, setErrorAccion] = useState<ErrorPanelWeb>();
  const [ocupadoId, setOcupadoId] = useState<string>();
  const [invitando, setInvitando] = useState(false);

  const [correo, setCorreo] = useState('');
  const [nombre, setNombre] = useState('');
  const [rolNuevo, setRolNuevo] = useState<RolPanel>('lectura');

  useEffect(() => {
    const control = new AbortController();
    void (async () => {
      try {
        const r = await fetch('/api/v1/panel/funcionarios', {
          signal: control.signal,
          cache: 'no-store',
        });
        if (r.status === 403) {
          setErrorCarga('prohibido');
          return;
        }
        if (!r.ok) {
          setErrorCarga('conexion');
          return;
        }
        setLista((await r.json()) as FuncionarioWeb[]);
      } catch {
        if (!control.signal.aborted) setErrorCarga('conexion');
      }
    })();
    return () => control.abort();
  }, []);

  async function invitar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (invitando) return;
    setInvitando(true);
    setAviso(undefined);
    setErrorAccion(undefined);
    try {
      const r = await fetch('/api/v1/panel/funcionarios', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ correo: correo.trim(), nombre: nombre.trim(), rol: rolNuevo }),
      });
      if (!r.ok) {
        setErrorAccion(await leerCodigoError(r));
        return;
      }
      const creado = (await r.json()) as FuncionarioWeb;
      setLista((prev) => (prev ? [...prev, creado] : [creado]));
      setCorreo('');
      setNombre('');
      setRolNuevo('lectura');
      setAviso(t('panel.funcionariosVista.invitado', { correo: creado.correo }));
    } catch {
      setErrorAccion('conexion');
    } finally {
      setInvitando(false);
    }
  }

  async function cambiarRol(id: string, rol: RolPanel) {
    if (ocupadoId) return;
    setOcupadoId(id);
    setAviso(undefined);
    setErrorAccion(undefined);
    try {
      const r = await fetch(`/api/v1/panel/funcionarios/${encodeURIComponent(id)}/rol`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ rol }),
      });
      if (!r.ok) {
        setErrorAccion(await leerCodigoError(r));
        return;
      }
      setLista((prev) => prev?.map((f) => (f.id === id ? { ...f, rol } : f)));
      setAviso(t('panel.funcionariosVista.rolActualizado'));
    } catch {
      setErrorAccion('conexion');
    } finally {
      setOcupadoId(undefined);
    }
  }

  async function reiniciarFactor(id: string) {
    if (ocupadoId) return;
    setOcupadoId(id);
    setAviso(undefined);
    setErrorAccion(undefined);
    try {
      const r = await fetch(
        `/api/v1/panel/funcionarios/${encodeURIComponent(id)}/reiniciar-segundo-factor`,
        { method: 'POST' },
      );
      if (!r.ok) {
        setErrorAccion(await leerCodigoError(r));
        return;
      }
      setAviso(t('panel.funcionariosVista.factorReiniciado'));
    } catch {
      setErrorAccion('conexion');
    } finally {
      setOcupadoId(undefined);
    }
  }

  async function darDeBaja(id: string) {
    if (ocupadoId) return;
    setOcupadoId(id);
    setAviso(undefined);
    setErrorAccion(undefined);
    try {
      const r = await fetch(`/api/v1/panel/funcionarios/${encodeURIComponent(id)}/baja`, {
        method: 'POST',
      });
      if (!r.ok) {
        setErrorAccion(await leerCodigoError(r));
        return;
      }
      setLista((prev) => prev?.map((f) => (f.id === id ? { ...f, estado: 'de_baja' } : f)));
      setAviso(t('panel.funcionariosVista.bajaAplicada'));
    } catch {
      setErrorAccion('conexion');
    } finally {
      setOcupadoId(undefined);
    }
  }

  if (errorCarga === 'prohibido') {
    return <p>{t('panel.noDisponible')}</p>;
  }

  return (
    <section className="panel-cola">
      <h1>{t('panel.funcionariosVista.titulo')}</h1>
      <p className="panel-demo-nota">{t('panel.funcionariosVista.nota')}</p>

      <form className="panel-filtros" onSubmit={(e) => void invitar(e)}>
        <h2>{t('panel.funcionariosVista.invitarTitulo')}</h2>
        <label>
          {t('panel.correo')}
          <input type="email" required value={correo} onChange={(e) => setCorreo(e.target.value)} />
        </label>
        <label>
          {t('panel.funcionariosVista.nombre')}
          <input
            type="text"
            required
            maxLength={120}
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
          />
        </label>
        <label>
          {t('panel.funcionariosVista.rol')}
          <select value={rolNuevo} onChange={(e) => setRolNuevo(e.target.value as RolPanel)}>
            {ROLES_PANEL.map((r) => (
              <option key={r} value={r}>
                {t(`panel.roles.${r}`)}
              </option>
            ))}
          </select>
        </label>
        <div className="panel-acciones-fila">
          <button type="submit" disabled={invitando}>
            {t('panel.funcionariosVista.invitar')}
          </button>
        </div>
      </form>

      {aviso && <p role="status">{aviso}</p>}
      {errorAccion && <p role="alert">{t(`errores.panel.${errorAccion}`)}</p>}

      {errorCarga === 'conexion' ? (
        <p role="alert">{t('errores.panel.conexion')}</p>
      ) : !lista ? (
        <p role="status">{t('panel.cargando')}</p>
      ) : lista.length === 0 ? (
        <p>{t('panel.funcionariosVista.vacia')}</p>
      ) : (
        <ul className="panel-cola-lista">
          {lista.map((f) => {
            const esPropio = actualId !== undefined && f.id === actualId;
            const editable = !f.cuentaDemo && !esPropio && f.estado !== 'de_baja';
            const ocupado = ocupadoId === f.id;
            return (
              <li key={f.id} className="panel-foto-tarjeta panel-tarjeta-simple">
                <h2>{f.nombre}</h2>
                <p className="panel-demo-nota">{f.correo}</p>
                <ul className="panel-insignias">
                  <li>
                    <Insignia>{t(`panel.roles.${f.rol}`)}</Insignia>
                  </li>
                  <li>
                    <Insignia tono={f.estado === 'de_baja' ? 'alerta' : 'neutra'}>
                      {t(`panel.estadosFuncionario.${f.estado}`)}
                    </Insignia>
                  </li>
                  {esPropio && (
                    <li>
                      <Insignia>{t('panel.funcionariosVista.tuCuenta')}</Insignia>
                    </li>
                  )}
                  {f.cuentaDemo && (
                    <li>
                      <Insignia>{t('panel.funcionariosVista.cuentaDemo')}</Insignia>
                    </li>
                  )}
                </ul>
                {editable && (
                  <div className="panel-acciones-fila panel-funcionario-controles">
                    <label>
                      {t('panel.funcionariosVista.cambiarRol')}
                      <select
                        value={f.rol}
                        disabled={ocupado}
                        onChange={(e) => void cambiarRol(f.id, e.target.value as RolPanel)}
                      >
                        {ROLES_PANEL.map((r) => (
                          <option key={r} value={r}>
                            {t(`panel.roles.${r}`)}
                          </option>
                        ))}
                      </select>
                    </label>
                    {f.estado === 'activo' && (
                      <button
                        type="button"
                        className="secundario"
                        disabled={ocupado}
                        onClick={() => void reiniciarFactor(f.id)}
                      >
                        {t('panel.funcionariosVista.reiniciarFactor')}
                      </button>
                    )}
                    <button
                      type="button"
                      className="secundario"
                      disabled={ocupado}
                      onClick={() => void darDeBaja(f.id)}
                    >
                      {t('panel.funcionariosVista.darDeBaja')}
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
