import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  MOTIVOS_RECHAZO,
  numeroVigente,
  puedeModerar,
  type MotivoRechazo,
  type RolPanel,
} from '@obravecina/domain';
import { Enlace } from '../componentes/Enlace.js';
import type { CapturaAprobadaWeb, FotoColaWeb } from './tipos.js';
import { Insignia } from '../componentes/ui/Insignia.js';

const TONO_ALERTA = 'alerta';

interface ZonaExtra {
  readonly x: number;
  readonly y: number;
  readonly ancho: number;
  readonly alto: number;
}

const CODIGOS_ERROR = [
  'prohibido',
  'ya_moderado',
  'motivo_invalido',
  'nota_muy_larga',
  'error_borrado',
  'error_difuminado',
  'archivo_no_encontrado',
  'conexion',
] as const;

type CodigoErrorFoto = (typeof CODIGOS_ERROR)[number];

function formatearFecha(iso: string, idioma: string): string {
  const fecha = new Date(iso);
  if (Number.isNaN(fecha.getTime())) return iso;
  return new Intl.DateTimeFormat(idioma.startsWith('es') ? 'es-PE' : 'en', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(fecha);
}

function esCampoTexto(objetivo: EventTarget | null): boolean {
  if (!(objetivo instanceof HTMLElement)) return false;
  const tag = objetivo.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || objetivo.isContentEditable;
}

function codigoErrorDe(codigo: unknown): CodigoErrorFoto {
  return typeof codigo === 'string' && (CODIGOS_ERROR as readonly string[]).includes(codigo)
    ? (codigo as CodigoErrorFoto)
    : 'conexion';
}

function TarjetaFoto({
  foto,
  puedeActuar,
  onResuelta,
}: {
  readonly foto: FotoColaWeb;
  readonly puedeActuar: boolean;
  readonly onResuelta: (id: string, mensaje: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const [ocupado, setOcupado] = useState(false);
  const [errorCodigo, setErrorCodigo] = useState<CodigoErrorFoto>();
  const [rechazando, setRechazando] = useState(false);
  const [motivo, setMotivo] = useState<MotivoRechazo>(MOTIVOS_RECHAZO[0]);
  const [nota, setNota] = useState('');
  const [editandoZonas, setEditandoZonas] = useState(false);
  const [zonas, setZonas] = useState<ZonaExtra[]>([]);
  const [sinImagen, setSinImagen] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);
  const inicioRef = useRef<{ x: number; y: number } | null>(null);
  const maxNota = numeroVigente('panel.nota_rechazo_max_caracteres');
  const punto = foto.puntoNombre ?? foto.puntoId;

  async function aprobar() {
    if (!puedeActuar || ocupado) return;
    setOcupado(true);
    setErrorCodigo(undefined);
    try {
      const cuerpo = zonas.length > 0 ? JSON.stringify({ zonasExtra: zonas }) : undefined;
      const r = await fetch(`/api/v1/panel/fotos/${encodeURIComponent(foto.id)}/aprobar`, {
        method: 'POST',
        ...(cuerpo && { headers: { 'content-type': 'application/json' }, body: cuerpo }),
      });
      if (r.status === 409) {
        onResuelta(foto.id, t('errores.panel.ya_moderado'));
        return;
      }
      if (!r.ok) {
        const data = (await r.json().catch(() => null)) as { codigo?: unknown } | null;
        setErrorCodigo(codigoErrorDe(data?.codigo));
        return;
      }
      onResuelta(foto.id, t('panel.fotos.aprobada', { punto }));
    } catch {
      setErrorCodigo('conexion');
    } finally {
      setOcupado(false);
    }
  }

  async function confirmarRechazo() {
    if (!puedeActuar || ocupado) return;
    setOcupado(true);
    setErrorCodigo(undefined);
    try {
      const notaLimpia = nota.trim();
      const r = await fetch(`/api/v1/panel/fotos/${encodeURIComponent(foto.id)}/rechazar`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ motivo, ...(notaLimpia && { notaInterna: notaLimpia }) }),
      });
      if (r.status === 409) {
        onResuelta(foto.id, t('errores.panel.ya_moderado'));
        return;
      }
      if (!r.ok) {
        const data = (await r.json().catch(() => null)) as { codigo?: unknown } | null;
        setErrorCodigo(codigoErrorDe(data?.codigo));
        return;
      }
      onResuelta(foto.id, t('panel.fotos.rechazada', { punto }));
    } catch {
      setErrorCodigo('conexion');
    } finally {
      setOcupado(false);
    }
  }

  function alPresionarTecla(e: KeyboardEvent<HTMLLIElement>) {
    if (!puedeActuar || ocupado || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'Escape' && rechazando) {
      e.preventDefault();
      setRechazando(false);
      return;
    }
    if (esCampoTexto(e.target)) return;
    const tecla = e.key.toLowerCase();
    if (!rechazando && tecla === 'a') {
      e.preventDefault();
      void aprobar();
    } else if (!rechazando && tecla === 'r') {
      e.preventDefault();
      setRechazando(true);
    } else if (rechazando && tecla >= '1' && tecla <= '5') {
      const elegido = MOTIVOS_RECHAZO[Number(tecla) - 1];
      if (elegido) {
        e.preventDefault();
        setMotivo(elegido);
      }
    }
  }

  function puntoEnImagen(e: PointerEvent<HTMLDivElement>): { x: number; y: number } | null {
    const img = imgRef.current;
    if (!img) return null;
    const rect = img.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const escalaX = (img.naturalWidth || rect.width) / rect.width;
    const escalaY = (img.naturalHeight || rect.height) / rect.height;
    return {
      x: Math.max(0, Math.min(rect.width, e.clientX - rect.left)) * escalaX,
      y: Math.max(0, Math.min(rect.height, e.clientY - rect.top)) * escalaY,
    };
  }

  function alBajarPuntero(e: PointerEvent<HTMLDivElement>) {
    if (!editandoZonas) return;
    const p = puntoEnImagen(e);
    if (p) inicioRef.current = p;
  }

  function alSubirPuntero(e: PointerEvent<HTMLDivElement>) {
    if (!editandoZonas || !inicioRef.current) return;
    const fin = puntoEnImagen(e);
    const ini = inicioRef.current;
    inicioRef.current = null;
    if (!fin) return;
    const ancho = Math.abs(fin.x - ini.x);
    const alto = Math.abs(fin.y - ini.y);
    const ladoMin = 48;
    const zona: ZonaExtra =
      ancho < 10 && alto < 10
        ? {
            x: Math.max(0, fin.x - ladoMin / 2),
            y: Math.max(0, fin.y - ladoMin / 2),
            ancho: ladoMin,
            alto: ladoMin,
          }
        : { x: Math.min(ini.x, fin.x), y: Math.min(ini.y, fin.y), ancho, alto };
    setZonas((prev) => [...prev, zona]);
  }

  return (
    <li className="panel-foto-tarjeta" tabIndex={0} onKeyDown={alPresionarTecla}>
      <div
        className={editandoZonas ? 'panel-lienzo-extra activo' : 'panel-lienzo-extra'}
        onPointerDown={alBajarPuntero}
        onPointerUp={alSubirPuntero}
      >
        {sinImagen ? (
          <p className="panel-demo-nota">{t('panel.fotos.sinVistaPrevia')}</p>
        ) : (
          <img
            ref={imgRef}
            src={`/api/v1/panel/fotos/${encodeURIComponent(foto.id)}/imagen`}
            alt={t('panel.fotos.imagenAlt', { punto })}
            onError={() => setSinImagen(true)}
            draggable={false}
          />
        )}
      </div>

      <div className="panel-foto-meta">
        <h2>{punto}</h2>
        <p>
          {t('panel.fotos.capturada', { fecha: formatearFecha(foto.capturadaEn, i18n.language) })}
        </p>
        <p>
          {t('panel.fotos.seBorra', { fecha: formatearFecha(foto.borrarDespuesDe, i18n.language) })}
        </p>
        <ul className="panel-insignias">
          {foto.porVencer && (
            <li>
              <Insignia tono={TONO_ALERTA}>{t('panel.fotos.porVencer')}</Insignia>
            </li>
          )}
          {foto.corregidaEnServidor && (
            <li>
              <Insignia>{t('panel.fotos.corregidaServidor')}</Insignia>
            </li>
          )}
          {foto.capturaManual && (
            <li>
              <Insignia>{t('panel.fotos.capturaManual')}</Insignia>
            </li>
          )}
          {foto.ubicacionImprecisa && (
            <li>
              <Insignia>{t('panel.fotos.ubicacionImprecisa')}</Insignia>
            </li>
          )}
        </ul>

        {puedeActuar && !rechazando && (
          <>
            <div className="panel-acciones-fila">
              <button type="button" disabled={ocupado} onClick={() => void aprobar()}>
                {zonas.length > 0
                  ? t('panel.fotos.aprobarConZonas', { n: zonas.length })
                  : t('panel.fotos.aprobar')}
              </button>
              <button
                type="button"
                className="secundario"
                disabled={ocupado}
                onClick={() => setRechazando(true)}
              >
                {t('panel.fotos.rechazar')}
              </button>
              {!sinImagen && (
                <button
                  type="button"
                  className="secundario"
                  aria-pressed={editandoZonas}
                  disabled={ocupado}
                  onClick={() => setEditandoZonas((v) => !v)}
                >
                  {t('panel.fotos.difuminarExtra')}
                </button>
              )}
              {zonas.length > 0 && (
                <button
                  type="button"
                  className="secundario"
                  disabled={ocupado}
                  onClick={() => setZonas((prev) => prev.slice(0, -1))}
                >
                  {t('panel.fotos.deshacerZona')}
                </button>
              )}
            </div>
            {editandoZonas && <p className="panel-demo-nota">{t('panel.fotos.ayudaZonas')}</p>}
          </>
        )}

        {puedeActuar && rechazando && (
          <form
            className="panel-rechazo-form"
            onSubmit={(e) => {
              e.preventDefault();
              void confirmarRechazo();
            }}
          >
            <fieldset>
              <legend>{t('panel.fotos.motivoTitulo')}</legend>
              {MOTIVOS_RECHAZO.map((codigo, indice) => (
                <label key={codigo} className="panel-radio">
                  <input
                    type="radio"
                    name={`motivo-${foto.id}`}
                    value={codigo}
                    checked={motivo === codigo}
                    onChange={() => setMotivo(codigo)}
                  />
                  <span>
                    {indice + 1}. {t(`panel.fotos.motivos.${codigo}`)}
                  </span>
                </label>
              ))}
            </fieldset>
            <label>
              {t('panel.fotos.notaInterna', { max: maxNota })}
              <textarea
                value={nota}
                maxLength={maxNota}
                rows={2}
                onChange={(e) => setNota(e.target.value)}
              />
            </label>
            <div className="panel-acciones-fila">
              <button type="submit" disabled={ocupado}>
                {t('panel.fotos.confirmarRechazo')}
              </button>
              <button
                type="button"
                className="secundario"
                disabled={ocupado}
                onClick={() => setRechazando(false)}
              >
                {t('panel.fotos.cancelar')}
              </button>
            </div>
          </form>
        )}

        {errorCodigo && <p role="alert">{t(`errores.panel.${errorCodigo}`)}</p>}
      </div>
    </li>
  );
}

