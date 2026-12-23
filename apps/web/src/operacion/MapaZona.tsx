import { useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { validarRutaMapa, validarBbox, validarBytesMapa, type BboxZona } from '@obravecina/domain';
import { Boton } from '../componentes/ui/Boton.js';

interface Estado {
  mapa: { pmtilesUrl: string; bbox: BboxZona; bytes: number } | null;
  version: number;
  bboxSugerido: BboxZona | null;
}
const lados = ['oeste', 'sur', 'este', 'norte'] as const;
const pasoLibre = 'any';
const secundario = 'secundario';
type ErrorMapa = 'errorRuta' | 'errorBbox' | 'noEncontrado' | 'error';

async function medir(ruta: string) {
  try {
    const r = await fetch(ruta, {
      method: 'HEAD',
      cache: 'no-store',
      mode: 'same-origin',
      redirect: 'error',
    });
    const longitud = r.headers.get('Content-Length') ?? '';
    // Algunos servidores devuelven la página de entrada cuando falta el archivo.
    if (
      r.status !== 200 ||
      r.headers.get('Content-Type')?.includes('text/html') ||
      !/^\d+$/.test(longitud)
    )
      return;
    const bytes = Number(longitud);
    return validarBytesMapa(bytes) ? bytes : undefined;
  } catch {
    return undefined;
  }
}

export function MapaZona({
  municipalidadId,
  alCambiar,
}: {
  readonly municipalidadId: string;
  readonly alCambiar?: () => void;
}) {
  const { t, i18n } = useTranslation();
  const idError = useId();
  const api = '/api/v1/operacion/municipalidades/' + encodeURIComponent(municipalidadId) + '/mapa';
  const [estado, setEstado] = useState<Estado>();
  const [ruta, setRuta] = useState('');
  const [valores, setValores] = useState<string[]>([]);
  const [error, setError] = useState<ErrorMapa>();
  const [ocupado, setOcupado] = useState(false);
  const [copiado, setCopiado] = useState(false);
  useEffect(() => {
    const control = new AbortController();
    async function leer() {
      try {
        const r = await fetch(api, { cache: 'no-store', signal: control.signal });
        if (!r.ok) throw new Error();
        const datos = (await r.json()) as Estado;
        if (control.signal.aborted) return;
        setEstado(datos);
        setRuta(datos.mapa?.pmtilesUrl ?? '');
        setValores((datos.bboxSugerido ?? datos.mapa?.bbox ?? ['', '', '', '']).map(String));
      } catch {
        if (!control.signal.aborted) setError('error');
      }
    }
    void leer();
    return () => control.abort();
  }, [api]);

  const bbox = valores.map((v) => (v.trim() === '' ? NaN : Number(v)));
  const nombre = validarRutaMapa(ruta)
    ? ruta.slice('/mapas/'.length, -'.pmtiles'.length)
    : 'mapa-' + municipalidadId.replace(/[^a-z0-9-]/g, '').slice(0, 58);
  const comando = validarBbox(bbox)
    ? `scripts/generar-mapa-zona.sh --bbox ${bbox.join(',')} --nombre ${nombre}`
    : '';
  const cambiar = async (quitar: boolean) => {
    if (!estado || ocupado) return;
    setOcupado(true);
    setError(undefined);
    try {
      if (quitar) {
        const r = await fetch(api, { method: 'DELETE' });
        if (r.status !== 204) return setError('error');
        setEstado({ ...estado, mapa: null, version: estado.version + 1 });
      } else {
        if (!validarRutaMapa(ruta)) return setError('errorRuta');
        if (!validarBbox(bbox)) return setError('errorBbox');
        const bytes = await medir(ruta);
        if (!bytes) return setError('noEncontrado');
        const mapa = { pmtilesUrl: ruta, bbox, bytes };
        const r = await fetch(api, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(mapa),
        });
        if (!r.ok) return setError('error');
        const { version } = (await r.json()) as { version: number };
        setEstado({ ...estado, mapa, version });
      }
      alCambiar?.();
    } catch {
      setError('error');
    } finally {
      setOcupado(false);
    }
  };
  const mapa = estado?.mapa;
  const errorRuta = error === 'errorRuta' || error === 'noEncontrado';
  const tamano =
    mapa && mapa.bytes >= 1000000
      ? t('operacion.mapa.mb', {
          valor: (mapa.bytes / 1000000).toLocaleString(i18n.language, { maximumFractionDigits: 2 }),
        })
      : t('operacion.mapa.bytes', { valor: (mapa?.bytes ?? 0).toLocaleString(i18n.language) });
  return (
    <section className="mapa-zona">
      <h2>{t('operacion.mapa.titulo')}</h2>
      {error === 'error' && <p role="alert">{t('operacion.mapa.error')}</p>}
      {!estado ? (
        !error && <p role="status">{t('operacion.cargando')}</p>
      ) : (
        <>
          <div role="status">
            {mapa ? (
              <>
                <code>{mapa.pmtilesUrl}</code>
                <p>{t('operacion.mapa.estado', { version: estado.version, tamano })}</p>
                <p>
                  {t('operacion.mapa.limites')} {mapa.bbox.join(', ')}
                </p>
              </>
            ) : (
              <p>{t('operacion.mapa.sinMapa')}</p>
            )}
          </div>
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              void cambiar(false);
            }}
            onChange={() => {
              setCopiado(false);
              setError(undefined);
            }}
          >
            <fieldset disabled={ocupado}>
              <legend>{t('operacion.mapa.limites')}</legend>
              <p>
                {t(
                  estado.bboxSugerido ? 'operacion.mapa.sugerido' : 'operacion.mapa.sinSugerencia',
                )}
              </p>
              <div className="limites-mapa">
                {lados.map((lado, i) => (
                  <label key={lado}>
                    {t(`operacion.mapa.${lado}`)}
                    <input
                      type="number"
                      step={pasoLibre}
                      required
                      value={valores[i]}
                      aria-invalid={error === 'errorBbox'}
                      aria-describedby={error === 'errorBbox' ? idError : undefined}
                      onChange={(e) => setValores(valores.with(i, e.target.value))}
                    />
                  </label>
                ))}
              </div>
              {error === 'errorBbox' && (
                <p role="alert" id={idError}>
                  {t('operacion.mapa.errorBbox')}
                </p>
              )}
            </fieldset>
            {comando && (
              <>
                <h3>{t('operacion.mapa.comando')}</h3>
                <code>{comando}</code>
                <p>
                  <Boton
                    variante={secundario}
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(comando);
                        setCopiado(true);
                      } catch {
                        setError('error');
                      }
                    }}
                  >
                    {t(copiado ? 'operacion.mapa.copiado' : 'operacion.mapa.copiar')}
                  </Boton>
                </p>
              </>
            )}
            <label>
              {t('operacion.mapa.ruta')}
              <input
                required
                disabled={ocupado}
                value={ruta}
                onChange={(e) => setRuta(e.target.value)}
                aria-invalid={errorRuta}
                aria-describedby={errorRuta ? idError : undefined}
              />
            </label>
            {errorRuta && (
              <p role="alert" id={idError}>
                {t(`operacion.mapa.${error}`)}
              </p>
            )}
            <p>{t('operacion.mapa.aviso')}</p>
            <Boton disabled={ocupado} type="submit">
              {t('operacion.mapa.vincular')}
            </Boton>
            {mapa && (
              <Boton disabled={ocupado} variante={secundario} onClick={() => void cambiar(true)}>
                {t('operacion.mapa.quitar')}
              </Boton>
            )}
          </form>
        </>
      )}
    </section>
  );
}
