import { useCallback, useEffect, useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Enlace } from '../componentes/Enlace.js';
import {
  FORMA_CORREO,
  codigoDeError,
  type ErrorOperacion,
  type MunicipalidadWeb,
} from './tipos.js';

const api = '/api/v1/operacion/municipalidades';

/** `/operacion/municipalidades`: lista y alta (FR-003). La marca de demostración solo se elige aquí. */
export function Municipalidades() {
  const { t } = useTranslation();
  const [lista, setLista] = useState<readonly MunicipalidadWeb[]>();
  const [error, setError] = useState<ErrorOperacion>();
  const [ocupado, setOcupado] = useState(false);
  const [nombre, setNombre] = useState('');
  const [pais, setPais] = useState('pe');
  const [demostracion, setDemostracion] = useState(false);
  const [fallo, setFallo] = useState<'nombre' | 'pais'>();
  const idNombre = useId();
  const idPais = useId();
  const idExplicacion = useId();

  const cargar = useCallback(async (señal?: AbortSignal) => {
    try {
      const r = await fetch(api, { cache: 'no-store', ...(señal && { signal: señal }) });
      if (!r.ok) return setError(await codigoDeError(r));
      setLista((await r.json()) as MunicipalidadWeb[]);
    } catch {
      if (!señal?.aborted) setError('conexion');
    }
  }, []);

  useEffect(() => {
    const control = new AbortController();
    void cargar(control.signal);
    return () => control.abort();
  }, [cargar]);

  const hayDemostracion = lista?.some((m) => m.demostracion) ?? false;

  async function crear(evento: FormEvent) {
    evento.preventDefault();
    setError(undefined);
    const limpio = nombre.trim();
    const codigo = pais.trim().toLowerCase();
    if (limpio.length < 3 || limpio.length > 120) return setFallo('nombre');
    if (!/^[a-z]{2}$/.test(codigo)) return setFallo('pais');
    setFallo(undefined);
    setOcupado(true);
    try {
      const r = await fetch(api, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ nombre: limpio, pais: codigo, demostracion }),
      });
      if (!r.ok) return setError(await codigoDeError(r));
      setNombre('');
      setDemostracion(false);
      await cargar();
    } catch {
      setError('conexion');
    } finally {
      setOcupado(false);
    }
  }

  return (
    <section>
      <h1>{t('operacion.municipalidades.titulo')}</h1>
      {!lista ? (
        !error && <p role="status">{t('operacion.cargando')}</p>
      ) : lista.length === 0 ? (
        <p>{t('operacion.municipalidades.vacia')}</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th scope="col">{t('operacion.municipalidades.cabecera.nombre')}</th>
              <th scope="col">{t('operacion.municipalidades.cabecera.pais')}</th>
              <th scope="col">{t('operacion.municipalidades.cabecera.marca')}</th>
            </tr>
          </thead>
          <tbody>
            {lista.map((m) => (
              <tr key={m.id}>
                <td>
                  <Enlace href={`/operacion/municipalidades/${encodeURIComponent(m.id)}`}>
                    {m.nombre}
                  </Enlace>
                </td>
                <td>{m.pais}</td>
                <td>
                  {t(
                    m.demostracion
                      ? 'operacion.municipalidades.marca.demostracion'
                      : 'operacion.municipalidades.marca.normal',
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <form
        aria-label={t('operacion.municipalidades.crearTitulo')}
        noValidate
        onSubmit={(e) => void crear(e)}
      >
        <h2>{t('operacion.municipalidades.crearTitulo')}</h2>
        <label>
          {t('operacion.municipalidades.nombre')}
          <input
            name="nombre"
            autoComplete="off"
            maxLength={120}
            value={nombre}
            aria-invalid={fallo === 'nombre'}
            {...(fallo === 'nombre' && { 'aria-describedby': idNombre })}
            onChange={(e) => setNombre(e.target.value)}
          />
        </label>
        {fallo === 'nombre' && (
          <p id={idNombre} role="alert">
            {t('operacion.validacion.nombreMunicipalidad')}
          </p>
        )}
        <label>
          {t('operacion.municipalidades.pais')}
          <input
            name="pais"
            autoComplete="off"
            maxLength={2}
            value={pais}
            aria-invalid={fallo === 'pais'}
            {...(fallo === 'pais' && { 'aria-describedby': idPais })}
            onChange={(e) => setPais(e.target.value)}
          />
        </label>
        {fallo === 'pais' && (
          <p id={idPais} role="alert">
            {t('operacion.validacion.pais')}
          </p>
        )}
        <label>
          <input
            type="checkbox"
            name="demostracion"
            checked={demostracion && !hayDemostracion}
            disabled={hayDemostracion}
            {...(hayDemostracion && { 'aria-describedby': idExplicacion })}
            onChange={(e) => setDemostracion(e.target.checked)}
          />
          {t('operacion.municipalidades.demostracion')}
        </label>
        {hayDemostracion && (
          <p id={idExplicacion}>{t('operacion.errores.demostracion_existente')}</p>
        )}
        <button type="submit" disabled={ocupado}>
          {t('operacion.municipalidades.crear')}
        </button>
      </form>
      {error && <p role="alert">{t(`operacion.errores.${error}`)}</p>}
      <p>
        <Enlace href="/operacion">{t('operacion.operadores.volver')}</Enlace>
      </p>
    </section>
  );
}

/** Invita a la primera administradora de una municipalidad (US2-2). */
export function InvitarAdministradora({
  municipalidadId,
  alInvitar,
}: {
  readonly municipalidadId: string;
  readonly alInvitar: () => void;
}) {
  const { t } = useTranslation();
  const [correo, setCorreo] = useState('');
  const [nombre, setNombre] = useState('');
  const [invalidos, setInvalidos] = useState<readonly ('correo' | 'nombre')[]>([]);
  const [error, setError] = useState<ErrorOperacion>();
  const [invitada, setInvitada] = useState<string>();
  const [ocupado, setOcupado] = useState(false);
  const idCorreo = useId();
  const idNombre = useId();

  async function enviar(evento: FormEvent) {
    evento.preventDefault();
    setError(undefined);
    setInvitada(undefined);
    const c = correo.trim().toLowerCase();
    const n = nombre.trim();
    const fallos: ('correo' | 'nombre')[] = [];
    if (c.length > 254 || !FORMA_CORREO.test(c)) fallos.push('correo');
    if (n.length < 1 || n.length > 120) fallos.push('nombre');
    setInvalidos(fallos);
    if (fallos.length > 0) return;
    setOcupado(true);
    try {
      const r = await fetch(`${api}/${encodeURIComponent(municipalidadId)}/administradoras`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ correo: c, nombre: n }),
      });
      if (!r.ok) return setError(await codigoDeError(r));
      setInvitada(n);
      setCorreo('');
      setNombre('');
      alInvitar();
    } catch {
      setError('conexion');
    } finally {
      setOcupado(false);
    }
  }

  return (
    <form
      aria-label={t('operacion.ficha.invitarTitulo')}
      noValidate
      onSubmit={(e) => void enviar(e)}
    >
      <h2>{t('operacion.ficha.invitarTitulo')}</h2>
      <label>
        {t('operacion.operadores.correo')}
        <input
          type="email"
          name="correo"
          autoComplete="off"
          maxLength={254}
          value={correo}
          aria-invalid={invalidos.includes('correo')}
          {...(invalidos.includes('correo') && { 'aria-describedby': idCorreo })}
          onChange={(e) => setCorreo(e.target.value)}
        />
      </label>
      {invalidos.includes('correo') && (
        <p id={idCorreo} role="alert">
          {t('operacion.validacion.correo')}
        </p>
      )}
      <label>
        {t('operacion.operadores.nombre')}
        <input
          name="nombre"
          autoComplete="off"
          maxLength={120}
          value={nombre}
          aria-invalid={invalidos.includes('nombre')}
          {...(invalidos.includes('nombre') && { 'aria-describedby': idNombre })}
          onChange={(e) => setNombre(e.target.value)}
        />
      </label>
      {invalidos.includes('nombre') && (
        <p id={idNombre} role="alert">
          {t('operacion.validacion.nombre')}
        </p>
      )}
      <button type="submit" disabled={ocupado}>
        {t('operacion.operadores.invitar')}
      </button>
      {invitada && <p role="status">{t('operacion.ficha.invitada', { nombre: invitada })}</p>}
      {error && <p role="alert">{t(`operacion.errores.${error}`)}</p>}
    </form>
  );
}
