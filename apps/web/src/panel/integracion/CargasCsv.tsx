import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { CargaCsvWeb, RechazoCsvWeb } from '../tipos.js';

/**
 * 008 US4 (FR-016, FR-017, FR-022): carga de obras por CSV, solo administración. El panel sube el
 * archivo y sigue llamando a `continuar` (un tramo de 100 filas por pedido, D-125) hasta que la
 * carga termina; muestra el avance, un aviso final y el informe con cada fila rechazada y su
 * motivo. Si se corta la conexión a medio camino, la carga queda en el servidor y se puede
 * reanudar.
 */

const RUTA = '/api/v1/panel/integracion/cargas-csv';
type ErrorCsv = 'conexion' | 'prohibido' | 'cabecera' | 'vacio' | 'grande' | 'tipo';

function codigoDeError(estado: number): ErrorCsv {
  if (estado === 403) return 'prohibido';
  if (estado === 400) return 'cabecera';
  if (estado === 413) return 'grande';
  if (estado === 415) return 'tipo';
  if (estado === 422) return 'vacio';
  return 'conexion';
}

class ErrorHttp extends Error {
  constructor(readonly estado: number) {
    super(`HTTP ${estado}`);
  }
}

/** El motivo de un rechazo: cada error por campo con su puntero, o el título del problema. */
function motivos(r: RechazoCsvWeb): readonly { puntero: string | null; texto: string }[] {
  if (r.errors && r.errors.length > 0)
    return r.errors.map((e) => ({ puntero: e.puntero, texto: e.detalle }));
  return [{ puntero: null, texto: r.title }];
}

export function CargasCsv() {
  const { t, i18n } = useTranslation();
  const idInforme = useId();
  const archivoRef = useRef<HTMLInputElement>(null);
  const [carga, setCarga] = useState<CargaCsvWeb>();
  const [error, setError] = useState<ErrorCsv>();
  const [ocupado, setOcupado] = useState(false);
  const [sinArchivo, setSinArchivo] = useState(false);
  const montado = useRef(true);

  useEffect(() => {
    montado.current = true;
    return () => {
      montado.current = false;
    };
  }, []);

  const cabeceras = (extra: Record<string, string> = {}) => ({
    'accept-language': i18n.language,
    ...extra,
  });

  async function pedir(ruta: string, init: RequestInit): Promise<CargaCsvWeb> {
    const r = await fetch(`${RUTA}${ruta}`, init);
    if (!r.ok) throw new ErrorHttp(r.status);
    return (await r.json()) as CargaCsvWeb;
  }

  /** Llama a `continuar` hasta que la carga deja de estar `procesando`. */
  async function seguir(inicial: CargaCsvWeb) {
    let actual = inicial;
    setCarga(actual);
    while (actual.estado === 'procesando') {
      actual = await pedir(`/${encodeURIComponent(actual.id)}/continuar`, {
        method: 'POST',
        headers: cabeceras(),
      });
      if (!montado.current) return;
      setCarga(actual);
    }
  }

  async function ejecutar(accion: () => Promise<void>) {
    if (ocupado) return;
    setOcupado(true);
    setError(undefined);
    try {
      await accion();
    } catch (e) {
      if (montado.current) setError(e instanceof ErrorHttp ? codigoDeError(e.estado) : 'conexion');
    } finally {
      if (montado.current) setOcupado(false);
    }
  }

  function subir(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const archivo = archivoRef.current?.files?.[0];
    setSinArchivo(!archivo);
    if (!archivo) return;
    setCarga(undefined);
    void ejecutar(async () => {
      const texto = await archivo.text();
      const primera = await pedir(`?nombre=${encodeURIComponent(archivo.name)}`, {
        method: 'POST',
        headers: cabeceras({ 'content-type': 'text/csv' }),
        body: texto,
      });
      await seguir(primera);
    });
  }

  const terminada = carga?.estado === 'terminada';
  const fallida = carga?.estado === 'fallida';
  const puedeReanudar = carga?.estado === 'procesando' && !ocupado && error !== undefined;

  if (error === 'prohibido') return <p>{t('panel.noDisponible')}</p>;

  return (
    <section className="panel-cola">
      <h1>{t('panel.integracion.csv.titulo')}</h1>
      <p className="panel-demo-nota">{t('panel.integracion.csv.nota')}</p>
      <p>
        <a href={`${RUTA}/plantilla`} download>
          {t('panel.integracion.csv.plantilla')}
        </a>
      </p>

      <form className="panel-filtros" onSubmit={subir}>
        <label>
          {t('panel.integracion.csv.archivo')}
          <input
            ref={archivoRef}
            type="file"
            accept=".csv,text/csv"
            disabled={ocupado}
            onChange={() => setSinArchivo(false)}
          />
        </label>
        <div className="panel-acciones-fila">
          <button type="submit" disabled={ocupado}>
            {t('panel.integracion.csv.subir')}
          </button>
        </div>
      </form>

      {sinArchivo && <p role="alert">{t('panel.integracion.csv.errores.sinArchivo')}</p>}
      {error && <p role="alert">{t(`panel.integracion.csv.errores.${error}`)}</p>}
      {puedeReanudar && carga && (
        <div className="panel-acciones-fila">
          <button type="button" onClick={() => void ejecutar(() => seguir(carga))}>
            {t('panel.integracion.csv.reanudar')}
          </button>
        </div>
      )}

      {carga && carga.estado === 'procesando' && (
        <p>
          <progress
            aria-label={t('panel.integracion.csv.avanceEtiqueta')}
            max={carga.filas_total}
            value={carga.filas_procesadas}
          />{' '}
          <span role="status">
            {t('panel.integracion.csv.avance', {
              hechas: carga.filas_procesadas,
              total: carga.filas_total,
            })}
          </span>
        </p>
      )}

      {terminada && (
        <p role="status">
          {t('panel.integracion.csv.terminada', {
            aceptadas: carga.aceptadas,
            sinCambios: carga.sin_cambios,
            rechazadas: carga.rechazos.length,
          })}
        </p>
      )}
      {fallida && <p role="alert">{t('panel.integracion.csv.fallida')}</p>}

      {carga && carga.estado !== 'procesando' && (
        <section aria-labelledby={idInforme}>
          <h2 id={idInforme}>{t('panel.integracion.csv.informeTitulo')}</h2>
          {carga.rechazos.length === 0 ? (
            <p>{t('panel.integracion.csv.sinRechazos')}</p>
          ) : (
            <ul className="panel-cola-lista">
              {carga.rechazos.map((r) => (
                <li
                  key={`${r.fila}-${r.codigo}`}
                  className="panel-foto-tarjeta panel-tarjeta-simple"
                >
                  <h3>{t('panel.integracion.csv.fila', { fila: r.fila })}</h3>
                  <ul>
                    {motivos(r).map((m, i) => (
                      <li key={`${m.puntero ?? ''}-${i}`}>
                        {m.puntero && <code>{m.puntero}</code>} {m.texto}
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </section>
  );
}
