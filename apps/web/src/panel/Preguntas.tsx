import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  numeroVigente,
  puedeAprobarRespuesta,
  puedeArchivarCaso,
  puedeVerCasoSensible,
  type RolPanel,
} from '@obravecina/domain';
import { Enlace } from '../componentes/Enlace.js';
import { ChipDatoOculto } from '../componentes/ui/ChipDatoOculto.js';
import { Insignia } from '../componentes/ui/Insignia.js';
import type { CasoColaWeb, DetalleCasoWeb, FrecuentePanelWeb, TotalesCasosWeb } from './tipos.js';

const TONO_IA = 'ia';

const MOTIVOS = ['abusiva', 'spam', 'fuera_de_tema', 'otro'] as const;
const ERRORES_CONOCIDOS = [
  'borrador_no_permitido',
  'ya_moderado',
  'prohibido',
  'pedido_invalido',
  'frecuente_no_permitida',
  'ingles_desactivado',
  'ingles_sin_aprobacion',
  'traduccion_fallida',
  'traduccion_no_disponible',
];

const api = (obraId: string) => `/api/v1/panel/obras/${encodeURIComponent(obraId)}`;

function Insignias({ caso }: { readonly caso: CasoColaWeb }) {
  const { t } = useTranslation();
  const claves: string[] = [];
  if (caso.via === 'emergencia') claves.push('emergencia');
  if (caso.via === 'denuncia') claves.push('denuncia');
  if (caso.marca === 'peligro') claves.push('peligro');
  if (caso.marca === 'sensible') claves.push('sensible');
  if (caso.requierePersona) claves.push('atencionPersonal');
  if (caso.vencido) claves.push('vencido');
  if (caso.idiomaNoSoportado) claves.push('idiomaNoSoportado');
  return (
    <>
      {claves.map((k) => (
        <Insignia key={k} tono={k === 'vencido' || k === 'peligro' ? 'alerta' : 'neutra'}>
          {t(`panel.casos.insignia.${k}` as 'panel.casos.insignia.vencido')}
        </Insignia>
      ))}
    </>
  );
}

/**
 * "Publicar como pregunta frecuente" (006 US3; FR-023 a FR-025). Los campos se reescriben a mano:
 * la pregunta no se copia del caso para no arrastrar nada que identifique a quien preguntó.
 * Después, si la municipalidad publica en inglés, se propone la traducción y una persona la aprueba.
 */
