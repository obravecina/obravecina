import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { puedeGestionarCanales, type RolPanel } from '@obravecina/domain';
import { Enlace } from '../componentes/Enlace.js';
import type { CanalConfigWeb, PalabrasClaveWeb } from './tipos.js';

const TIPOS = ['emergencia', 'denuncia', 'tema_sensible', 'general'] as const;
const IDIOMAS_PALABRA = ['es', 'en'] as const;
const TIPOS_PALABRA = ['sensible', 'peligro'] as const;
const ERRORES_CONOCIDOS = ['prohibido', 'pedido_invalido', 'palabra_del_dominio'];

const canalVacio = (): CanalConfigWeb => ({
  tipo: 'denuncia',
  tema: null,
  nombreEs: '',
  nombreEn: '',
  telefono: null,
  enlace: null,
  orden: 0,
  activo: true,
});

/**
 * `/panel/configuracion/preguntas` (006 US4; FR-019, FR-022, D-75). Solo administración. Los
 * canales oficiales por tipo y las palabras clave: la lista por defecto se ve en solo lectura y la
 * municipalidad solo agrega o retira las suyas. Cada cambio queda en la auditoría (lo hace el
 * servidor).
 */
export function ConfiguracionPreguntas({ rol }: { readonly rol: RolPanel }) {
  const { t } = useTranslation();
  const [canales, setCanales] = useState<readonly CanalConfigWeb[]>();
  const [palabras, setPalabras] = useState<PalabrasClaveWeb>();
  const [error, setError] = useState<string>();
  const [aviso, setAviso] = useState<string>();
  const [termino, setTermino] = useState('');
  const [idioma, setIdioma] = useState<'es' | 'en'>('es');
  const [tipo, setTipo] = useState<'sensible' | 'peligro'>('sensible');
  const permitido = puedeGestionarCanales(rol);

  const cargar = useCallback(async () => {
    try {
      const [rc, rp] = await Promise.all([
        fetch('/api/v1/panel/municipalidad/canales', { cache: 'no-store' }),
        fetch('/api/v1/panel/municipalidad/palabras-clave', { cache: 'no-store' }),
      ]);
      if (!rc.ok || !rp.ok) return setError('conexion');
      setCanales((await rc.json()) as CanalConfigWeb[]);
      setPalabras((await rp.json()) as PalabrasClaveWeb);
    } catch {
      setError('conexion');
    }
  }, []);

  useEffect(() => {
    if (permitido) void cargar();
  }, [permitido, cargar]);

  async function leerError(r: Response) {
    const p = (await r.json().catch(() => ({}))) as { codigo?: string };
    setError(p.codigo && ERRORES_CONOCIDOS.includes(p.codigo) ? p.codigo : 'conexion');
  }

  async function guardarCanales(e: FormEvent) {
    e.preventDefault();
    setError(undefined);
    setAviso(undefined);
    const r = await fetch('/api/v1/panel/municipalidad/canales', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(canales),
    });
    if (!r.ok) return leerError(r);
    setCanales((await r.json()) as CanalConfigWeb[]);
    setAviso(t('panel.casos.config.canales.guardado'));
  }

  async function agregarPalabra(e: FormEvent) {
    e.preventDefault();
    setError(undefined);
    setAviso(undefined);
    const r = await fetch('/api/v1/panel/municipalidad/palabras-clave', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ termino, idioma, tipo }),
    });
    if (!r.ok) return leerError(r);
    setTermino('');
    setAviso(t('panel.casos.config.palabras.agregada'));
    await cargar();
  }

  async function retirar(id: string) {
    setError(undefined);
    setAviso(undefined);
    const r = await fetch(`/api/v1/panel/municipalidad/palabras-clave/${id}/retirar`, {
      method: 'POST',
    });
    if (!r.ok) return leerError(r);
    setAviso(t('panel.casos.config.palabras.retirada'));
    await cargar();
  }

  function cambiar(i: number, cambios: Partial<CanalConfigWeb>) {
    setCanales((actual) => actual?.map((c, j) => (j === i ? { ...c, ...cambios } : c)));
  }

  if (!permitido) return <p>{t('panel.casos.config.soloAdministracion')}</p>;
  return (
    <section>
      <h1>{t('panel.casos.config.titulo')}</h1>
      {error === 'conexion' ? (
        <p role="alert">{t('errores.panel.conexion')}</p>
      ) : error ? (
        <p role="alert">
          {t(`panel.casos.errores.${error}` as 'panel.casos.errores.palabra_del_dominio')}
        </p>
      ) : null}
      {aviso && <p role="status">{aviso}</p>}
      {!canales || !palabras ? (
        <p role="status">{t('panel.cargando')}</p>
      ) : (
        <>
          <form onSubmit={(e) => void guardarCanales(e)}>
            <h2>{t('panel.casos.config.canales.titulo')}</h2>
            {canales.length === 0 && <p>{t('panel.casos.config.canales.vacio')}</p>}
            {canales.map((c, i) => (
              <fieldset key={c.id ?? `nuevo-${i}`}>
                <label>
                  {t(`panel.casos.config.canales.tipo.${c.tipo}`)}
                  <select
                    value={c.tipo}
                    onChange={(e) => cambiar(i, { tipo: e.target.value as CanalConfigWeb['tipo'] })}
                  >
                    {TIPOS.map((x) => (
                      <option key={x} value={x}>
                        {t(`panel.casos.config.canales.tipo.${x}`)}
                      </option>
                    ))}
                  </select>
                </label>{' '}
                <label>
                  {t('panel.casos.config.canales.nombreEs')}
                  <input
                    value={c.nombreEs}
                    onChange={(e) => cambiar(i, { nombreEs: e.target.value })}
                  />
                </label>{' '}
                <label>
                  {t('panel.casos.config.canales.nombreEn')}
                  <input
                    value={c.nombreEn}
                    onChange={(e) => cambiar(i, { nombreEn: e.target.value })}
                  />
                </label>{' '}
                <label>
                  {t('panel.casos.config.canales.telefono')}
                  <input
                    value={c.telefono ?? ''}
                    onChange={(e) => cambiar(i, { telefono: e.target.value || null })}
                  />
                </label>{' '}
                <label>
                  {t('panel.casos.config.canales.enlace')}
                  <input
                    value={c.enlace ?? ''}
                    onChange={(e) => cambiar(i, { enlace: e.target.value || null })}
                  />
                </label>{' '}
                <label>
                  <input
                    type="checkbox"
                    checked={c.activo}
                    onChange={(e) => cambiar(i, { activo: e.target.checked })}
                  />
                  {t('panel.casos.config.canales.activo')}
                </label>
              </fieldset>
            ))}
            <button type="button" onClick={() => setCanales([...canales, canalVacio()])}>
              {t('panel.casos.config.canales.agregar')}
            </button>{' '}
            <button type="submit">{t('panel.casos.config.canales.guardar')}</button>
          </form>

          <h2>{t('panel.casos.config.palabras.titulo')}</h2>
          <p>{t('panel.casos.config.palabras.soloAgregar')}</p>
          <h3>{t('panel.casos.config.palabras.defecto')}</h3>
          <ul aria-label={t('panel.casos.config.palabras.defecto')}>
            {palabras.porDefecto.map((p) => (
              <li key={`${p.idioma}-${p.termino}`}>
                {p.termino} ({t(`panel.casos.config.palabras.tipos.${p.tipo}`)})
              </li>
            ))}
          </ul>
          <h3>{t('panel.casos.config.palabras.agregadas')}</h3>
          {palabras.agregadas.length === 0 && <p>{t('panel.casos.config.palabras.ninguna')}</p>}
          <ul>
            {palabras.agregadas.map((p) => (
              <li key={p.id}>
                {p.termino} ({t(`panel.casos.config.palabras.tipos.${p.tipo}`)}){' '}
                <button type="button" onClick={() => void retirar(p.id)}>
                  {t('panel.casos.config.palabras.retirar', { termino: p.termino })}
                </button>
              </li>
            ))}
          </ul>
          <form onSubmit={(e) => void agregarPalabra(e)}>
            <label>
              {t('panel.casos.config.palabras.termino')}
              <input value={termino} onChange={(e) => setTermino(e.target.value)} maxLength={60} />
            </label>{' '}
            <label>
              {t('panel.casos.config.palabras.idioma')}
              <select value={idioma} onChange={(e) => setIdioma(e.target.value as 'es' | 'en')}>
                {IDIOMAS_PALABRA.map((x) => (
                  <option key={x} value={x}>
                    {t(`panel.casos.config.palabras.idiomas.${x}`)}
                  </option>
                ))}
              </select>
            </label>{' '}
            <label>
              {t('panel.casos.config.palabras.tipo')}
              <select
                value={tipo}
                onChange={(e) => setTipo(e.target.value as 'sensible' | 'peligro')}
              >
                {TIPOS_PALABRA.map((x) => (
                  <option key={x} value={x}>
                    {t(`panel.casos.config.palabras.tipos.${x}`)}
                  </option>
                ))}
              </select>
            </label>{' '}
            <button type="submit" disabled={termino.trim().length < 2}>
              {t('panel.casos.config.palabras.agregar')}
            </button>
          </form>
        </>
      )}
      <p>
        <Enlace href="/panel">{t('panel.obras')}</Enlace>
      </p>
    </section>
  );
}