const ERRORES_RETIRO = [
  'prohibido',
  'ya_moderado',
  'motivo_vacio',
  'motivo_muy_largo',
  'conexion',
] as const;

type CodigoErrorRetiro = (typeof ERRORES_RETIRO)[number];

/** 007 D-104: una foto ya publicada, con el retiro y su motivo obligatorio. */
function FilaPublicada({
  foto,
  onRetirada,
}: {
  readonly foto: CapturaAprobadaWeb;
  readonly onRetirada: (id: string, mensaje: string) => void;
}) {
  const { t } = useTranslation();
  const [abierto, setAbierto] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string>();
  const max = numeroVigente('panel.nota_rechazo_max_caracteres');
  const punto = foto.puntoNombre ?? foto.id;

  async function retirar() {
    if (ocupado) return;
    setOcupado(true);
    setError(undefined);
    try {
      const r = await fetch(`/api/v1/panel/fotos/${encodeURIComponent(foto.id)}/retirar`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ motivo: motivo.trim() }),
      });
      if (r.status === 409) {
        onRetirada(foto.id, t('errores.panel.ya_moderado'));
        return;
      }
      if (!r.ok) {
        const data = (await r.json().catch(() => null)) as { codigo?: unknown } | null;
        const codigo: CodigoErrorRetiro =
          ERRORES_RETIRO.find((e) => e === data?.codigo) ?? 'conexion';
        setError(t(`errores.panel.${codigo}`));
        return;
      }
      onRetirada(foto.id, t('panel.fotos.retirar.hecho', { punto }));
    } catch {
      setError(t('errores.panel.conexion'));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <li className="panel-foto-tarjeta">
      <div className="panel-foto-meta">
        <h3>{t('panel.fotos.retirar.fotoDe', { punto })}</h3>
        {!abierto ? (
          <button type="button" className="secundario" onClick={() => setAbierto(true)}>
            {t('panel.fotos.retirar.boton')}
          </button>
        ) : (
          <form
            className="panel-rechazo-form"
            onSubmit={(e) => {
              e.preventDefault();
              void retirar();
            }}
          >
            <label>
              {t('panel.fotos.retirar.motivo', { max })}
              <textarea
                value={motivo}
                maxLength={max}
                rows={2}
                required
                onChange={(e) => setMotivo(e.target.value)}
              />
            </label>
            <div className="panel-acciones-fila">
              <button type="submit" disabled={ocupado || motivo.trim().length === 0}>
                {t('panel.fotos.retirar.confirmar')}
              </button>
              <button
                type="button"
                className="secundario"
                disabled={ocupado}
                onClick={() => setAbierto(false)}
              >
                {t('panel.fotos.retirar.cancelar')}
              </button>
            </div>
          </form>
        )}
        {error && <p role="alert">{error}</p>}
      </div>
    </li>
  );
}