function PublicarFrecuente({
  casoId,
  textoRespuesta,
}: {
  readonly casoId: string;
  readonly textoRespuesta: string;
}) {
  const { t } = useTranslation();
  const [pregunta, setPregunta] = useState('');
  const [respuesta, setRespuesta] = useState(textoRespuesta);
  const [frecuente, setFrecuente] = useState<FrecuentePanelWeb>();
  const [mensaje, setMensaje] = useState<string>();
  const [error, setError] = useState<string>();
  const [retirada, setRetirada] = useState(false);

  async function llamar(ruta: string, cuerpo: unknown, hecho: string) {
    setError(undefined);
    setMensaje(undefined);
    const r = await fetch(ruta, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      ...(cuerpo !== undefined && { body: JSON.stringify(cuerpo) }),
    });
    if (!r.ok) {
      const p = (await r.json().catch(() => ({}))) as { codigo?: string };
      setError(p.codigo && ERRORES_CONOCIDOS.includes(p.codigo) ? p.codigo : 'conexion');
      return undefined;
    }
    setMensaje(hecho);
    return (await r.json()) as FrecuentePanelWeb;
  }

  async function publicar(e: FormEvent) {
    e.preventDefault();
    const f = await llamar(
      `/api/v1/panel/casos/${casoId}/publicar-frecuente`,
      { preguntaEs: pregunta, respuestaEs: respuesta },
      t('panel.casos.frecuente.publicada'),
    );
    if (f) setFrecuente(f);
  }

  const base = frecuente ? `/api/v1/panel/preguntas-frecuentes/${frecuente.id}` : '';
  if (retirada) return <p role="status">{t('panel.casos.frecuente.retirada')}</p>;
  return (
    <section>
      <h3>{t('panel.casos.frecuente.publicar')}</h3>
      {error && (
        <p role="alert">
          {error === 'conexion'
            ? t('errores.panel.conexion')
            : t(`panel.casos.errores.${error}` as 'panel.casos.errores.ya_moderado')}
        </p>
      )}
      {mensaje && <p role="status">{mensaje}</p>}
      {!frecuente ? (
        <form onSubmit={(e) => void publicar(e)}>
          <p>{t('panel.casos.frecuente.aviso')}</p>
          <label>
            {t('panel.casos.frecuente.pregunta')}
            <textarea value={pregunta} onChange={(e) => setPregunta(e.target.value)} rows={2} />
          </label>
          <label>
            {t('panel.casos.frecuente.respuesta')}
            <textarea value={respuesta} onChange={(e) => setRespuesta(e.target.value)} rows={4} />
          </label>
          <button type="submit" disabled={!pregunta.trim() || !respuesta.trim()}>
            {t('panel.casos.frecuente.enviar')}
          </button>
        </form>
      ) : (
        <div>
          <p>{t(`panel.casos.frecuente.estadoEn.${frecuente.textoEnEstado}`)}</p>
          {frecuente.preguntaEn && (
            <p>
              {frecuente.preguntaEn} — {frecuente.respuestaEn}
            </p>
          )}
          <button
            type="button"
            onClick={() =>
              void llamar(`${base}/traducir`, undefined, t('panel.casos.frecuente.traducida')).then(
                (f) => f && setFrecuente(f),
              )
            }
          >
            {t('panel.casos.frecuente.proponerEn')}
          </button>{' '}
          <button
            type="button"
            disabled={frecuente.textoEnEstado !== 'propuesta'}
            onClick={() =>
              void llamar(
                `${base}/aprobar-ingles`,
                undefined,
                t('panel.casos.frecuente.aprobada'),
              ).then((f) => f && setFrecuente(f))
            }
          >
            {t('panel.casos.frecuente.aprobarEn')}
          </button>{' '}
          <button
            type="button"
            onClick={() =>
              void llamar(`${base}/retirar`, undefined, t('panel.casos.frecuente.retirada')).then(
                (f) => f && setRetirada(true),
              )
            }
          >
            {t('panel.casos.frecuente.retirar')}
          </button>
        </div>
      )}
    </section>
  );
}

