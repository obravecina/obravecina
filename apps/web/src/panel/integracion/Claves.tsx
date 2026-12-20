import { useEffect, useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { AlcanceClaveWeb, ClaveApiWeb } from '../tipos.js';

/**
 * 008 US1 (FR-021, FR-022, FR-025): claves de la API en el panel, solo administración. La clave en
 * claro se muestra una vez, al crearla o rotarla; la lista solo trae el prefijo.
 */

const RUTA = '/api/v1/panel/integracion/claves';
type TextoAlcance =
  'panel.integracion.claves.alcanceObras' | 'panel.integracion.claves.alcanceWebhooks';

const ALCANCES: readonly { valor: AlcanceClaveWeb; texto: TextoAlcance }[] = [
  { valor: 'obras:escribir', texto: 'panel.integracion.claves.alcanceObras' },
  { valor: 'webhooks:suscribir', texto: 'panel.integracion.claves.alcanceWebhooks' },
];
const TEXTO_ALCANCE: Record<AlcanceClaveWeb, TextoAlcance> = {
  'obras:escribir': 'panel.integracion.claves.alcanceObras',
  'webhooks:suscribir': 'panel.integracion.claves.alcanceWebhooks',
};

type Pendiente = { readonly id: string; readonly accion: 'rotar' | 'revocar' };
type ErrorClaves = 'conexion' | 'prohibido' | 'pedido_invalido' | 'no_encontrado';

function codigoDeError(estado: number): ErrorClaves {
  if (estado === 403) return 'prohibido';
  if (estado === 404) return 'no_encontrado';
  if (estado === 422) return 'pedido_invalido';
  return 'conexion';
}

export function Claves() {
  const { t, i18n } = useTranslation();
  const idDialogo = useId();
  const idConfirmar = useId();
  const [lista, setLista] = useState<readonly ClaveApiWeb[]>();
  const [errorCarga, setErrorCarga] = useState<ErrorClaves>();
  const [errorAccion, setErrorAccion] = useState<ErrorClaves>();
  const [aviso, setAviso] = useState<string>();
  const [ocupado, setOcupado] = useState(false);
  const [pendiente, setPendiente] = useState<Pendiente>();
  const [entregada, setEntregada] = useState<ClaveApiWeb>();
  const [copiada, setCopiada] = useState<'si' | 'no'>();

  const [nombre, setNombre] = useState('');
  const [alcances, setAlcances] = useState<readonly AlcanceClaveWeb[]>(['obras:escribir']);

  useEffect(() => {
    const control = new AbortController();
    void (async () => {
      try {
        const r = await fetch(RUTA, { signal: control.signal, cache: 'no-store' });
        if (!r.ok) {
          setErrorCarga(codigoDeError(r.status));
          return;
        }
        setLista((await r.json()) as ClaveApiWeb[]);
      } catch {
        if (!control.signal.aborted) setErrorCarga('conexion');
      }
    })();
    return () => control.abort();
  }, []);

  // La lista guarda la clave nunca: solo lo que el servidor devuelve al listar.
  const quitarClave = (k: ClaveApiWeb): ClaveApiWeb => {
    const resto = { ...k };
    delete (resto as { clave?: string }).clave;
    return resto;
  };

  async function recargar() {
    const r = await fetch(RUTA, { cache: 'no-store' });
    if (r.ok) setLista((await r.json()) as ClaveApiWeb[]);
  }

  function alternarAlcance(a: AlcanceClaveWeb) {
    setAlcances((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));
  }

  async function crear(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (ocupado || alcances.length === 0) return;
    setOcupado(true);
    setAviso(undefined);
    setErrorAccion(undefined);
    try {
      const r = await fetch(RUTA, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ nombre: nombre.trim(), alcances }),
      });
      if (!r.ok) {
        setErrorAccion(codigoDeError(r.status));
        return;
      }
      const creada = (await r.json()) as ClaveApiWeb;
      setLista((prev) => [...(prev ?? []), quitarClave(creada)]);
      setEntregada(creada);
      setCopiada(undefined);
      setNombre('');
      setAviso(t('panel.integracion.claves.creada'));
    } catch {
      setErrorAccion('conexion');
    } finally {
      setOcupado(false);
    }
  }

  async function confirmar() {
    if (!pendiente || ocupado) return;
    const { id, accion } = pendiente;
    setOcupado(true);
    setAviso(undefined);
    setErrorAccion(undefined);
    try {
      const r = await fetch(`${RUTA}/${encodeURIComponent(id)}/${accion}`, { method: 'POST' });
      if (!r.ok) {
        setErrorAccion(codigoDeError(r.status));
        return;
      }
      if (accion === 'rotar') {
        const nueva = (await r.json()) as ClaveApiWeb;
        setEntregada(nueva);
        setCopiada(undefined);
        setAviso(t('panel.integracion.claves.rotada'));
      } else {
        setAviso(t('panel.integracion.claves.revocada'));
      }
      await recargar();
    } catch {
      setErrorAccion('conexion');
    } finally {
      setPendiente(undefined);
      setOcupado(false);
    }
  }

  async function copiar(clave: string) {
    try {
      await navigator.clipboard.writeText(clave);
      setCopiada('si');
    } catch {
      setCopiada('no');
    }
  }

  const fecha = (iso: string | null) =>
    iso ? new Date(iso).toLocaleString(i18n.language) : t('panel.integracion.claves.nuncaUsada');
  const nombreDe = (id: string) => lista?.find((k) => k.id === id)?.nombre ?? '';

  if (errorCarga === 'prohibido') return <p>{t('panel.noDisponible')}</p>;

  return (
    <section className="panel-cola">
      <h1>{t('panel.integracion.claves.titulo')}</h1>
      <p className="panel-demo-nota">{t('panel.integracion.claves.nota')}</p>

      <form className="panel-filtros" onSubmit={(e) => void crear(e)}>
        <h2>{t('panel.integracion.claves.nuevaTitulo')}</h2>
        <label>
          {t('panel.integracion.claves.nombre')}
          <input
            type="text"
            required
            maxLength={80}
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
          />
        </label>
        <fieldset>
          <legend>{t('panel.integracion.claves.alcances')}</legend>
          {ALCANCES.map((a) => (
            <label key={a.valor}>
              <input
                type="checkbox"
                checked={alcances.includes(a.valor)}
                onChange={() => alternarAlcance(a.valor)}
              />
              {t(a.texto)}
            </label>
          ))}
        </fieldset>
        <div className="panel-acciones-fila">
          <button type="submit" disabled={ocupado || alcances.length === 0}>
            {t('panel.integracion.claves.crear')}
          </button>
        </div>
      </form>

      {aviso && <p role="status">{aviso}</p>}
      {errorAccion && <p role="alert">{t(`errores.panel.${errorAccion}`)}</p>}

      {entregada?.clave && (
        <div role="dialog" aria-modal={true} aria-labelledby={idDialogo}>
          <h2 id={idDialogo}>{t('panel.integracion.claves.dialogoTitulo')}</h2>
          <p role="note">{t('panel.integracion.claves.avisoUnaVez')}</p>
          <p>
            <code data-testid="clave-nueva">{entregada.clave}</code>
          </p>
          <div className="panel-acciones-fila">
            <button type="button" onClick={() => void copiar(entregada.clave as string)}>
              {t('panel.integracion.claves.copiar')}
            </button>
            <button
              type="button"
              className="secundario"
              onClick={() => {
                setEntregada(undefined);
                setCopiada(undefined);
              }}
            >
              {t('panel.integracion.claves.cerrarDialogo')}
            </button>
          </div>
          {copiada === 'si' && <p role="status">{t('panel.integracion.claves.copiada')}</p>}
          {copiada === 'no' && <p role="alert">{t('panel.integracion.claves.sinCopiar')}</p>}
        </div>
      )}

      {pendiente && (
        <div role="alertdialog" aria-modal={true} aria-labelledby={idConfirmar}>
          <p id={idConfirmar}>
            {t(
              pendiente.accion === 'rotar'
                ? 'panel.integracion.claves.confirmarRotar'
                : 'panel.integracion.claves.confirmarRevocar',
              { nombre: nombreDe(pendiente.id) },
            )}
          </p>
          <div className="panel-acciones-fila">
            <button type="button" disabled={ocupado} onClick={() => void confirmar()}>
              {t('panel.integracion.claves.confirmar')}
            </button>
            <button type="button" className="secundario" onClick={() => setPendiente(undefined)}>
              {t('panel.integracion.claves.cancelar')}
            </button>
          </div>
        </div>
      )}

      {errorCarga ? (
        <p role="alert">{t(`errores.panel.${errorCarga}`)}</p>
      ) : !lista ? (
        <p role="status">{t('panel.cargando')}</p>
      ) : lista.length === 0 ? (
        <p>{t('panel.integracion.claves.vacia')}</p>
      ) : (
        <ul className="panel-cola-lista">
          {lista.map((k) => (
            <li key={k.id} className="panel-foto-tarjeta panel-tarjeta-simple">
              <h2>{k.nombre}</h2>
              <p className="panel-demo-nota">
                {t('panel.integracion.claves.prefijo')}: <code>{k.prefijo}</code>
              </p>
              <ul className="panel-insignias">
                {k.alcances.map((a) => (
                  <li key={a} className="panel-insignia">
                    {t(TEXTO_ALCANCE[a])}
                  </li>
                ))}
                <li
                  className={
                    k.estado === 'revocada'
                      ? 'panel-insignia panel-insignia-alerta'
                      : 'panel-insignia'
                  }
                >
                  {t(
                    k.estado === 'activa'
                      ? 'panel.integracion.claves.estadoActiva'
                      : 'panel.integracion.claves.estadoRevocada',
                  )}
                </li>
              </ul>
              <p className="panel-demo-nota">
                {t('panel.integracion.claves.ultimoUso')}: {fecha(k.ultimoUsoEn)}
              </p>
              {k.estado === 'activa' && (
                <div className="panel-acciones-fila">
                  <button
                    type="button"
                    className="secundario"
                    disabled={ocupado}
                    onClick={() => setPendiente({ id: k.id, accion: 'rotar' })}
                  >
                    {t('panel.integracion.claves.rotar')}
                  </button>
                  <button
                    type="button"
                    className="secundario"
                    disabled={ocupado}
                    onClick={() => setPendiente({ id: k.id, accion: 'revocar' })}
                  >
                    {t('panel.integracion.claves.revocar')}
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