/** Fotos publicadas de la obra, solo para quien puede moderar (007 D-104). */
function Publicadas({
  obraId,
  onAviso,
}: {
  readonly obraId: string;
  readonly onAviso: (mensaje: string) => void;
}) {
  const { t } = useTranslation();
  const [lista, setLista] = useState<readonly CapturaAprobadaWeb[]>();

  useEffect(() => {
    const control = new AbortController();
    void (async () => {
      try {
        const r = await fetch(
          `/api/v1/panel/obras/${encodeURIComponent(obraId)}/respuestas/opciones`,
          { signal: control.signal, cache: 'no-store' },
        );
        if (!r.ok) return;
        const datos = (await r.json()) as { capturas?: readonly CapturaAprobadaWeb[] };
        setLista(datos.capturas ?? []);
      } catch {
        // Sin la lista no hay retiro; la cola de moderación sigue funcionando.
      }
    })();
    return () => control.abort();
  }, [obraId]);

  if (!lista) return null;
  return (
    <section className="panel-cola" aria-label={t('panel.fotos.retirar.titulo')}>
      <h2>{t('panel.fotos.retirar.titulo')}</h2>
      <p className="panel-demo-nota">{t('panel.fotos.retirar.ayuda')}</p>
      {lista.length === 0 ? (
        <p>{t('panel.fotos.retirar.vacia')}</p>
      ) : (
        <ul className="panel-cola-lista">
          {lista.map((foto) => (
            <FilaPublicada
              key={foto.id}
              foto={foto}
              onRetirada={(id, mensaje) => {
                setLista((prev) => prev?.filter((f) => f.id !== id));
                onAviso(mensaje);
              }}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

/** T032 (US4): cola de moderación de fotos (FR-007, FR-008, FR-010, SC-004). */
export function Fotos({ obraId, rol }: { readonly obraId: string; readonly rol: RolPanel }) {
  const { t } = useTranslation();
  const [fotos, setFotos] = useState<readonly FotoColaWeb[]>();
  const [error, setError] = useState(false);
  const [aviso, setAviso] = useState<string>();
  const puedeActuar = puedeModerar(rol);

  useEffect(() => {
    const control = new AbortController();
    setFotos(undefined);
    setError(false);
    void (async () => {
      try {
        const r = await fetch(`/api/v1/panel/obras/${encodeURIComponent(obraId)}/fotos`, {
          signal: control.signal,
          cache: 'no-store',
        });
        if (!r.ok) {
          setError(true);
          return;
        }
        const cola = (await r.json()) as FotoColaWeb[];
        // Las que están por vencer van primero (009 US7-3); el resto conserva el orden del servidor.
        setFotos([...cola].sort((x, y) => Number(y.porVencer) - Number(x.porVencer)));
      } catch {
        if (!control.signal.aborted) setError(true);
      }
    })();
    return () => control.abort();
  }, [obraId]);

  function alResolver(id: string, mensaje: string) {
    setFotos((prev) => prev?.filter((f) => f.id !== id));
    setAviso(mensaje);
  }

  return (
    <section className="panel-cola">
      <p>
        <Enlace href={`/panel/obras/${encodeURIComponent(obraId)}`}>{t('panel.volverObra')}</Enlace>
      </p>
      <h1>{t('panel.fotos.titulo')}</h1>
      {puedeActuar ? (
        <p className="panel-demo-nota">{t('panel.fotos.atajosTeclado')}</p>
      ) : (
        <p className="panel-demo-nota">{t('panel.fotos.soloLectura')}</p>
      )}
      {aviso && <p role="status">{aviso}</p>}
      {error ? (
        <p role="alert">{t('errores.panel.conexion')}</p>
      ) : !fotos ? (
        <p role="status">{t('panel.cargando')}</p>
      ) : fotos.length === 0 ? (
        <p>{t('panel.fotos.vacia')}</p>
      ) : (
        <ul className="panel-cola-lista">
          {fotos.map((foto) => (
            <TarjetaFoto
              key={foto.id}
              foto={foto}
              puedeActuar={puedeActuar}
              onResuelta={alResolver}
            />
          ))}
        </ul>
      )}
      {puedeActuar && <Publicadas obraId={obraId} onAviso={setAviso} />}
    </section>
  );
}