function Detalle({
  casoId,
  rol,
  alCambiar,
}: {
  readonly casoId: string;
  readonly rol: RolPanel;
  readonly alCambiar: () => void;
}) {
  const { t } = useTranslation();
  const [caso, setCaso] = useState<DetalleCasoWeb>();
  const [texto, setTexto] = useState('');
  const [sinBorradorPor, setSinBorradorPor] = useState<string>();
  const [motivo, setMotivo] = useState<(typeof MOTIVOS)[number]>();
  const [mensaje, setMensaje] = useState<string>();
  const [error, setError] = useState<string>();
  const max = numeroVigente('panel.respuesta_max_caracteres');

  useEffect(() => {
    const control = new AbortController();
    void (async () => {
      try {
        const r = await fetch(`/api/v1/panel/casos/${casoId}`, {
          signal: control.signal,
          cache: 'no-store',
        });
        if (!r.ok) return setError('conexion');
        let d = (await r.json()) as DetalleCasoWeb;
        // D-77: el borrador se prepara al abrir el caso, solo si se permite y todavía no hay.
        if (d.puedeBorrador && !d.borrador && puedeAprobarRespuesta(rol)) {
          const b = await fetch(`/api/v1/panel/casos/${casoId}/borrador`, { method: 'POST' });
          if (b.ok) {
            const cuerpo = (await b.json()) as {
              borrador: DetalleCasoWeb['borrador'];
              sinBorradorPor?: string;
            };
            d = { ...d, borrador: cuerpo.borrador };
            setSinBorradorPor(cuerpo.sinBorradorPor);
          }
        }
        setCaso(d);
        setTexto(d.borrador?.texto ?? '');
      } catch {
        if (!control.signal.aborted) setError('conexion');
      }
    })();
    return () => control.abort();
  }, [casoId, rol]);

  async function enviar(ruta: string, cuerpo: unknown, hecho: string) {
    setError(undefined);
    const r = await fetch(`/api/v1/panel/casos/${casoId}/${ruta}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(cuerpo),
    });
    if (!r.ok) {
      const p = (await r.json().catch(() => ({}))) as { codigo?: string };
      setError(p.codigo && ERRORES_CONOCIDOS.includes(p.codigo) ? p.codigo : 'conexion');
      return;
    }
    setMensaje(hecho);
    alCambiar();
  }

  function aprobar(e: FormEvent) {
    e.preventDefault();
    void enviar(
      'responder',
      { texto, ...(caso?.borrador && { borradorId: caso.borrador.id }) },
      t('panel.casos.respondido'),
    );
  }

  if (error === 'conexion') return <p role="alert">{t('errores.panel.conexion')}</p>;
  if (!caso) return <p role="status">{t('panel.cargando')}</p>;
  const abierto = ['abierto', 'en_revision', 'atencion_personal'].includes(caso.estado);
  return (
    <article>
      <h2>{t('panel.casos.detalle')}</h2>
      <p>
        <Insignias caso={caso} />
      </p>
      <blockquote>
        <ChipDatoOculto texto={caso.pregunta} />
      </blockquote>
      {caso.ficha && (
        <p>
          {t('panel.casos.ficha', {
            valor: caso.ficha.queSeConstruye,
            fecha: new Date(caso.ficha.datosAl).toLocaleDateString(),
          })}
        </p>
      )}
      {caso.respuestas.map((r) => (
        <p key={r.id}>{t('panel.casos.respuestaAnterior', { texto: r.texto })}</p>
      ))}
      {mensaje && <p role="status">{mensaje}</p>}
      {error && (
        <p role="alert">{t(`panel.casos.errores.${error}` as 'panel.casos.errores.ya_moderado')}</p>
      )}
      {abierto && puedeAprobarRespuesta(rol) && (
        <form onSubmit={aprobar}>
          {caso.borrador ? (
            <p className="panel-borrador-ia">
              <Insignia tono={TONO_IA}>{t('panel.casos.iaEtiqueta')}</Insignia>{' '}
              {t('panel.casos.borradorIa')}
              {caso.borrador.fueraDeTema && <> {t('panel.casos.fueraDeTema')}</>}
              {(caso.borrador.modelo || caso.borrador.creadoEn) && (
                <span className="panel-borrador-datos">
                  {caso.borrador.modelo &&
                    t('panel.casos.borradorModelo', { modelo: caso.borrador.modelo })}
                  {caso.borrador.creadoEn &&
                    t('panel.casos.borradorFecha', {
                      fecha: new Date(caso.borrador.creadoEn).toLocaleDateString(),
                    })}
                </span>
              )}
            </p>
          ) : caso.requierePersona ? (
            <p>{t('panel.casos.sinBorradorPersona')}</p>
          ) : (
            <p>
              {t('panel.casos.sinBorrador')}
              {sinBorradorPor && (
                <>
                  {' '}
                  (
                  {t(
                    `panel.casos.sinBorradorPor.${sinBorradorPor}` as 'panel.casos.sinBorradorPor.ia_tope',
                  )}
                  )
                </>
              )}
            </p>
          )}
          <label>
            {t('panel.casos.respuesta')}
            <textarea
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              maxLength={max}
              rows={6}
            />
          </label>
          <button type="submit" disabled={texto.trim().length === 0}>
            {t('panel.casos.aprobar')}
          </button>
        </form>
      )}
      {abierto && puedeArchivarCaso(rol) && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (motivo) void enviar('archivar', { motivo }, t('panel.casos.archivado'));
          }}
        >
          <label>
            {t('panel.casos.motivo')}
            <select
              value={motivo ?? ''}
              onChange={(e) => setMotivo((e.target.value || undefined) as typeof motivo)}
            >
              <option value="">{t('panel.casos.motivoElegir')}</option>
              {MOTIVOS.map((m) => (
                <option key={m} value={m}>
                  {t(`panel.casos.motivos.${m}`)}
                </option>
              ))}
            </select>
          </label>{' '}
          <button type="submit" disabled={!motivo}>
            {t('panel.casos.archivar')}
          </button>
        </form>
      )}
      {caso.puedePublicarFrecuente && puedeAprobarRespuesta(rol) && (
        <PublicarFrecuente casoId={casoId} textoRespuesta={caso.respuestas.at(-1)?.texto ?? ''} />
      )}
    </article>
  );
}

/**
 * `/panel/obras/:obraId/preguntas`: cola de casos por prioridad, con insignias; el detalle prepara
 * el borrador al abrirse (006 US2, FR-006, FR-022, FR-028). El rol de lectura solo ve la franja
 * de totales, sin texto de ningún caso.
 */
export function Preguntas({ obraId, rol }: { readonly obraId: string; readonly rol: RolPanel }) {
  const { t } = useTranslation();
  const [cola, setCola] = useState<readonly CasoColaWeb[]>();
  const [totales, setTotales] = useState<TotalesCasosWeb>();
  const [abierto, setAbierto] = useState<string>();
  const [error, setError] = useState<'noEncontrada' | 'conexion'>();
  const veCola = puedeVerCasoSensible(rol);

  const cargar = useCallback(
    async (senal?: AbortSignal) => {
      try {
        const init = { ...(senal && { signal: senal }), cache: 'no-store' as const };
        const rt = await fetch(`${api(obraId)}/casos/totales`, init);
        if (rt.status === 404) return setError('noEncontrada');
        if (!rt.ok) return setError('conexion');
        setTotales((await rt.json()) as TotalesCasosWeb);
        if (veCola) {
          const rc = await fetch(`${api(obraId)}/casos`, init);
          if (!rc.ok) return setError('conexion');
          setCola((await rc.json()) as CasoColaWeb[]);
        }
        setError(undefined);
      } catch {
        if (!senal?.aborted) setError('conexion');
      }
    },
    [obraId, veCola],
  );

  useEffect(() => {
    const control = new AbortController();
    void cargar(control.signal);
    return () => control.abort();
  }, [cargar]);

  return (
    <section className="panel-cola">
      <p>
        <Enlace href={`/panel/obras/${encodeURIComponent(obraId)}`}>{t('panel.volverObra')}</Enlace>
      </p>
      <h1>{t('panel.casos.titulo')}</h1>
      {error === 'noEncontrada' ? (
        <p role="alert">{t('panel.obra.noEncontrada')}</p>
      ) : error === 'conexion' ? (
        <p role="alert">{t('errores.panel.conexion')}</p>
      ) : !totales ? (
        <p role="status">{t('panel.cargando')}</p>
      ) : (
        <>
          <p>
            {t('panel.casos.derivados', {
              boton: totales.derivadosPorBarrera.boton,
              lista: totales.derivadosPorBarrera.lista,
            })}
          </p>
          <p>
            {t('panel.casos.franja', {
              abiertos:
                (totales.porEstado['abierto'] ?? 0) +
                (totales.porEstado['en_revision'] ?? 0) +
                (totales.porEstado['atencion_personal'] ?? 0),
              vencidos: totales.vencidos,
            })}
          </p>
          {!veCola && <p>{t('panel.casos.soloTotales')}</p>}
          {veCola && cola?.length === 0 && <p>{t('panel.casos.vacia')}</p>}
          {veCola && (
            <ul>
              {cola?.map((k) => (
                <li key={k.id}>
                  <Insignias caso={k} />
                  <ChipDatoOculto texto={k.pregunta} />{' '}
                  <button type="button" onClick={() => setAbierto(k.id)}>
                    {t('panel.casos.abrir')}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {abierto && (
            <Detalle
              key={abierto}
              casoId={abierto}
              rol={rol}
              alCambiar={() => {
                void cargar();
              }}
            />
          )}
        </>
      )}
    </section>
  );
}
