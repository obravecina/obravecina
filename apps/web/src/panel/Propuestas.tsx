import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  MOTIVOS_RECHAZO_PROPUESTA,
  numeroVigente,
  parametro,
  puedeCambiarMaximoPuntos,
  puedeDecidirPropuesta,
  type MotivoRechazoPropuesta,
  type RolPanel,
} from '@obravecina/domain';
import { Enlace } from '../componentes/Enlace.js';
import type { ColaPropuestasWeb, PropuestaColaWeb } from './tipos.js';

type Accion = 'aprobar' | 'ajustar' | 'fusionar' | 'rechazar';

/** Cola de puntos propuestos con las cuatro decisiones (005 US3; contracts/pantallas.md). */
export function Propuestas({ obraId, rol }: { readonly obraId: string; readonly rol: RolPanel }) {
  const { t } = useTranslation();
  const [cola, setCola] = useState<ColaPropuestasWeb>();
  const [error, setError] = useState<'noEncontrada' | 'conexion'>();
  const [mensaje, setMensaje] = useState<string>();
  const puedeDecidir = puedeDecidirPropuesta(rol);

  const cargar = useCallback(
    async (senal?: AbortSignal) => {
      try {
        const r = await fetch(`/api/v1/panel/obras/${encodeURIComponent(obraId)}/propuestas`, {
          ...(senal && { signal: senal }),
          cache: 'no-store',
        });
        if (r.status === 404) return setError('noEncontrada');
        if (!r.ok) return setError('conexion');
        setError(undefined);
        setCola((await r.json()) as ColaPropuestasWeb);
      } catch {
        if (!senal?.aborted) setError('conexion');
      }
    },
    [obraId],
  );

  useEffect(() => {
    const control = new AbortController();
    void cargar(control.signal);
    return () => control.abort();
  }, [cargar]);

  const alDecidir = (texto: string) => {
    setMensaje(texto);
    void cargar();
  };

  return (
    <section className="panel-cola">
      <p>
        <Enlace href={`/panel/obras/${encodeURIComponent(obraId)}`}>{t('panel.volverObra')}</Enlace>
      </p>
      <h1>{t('panel.propuestas.titulo')}</h1>
      {error === 'noEncontrada' ? (
        <p role="alert">{t('panel.obra.noEncontrada')}</p>
      ) : error === 'conexion' ? (
        <p role="alert">{t('errores.panel.conexion')}</p>
      ) : !cola ? (
        <p role="status">{t('panel.cargando')}</p>
      ) : (
        <>
          <p>
            {t('panel.propuestas.contador', {
              activos: cola.puntosActivos.length,
              maximo: cola.maximo,
            })}
          </p>
          {!puedeDecidir && <p>{t('panel.propuestas.soloLectura')}</p>}
          {mensaje && <p role="status">{mensaje}</p>}
          <PuntosDeObra
            obraId={obraId}
            cola={cola}
            puedeDecidir={puedeDecidir}
            puedeCambiarMaximo={puedeCambiarMaximoPuntos(rol)}
            alCambiar={alDecidir}
          />
          {cola.propuestas.length === 0 ? (
            <p>{t('panel.propuestas.vacia')}</p>
          ) : (
            <ul>
              {cola.propuestas.map((p) => (
                <FilaPropuesta
                  key={p.id}
                  propuesta={p}
                  cola={cola}
                  puedeDecidir={puedeDecidir}
                  alDecidir={alDecidir}
                />
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}

function FilaPropuesta({
  propuesta: p,
  cola,
  puedeDecidir,
  alDecidir,
}: {
  readonly propuesta: PropuestaColaWeb;
  readonly cola: ColaPropuestasWeb;
  readonly puedeDecidir: boolean;
  readonly alDecidir: (mensaje: string) => void;
}) {
  const { t } = useTranslation();
  const [accion, setAccion] = useState<Accion>();
  const [errorCodigo, setErrorCodigo] = useState<string>();
  const [ocupado, setOcupado] = useState(false);
  const [nombre, setNombre] = useState('');
  const [lat, setLat] = useState(String(p.lat));
  const [lng, setLng] = useState(String(p.lng));
  const [rumbo, setRumbo] = useState(String(p.rumbo));
  const [puntoId, setPuntoId] = useState(cola.puntosActivos[0]?.id ?? '');
  const [motivoRechazo, setMotivoRechazo] = useState<MotivoRechazoPropuesta>(
    esMotivo(p.motivoSugerido) ? p.motivoSugerido : MOTIVOS_RECHAZO_PROPUESTA[0],
  );
  const [nota, setNota] = useState('');
  const enMaximo = cola.puntosActivos.length >= cola.maximo;
  const maxNota = numeroVigente('panel.nota_rechazo_max_caracteres');
  const duplicadoPunto =
    p.duplicadoDe?.tipo === 'punto'
      ? cola.puntosActivos.find((x) => x.id === p.duplicadoDe?.id)
      : undefined;

  const enviar = async (
    ruta: 'aprobar' | 'fusionar' | 'rechazar',
    cuerpo: unknown,
    exito: 'aprobada' | 'ajustada' | 'fusionada' | 'rechazada',
  ) => {
    if (ocupado) return;
    setOcupado(true);
    setErrorCodigo(undefined);
    try {
      const r = await fetch(`/api/v1/panel/propuestas/${encodeURIComponent(p.id)}/${ruta}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(cuerpo),
      });
      if (!r.ok) {
        const data = (await r.json().catch(() => null)) as { codigo?: unknown } | null;
        const codigo = typeof data?.codigo === 'string' ? data.codigo : 'conexion';
        setErrorCodigo(codigo);
        if (codigo === 'ya_decidida') alDecidir(t('errores.panel.ya_decidida'));
        return;
      }
      alDecidir(t(`panel.propuestas.hecho.${exito}`));
    } catch {
      setErrorCodigo('conexion');
    } finally {
      setOcupado(false);
    }
  };

  const alAprobar = (e: FormEvent) => {
    e.preventDefault();
    const ajuste =
      accion === 'ajustar'
        ? { lat: Number(lat), lng: Number(lng), rumbo: Math.round(Number(rumbo)) }
        : undefined;
    void enviar(
      'aprobar',
      { nombrePublico: nombre, ...(ajuste && { ajuste }) },
      ajuste ? 'ajustada' : 'aprobada',
    );
  };
  const alFusionar = (e: FormEvent) => {
    e.preventDefault();
    void enviar('fusionar', { puntoId }, 'fusionada');
  };
  const alRechazar = (e: FormEvent) => {
    e.preventDefault();
    const limpia = nota.trim();
    void enviar(
      'rechazar',
      { motivo: motivoRechazo, ...(limpia && { nota: limpia }) },
      'rechazada',
    );
  };

  const clave = `errores.panel.${errorCodigo}` as 'errores.panel.conexion';
  return (
    <li>
      {p.fotoUrl ? (
        <img src={p.fotoUrl} alt={t('panel.propuestas.foto')} width={240} />
      ) : (
        <p>{t('panel.propuestas.sinFoto')}</p>
      )}
      <p>{t('panel.propuestas.motivoVecino', { motivo: p.motivo })}</p>
      <p>
        {p.dentroDeLaObra
          ? t('panel.propuestas.mapaDentro')
          : p.distanciaBordeM !== undefined
            ? t('panel.propuestas.mapaTexto', {
                metros: p.distanciaBordeM,
                rumbo: p.rumbo,
                origen: t(`panel.propuestas.origen.${p.rumboOrigen}`),
              })
            : null}
      </p>
      <ul aria-label={t('panel.propuestas.titulo')}>
        {p.duplicadoDe && (
          <li>
            <strong>{t('panel.propuestas.marcas.duplicado')}</strong>{' '}
            {p.duplicadoDe.tipo === 'punto'
              ? t('panel.propuestas.marcas.duplicadoPunto', {
                  nombre: duplicadoPunto?.nombrePublico ?? '',
                })
              : t('panel.propuestas.marcas.duplicadoPropuesta')}
          </li>
        )}
        {p.areaNoCumple && (
          <li>
            <strong>{t('panel.propuestas.marcas.areaNoCumple')}</strong>{' '}
            {p.areaNoCumple === 'dentro'
              ? t('panel.propuestas.marcas.areaDentro')
              : t('panel.propuestas.marcas.areaLejos')}
          </li>
        )}
        {p.atrasada && <li>{t('panel.propuestas.marcas.atrasada')}</li>}
        {p.porVencer && <li>{t('panel.propuestas.marcas.porVencer', { fecha: p.porVencer })}</li>}
        {p.fotoVencida && <li>{t('panel.propuestas.marcas.fotoVencida')}</li>}
      </ul>

      {puedeDecidir && !accion && (
        <p>
          <button type="button" disabled={enMaximo} onClick={() => setAccion('aprobar')}>
            {t('panel.propuestas.acciones.aprobar')}
          </button>{' '}
          <button type="button" disabled={enMaximo} onClick={() => setAccion('ajustar')}>
            {t('panel.propuestas.acciones.ajustar')}
          </button>{' '}
          <button type="button" onClick={() => setAccion('fusionar')}>
            {t('panel.propuestas.acciones.fusionar')}
          </button>{' '}
          <button type="button" onClick={() => setAccion('rechazar')}>
            {t('panel.propuestas.acciones.rechazar')}
          </button>
        </p>
      )}
      {puedeDecidir && enMaximo && !accion && <p>{t('panel.propuestas.acciones.maximo')}</p>}

      {(accion === 'aprobar' || accion === 'ajustar') && (
        <form onSubmit={alAprobar}>
          <label>
            {t('panel.propuestas.aprobarForm.nombre', {
              max: numeroVigente('punto.nombre_max_caracteres'),
            })}
            <input
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              maxLength={numeroVigente('punto.nombre_max_caracteres')}
              required
            />
          </label>
          {accion === 'ajustar' && (
            <fieldset>
              <p>{t('panel.propuestas.aprobarForm.ayudaAjuste')}</p>
              <label>
                {t('panel.propuestas.aprobarForm.lat')}
                <input
                  type="number"
                  step={0.000001}
                  value={lat}
                  onChange={(e) => setLat(e.target.value)}
                />
              </label>
              <label>
                {t('panel.propuestas.aprobarForm.lng')}
                <input
                  type="number"
                  step={0.000001}
                  value={lng}
                  onChange={(e) => setLng(e.target.value)}
                />
              </label>
              <label>
                {t('panel.propuestas.aprobarForm.rumbo')}
                <input
                  type="number"
                  min={0}
                  max={359}
                  value={rumbo}
                  onChange={(e) => setRumbo(e.target.value)}
                />
              </label>
            </fieldset>
          )}
          <button type="submit" disabled={ocupado}>
            {accion === 'ajustar'
              ? t('panel.propuestas.aprobarForm.confirmarAjuste')
              : t('panel.propuestas.aprobarForm.confirmar')}
          </button>{' '}
          <button type="button" onClick={() => setAccion(undefined)}>
            {t('panel.propuestas.acciones.cancelar')}
          </button>
        </form>
      )}

      {accion === 'fusionar' && (
        <form onSubmit={alFusionar}>
          {cola.puntosActivos.length === 0 ? (
            <p>{t('panel.propuestas.fusionarForm.sinPuntos')}</p>
          ) : (
            <label>
              {t('panel.propuestas.fusionarForm.punto')}
              <select value={puntoId} onChange={(e) => setPuntoId(e.target.value)}>
                {[...cola.puntosActivos]
                  // El parecido va primero (FR-023).
                  .sort(
                    (a, b) =>
                      Number(b.id === duplicadoPunto?.id) - Number(a.id === duplicadoPunto?.id),
                  )
                  .map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.nombrePublico} ({x.codigo})
                    </option>
                  ))}
              </select>
            </label>
          )}
          <button type="submit" disabled={ocupado || !puntoId}>
            {t('panel.propuestas.fusionarForm.confirmar')}
          </button>{' '}
          <button type="button" onClick={() => setAccion(undefined)}>
            {t('panel.propuestas.acciones.cancelar')}
          </button>
        </form>
      )}

      {accion === 'rechazar' && (
        <form onSubmit={alRechazar}>
          <label>
            {t('panel.propuestas.rechazarForm.motivo')}
            <select
              value={motivoRechazo}
              onChange={(e) => setMotivoRechazo(e.target.value as MotivoRechazoPropuesta)}
            >
              {MOTIVOS_RECHAZO_PROPUESTA.map((m) => (
                <option key={m} value={m}>
                  {t(`panel.propuestas.motivos.${m}`)}
                  {m === p.motivoSugerido
                    ? ` (${t('panel.propuestas.rechazarForm.sugerido')})`
                    : ''}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t('panel.propuestas.rechazarForm.nota', { max: maxNota })}
            <textarea value={nota} maxLength={maxNota} onChange={(e) => setNota(e.target.value)} />
          </label>
          <p>{t('panel.propuestas.rechazarForm.aviso')}</p>
          <button type="submit" disabled={ocupado}>
            {t('panel.propuestas.rechazarForm.confirmar')}
          </button>{' '}
          <button type="button" onClick={() => setAccion(undefined)}>
            {t('panel.propuestas.acciones.cancelar')}
          </button>
        </form>
      )}

      {errorCodigo && <p role="alert">{t(clave)}</p>}
    </li>
  );
}

function esMotivo(valor: string | undefined): valor is MotivoRechazoPropuesta {
  return (MOTIVOS_RECHAZO_PROPUESTA as readonly string[]).includes(valor ?? '');
}

/** Puntos de la obra con desactivar, reactivar y el máximo (005 US5; FR-012, FR-022, FR-026). */
function PuntosDeObra({
  obraId,
  cola,
  puedeDecidir,
  puedeCambiarMaximo,
  alCambiar,
}: {
  readonly obraId: string;
  readonly cola: ColaPropuestasWeb;
  readonly puedeDecidir: boolean;
  readonly puedeCambiarMaximo: boolean;
  readonly alCambiar: (mensaje: string) => void;
}) {
  const { t } = useTranslation();
  const [errorCodigo, setErrorCodigo] = useState<string>();
  const [valor, setValor] = useState(String(cola.maximo));
  const rango = parametro('obra.puntos_max_activos');
  const min = rango.tipo === 'texto' ? 0 : rango.min;
  const max = rango.tipo === 'texto' ? 0 : rango.max;

  const llamar = async (ruta: string, metodo: 'POST' | 'PUT', exito: string, cuerpo?: unknown) => {
    setErrorCodigo(undefined);
    try {
      const r = await fetch(`/api/v1/panel${ruta}`, {
        method: metodo,
        ...(cuerpo !== undefined && {
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(cuerpo),
        }),
      });
      if (!r.ok) {
        const data = (await r.json().catch(() => null)) as { codigo?: unknown } | null;
        setErrorCodigo(typeof data?.codigo === 'string' ? data.codigo : 'conexion');
        return;
      }
      alCambiar(exito);
    } catch {
      setErrorCodigo('conexion');
    }
  };

  const cambiarEstado = (id: string, accion: 'desactivar' | 'reactivar') =>
    llamar(
      `/puntos/${encodeURIComponent(id)}/${accion}`,
      'POST',
      t(
        accion === 'desactivar'
          ? 'panel.propuestas.puntos.desactivado'
          : 'panel.propuestas.puntos.reactivado',
      ),
    );

  const guardarMaximo = (e: FormEvent) => {
    e.preventDefault();
    void llamar(
      `/obras/${encodeURIComponent(obraId)}/puntos-max-activos`,
      'PUT',
      t('panel.propuestas.maximo.guardado', { valor }),
      { valor: Number(valor) },
    );
  };

  return (
    <section>
      <h2>{t('panel.propuestas.puntos.titulo')}</h2>
      <p>{t('panel.propuestas.puntos.aviso')}</p>
      <h3>{t('panel.propuestas.puntos.activos')}</h3>
      {cola.puntosActivos.length === 0 && <p>{t('panel.propuestas.puntos.ninguno')}</p>}
      <ul>
        {cola.puntosActivos.map((p) => (
          <li key={p.id}>
            {p.nombrePublico} ({p.codigo}){' '}
            {puedeDecidir && (
              <button type="button" onClick={() => void cambiarEstado(p.id, 'desactivar')}>
                {t('panel.propuestas.puntos.desactivar', { nombre: p.nombrePublico })}
              </button>
            )}
          </li>
        ))}
      </ul>
      <h3>{t('panel.propuestas.puntos.inactivos')}</h3>
      {(cola.puntosInactivos ?? []).length === 0 && <p>{t('panel.propuestas.puntos.ninguno')}</p>}
      <ul>
        {(cola.puntosInactivos ?? []).map((p) => (
          <li key={p.id}>
            {p.nombrePublico} ({p.codigo}){' '}
            {puedeDecidir && (
              <button
                type="button"
                disabled={cola.puntosActivos.length >= cola.maximo}
                onClick={() => void cambiarEstado(p.id, 'reactivar')}
              >
                {t('panel.propuestas.puntos.reactivar', { nombre: p.nombrePublico })}
              </button>
            )}
          </li>
        ))}
      </ul>
      <h3>{t('panel.propuestas.maximo.titulo')}</h3>
      {puedeCambiarMaximo ? (
        <form onSubmit={guardarMaximo}>
          <label>
            {t('panel.propuestas.maximo.etiqueta', {
              min,
              max,
              activos: cola.puntosActivos.length,
            })}
            <input
              type="number"
              min={Math.max(min, cola.puntosActivos.length)}
              max={max}
              value={valor}
              onChange={(e) => setValor(e.target.value)}
            />
          </label>{' '}
          <button type="submit">{t('panel.propuestas.maximo.guardar')}</button>
        </form>
      ) : (
        <p>{t('panel.propuestas.maximo.soloAdmin')}</p>
      )}
      {errorCodigo && (
        <p role="alert">{t(`errores.panel.${errorCodigo}` as 'errores.panel.conexion')}</p>
      )}
    </section>
  );
}
