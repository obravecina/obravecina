import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ERRORES_CONFIGURACION,
  tieneRango,
  type ConfiguracionWeb,
  type ErrorConfiguracionWeb,
  type ParametroResueltoWeb,
  type RangoWeb,
} from './tipos.js';

/**
 * Pantalla de configuración compartida (009 US5; research.md D-144; contracts/pantallas.md). La
 * usan el panel municipal (niveles municipalidad, obra y punto) y el de la instalación. Agrupa por
 * prefijo de clave, busca por nombre o clave y deja cambiar solo lo que la API dice que se puede.
 */
/** Traduce claves armadas en tiempo de ejecución (`parametros.<clave>.nombre`, grupos, errores). */
type Traducir = (clave: string, opciones?: Record<string, unknown>) => string;

export type AmbitoConfiguracionWeb =
  | {
      readonly api: 'panel';
      readonly nivel: 'municipalidad' | 'obra' | 'punto';
      readonly obraId?: string;
      readonly puntoId?: string;
    }
  | { readonly api: 'operacion'; readonly municipalidadId?: string };

interface Rutas {
  readonly leer: string;
  readonly parametro: (clave: string) => string;
  readonly consulta: string;
  /** Campos del cuerpo del PUT que dicen en qué nivel se escribe. */
  readonly cuerpo: Readonly<Record<string, string>>;
}

function rutasDe(ambito: AmbitoConfiguracionWeb): Rutas {
  if (ambito.api === 'operacion') {
    const base = '/api/v1/operacion/configuracion';
    return {
      leer: ambito.municipalidadId
        ? `${base}?municipalidadId=${encodeURIComponent(ambito.municipalidadId)}`
        : base,
      parametro: (clave) => `${base}/${encodeURIComponent(clave)}`,
      consulta: '',
      cuerpo: {},
    };
  }
  const base = '/api/v1/panel/configuracion';
  const campos: Record<string, string> = { nivel: ambito.nivel };
  if (ambito.obraId && ambito.nivel !== 'municipalidad') campos['obraId'] = ambito.obraId;
  if (ambito.puntoId && ambito.nivel === 'punto') campos['puntoId'] = ambito.puntoId;
  const consulta = new URLSearchParams(campos).toString();
  return {
    leer: `${base}?${consulta}`,
    parametro: (clave) => `${base}/${encodeURIComponent(clave)}`,
    consulta: `?${consulta}`,
    cuerpo: campos,
  };
}

/** Sin acentos ni mayúsculas, para que el buscador no dependa de cómo se escribe. */
function plano(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
}

function prefijo(clave: string): string {
  return clave.split('.')[0] ?? clave;
}

interface Problema {
  readonly codigo: ErrorConfiguracionWeb;
  readonly rango?: RangoWeb;
}

async function problemaDe(r: Response): Promise<Problema> {
  try {
    const { codigo, rango } = (await r.json()) as { codigo?: string; rango?: RangoWeb };
    if (codigo && ERRORES_CONFIGURACION.has(codigo)) {
      return { codigo: codigo as ErrorConfiguracionWeb, ...(rango && { rango }) };
    }
  } catch {
    // Respuesta sin cuerpo JSON.
  }
  return { codigo: 'conexion' };
}

type Aviso = { readonly tipo: 'guardado' | 'restablecido' };

function FilaParametro({
  p,
  rutas,
  alCambiar,
  alVolverALeer,
}: {
  readonly p: ParametroResueltoWeb;
  readonly rutas: Rutas;
  readonly alCambiar: (nuevo: ParametroResueltoWeb) => void;
  readonly alVolverALeer: () => void;
}) {
  const { t: tTipada, i18n } = useTranslation();
  const t = tTipada as unknown as Traducir;
  const id = useId();
  const numerico = p.tipo !== 'texto';
  const [valor, setValor] = useState(String(p.valorPropio ?? p.vigente));
  const [abajoMin, setAbajoMin] = useState(String(p.rangoAbajo?.min ?? ''));
  const [abajoMax, setAbajoMax] = useState(String(p.rangoAbajo?.max ?? ''));
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<Problema>();
  const [aviso, setAviso] = useState<Aviso>();

  // Un cambio que viene de arriba (otra lectura) reinicia el campo.
  useEffect(() => {
    setValor(String(p.valorPropio ?? p.vigente));
    setAbajoMin(String(p.rangoAbajo?.min ?? ''));
    setAbajoMax(String(p.rangoAbajo?.max ?? ''));
  }, [p.valorPropio, p.vigente, p.rangoAbajo?.min, p.rangoAbajo?.max]);

  const nombre = t(`parametros.${p.clave}.nombre`);
  // Las unidades sin texto propio (cantidad, fracción, modelo) se muestran sin unidad.
  const claveUnidad = `configuracion.unidades.${p.unidad}`;
  const unidad = i18n.exists(claveUnidad) ? t(claveUnidad) : '';
  const conUnidad = (v: number | string) => (unidad ? `${v} ${unidad}` : String(v));
  const idError = `${id}-error`;
  const soloCodigo = p.cambiaDesde === 'solo_codigo';
  const editable = p.puedeCambiar && !soloCodigo;

  async function guardar() {
    setOcupado(true);
    setError(undefined);
    setAviso(undefined);
    try {
      const nuevo = numerico ? Number(valor) : valor;
      const abajo =
        numerico && abajoMin !== '' && abajoMax !== ''
          ? { rangoAbajo: { min: Number(abajoMin), max: Number(abajoMax) } }
          : {};
      const r = await fetch(rutas.parametro(p.clave), {
        method: 'PUT',
        headers: {
          'content-type': 'application/json',
          ...(p.version !== null && { 'If-Match': `"${p.version}"` }),
        },
        body: JSON.stringify({ ...rutas.cuerpo, valor: nuevo, ...abajo }),
      });
      if (!r.ok) {
        const problema = await problemaDe(r);
        setError(problema);
        if (problema.codigo === 'version_cambiada') alVolverALeer();
        return;
      }
      alCambiar((await r.json()) as ParametroResueltoWeb);
      setAviso({ tipo: 'guardado' });
    } catch {
      setError({ codigo: 'conexion' });
    } finally {
      setOcupado(false);
    }
  }

  async function volverAlHeredado() {
    setOcupado(true);
    setError(undefined);
    setAviso(undefined);
    try {
      const r = await fetch(`${rutas.parametro(p.clave)}${rutas.consulta}`, {
        method: 'DELETE',
        ...(p.version !== null && { headers: { 'If-Match': `"${p.version}"` } }),
      });
      if (!r.ok) {
        const problema = await problemaDe(r);
        setError(problema);
        if (problema.codigo === 'version_cambiada') alVolverALeer();
        return;
      }
      alCambiar((await r.json()) as ParametroResueltoWeb);
      setAviso({ tipo: 'restablecido' });
    } catch {
      setError({ codigo: 'conexion' });
    } finally {
      setOcupado(false);
    }
  }

  const rango = tieneRango(p.rango) ? p.rango : undefined;
  const mensajeError = error
    ? error.codigo === 'fuera_de_rango'
      ? error.rango
        ? t('configuracion.errores.fuera_de_rango', { min: error.rango.min, max: error.rango.max })
        : t('configuracion.errores.fuera_de_rango_sin_rango')
      : t(`configuracion.errores.${error.codigo}`)
    : undefined;

  return (
    <fieldset>
      <legend>{nombre}</legend>
      <p>
        <code>{p.clave}</code>
      </p>
      <p>{t(`parametros.${p.clave}.ayuda`)}</p>
      <dl>
        <dt>{t('configuracion.vigente')}</dt>
        <dd>{conUnidad(p.vigente)}</dd>
        <dt>{t('configuracion.origen.etiqueta')}</dt>
        <dd>{t(`configuracion.origen.${p.origen}`)}</dd>
        <dt>{t('configuracion.rangoEtiqueta')}</dt>
        <dd>
          {rango
            ? t('configuracion.rango', { min: rango.min, max: rango.max })
            : t('configuracion.permitidos', {
                lista: 'permitidos' in p.rango ? p.rango.permitidos.join(', ') : '',
              })}
        </dd>
      </dl>
      {p.privacidad && <p>{t(`configuracion.privacidad.${p.privacidad}`)}</p>}
      {p.ajustado && p.valorPropio !== null && (
        <p role="status">
          {t('configuracion.ajustado', {
            propio: String(p.valorPropio),
            vigente: String(p.vigente),
          })}
        </p>
      )}
      {soloCodigo && <p>{t('configuracion.soloCodigo')}</p>}
      {editable && (
        <div>
          <label htmlFor={`${id}-valor`}>{t('configuracion.campo', { nombre })}</label>
          {numerico ? (
            <input
              id={`${id}-valor`}
              type="number"
              value={valor}
              disabled={ocupado}
              {...(rango && { min: rango.min, max: rango.max })}
              step={p.tipo === 'entero' ? 1 : 0.01}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? idError : undefined}
              onChange={(e) => setValor(e.target.value)}
            />
          ) : (
            <select
              id={`${id}-valor`}
              value={valor}
              disabled={ocupado}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? idError : undefined}
              onChange={(e) => setValor(e.target.value)}
            >
              {('permitidos' in p.rango ? p.rango.permitidos : []).map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          )}
          {numerico && (
            <details>
              <summary>{t('configuracion.rangoAbajo.resumen')}</summary>
              <label htmlFor={`${id}-min`}>{t('configuracion.rangoAbajo.min')}</label>
              <input
                id={`${id}-min`}
                type="number"
                value={abajoMin}
                disabled={ocupado}
                step={p.tipo === 'entero' ? 1 : 0.01}
                onChange={(e) => setAbajoMin(e.target.value)}
              />
              <label htmlFor={`${id}-max`}>{t('configuracion.rangoAbajo.max')}</label>
              <input
                id={`${id}-max`}
                type="number"
                value={abajoMax}
                disabled={ocupado}
                step={p.tipo === 'entero' ? 1 : 0.01}
                onChange={(e) => setAbajoMax(e.target.value)}
              />
            </details>
          )}
          <button type="button" disabled={ocupado} onClick={() => void guardar()}>
            {t('configuracion.guardar')}
          </button>
          {p.valorPropio !== null && (
            <button
              type="button"
              className="secundario"
              disabled={ocupado}
              onClick={() => void volverAlHeredado()}
            >
              {t('configuracion.volverAlHeredado')}
            </button>
          )}
        </div>
      )}
      {mensajeError && (
        <p role="alert" id={idError}>
          {mensajeError}
        </p>
      )}
      {aviso && !error && <p role="status">{t(`configuracion.${aviso.tipo}`, { nombre })}</p>}
    </fieldset>
  );
}

export function PantallaConfiguracion({
  ambito,
  incrustada = false,
}: {
  readonly ambito: AmbitoConfiguracionWeb;
  /** Dentro de otra pantalla (la ficha de la operación): encabezado de segundo nivel. */
  readonly incrustada?: boolean;
}) {
  const { t: tTipada, i18n } = useTranslation();
  const t = tTipada as unknown as Traducir;
  const base = useId();
  const rutas = useMemo(() => rutasDe(ambito), [ambito]);
  const [datos, setDatos] = useState<readonly ParametroResueltoWeb[]>();
  const [error, setError] = useState<ErrorConfiguracionWeb>();
  const [busqueda, setBusqueda] = useState('');

  const cargar = useCallback(
    async (señal?: AbortSignal) => {
      try {
        const r = await fetch(rutas.leer, { cache: 'no-store', ...(señal && { signal: señal }) });
        if (!r.ok) return setError((await problemaDe(r)).codigo);
        setError(undefined);
        setDatos(((await r.json()) as ConfiguracionWeb).parametros);
      } catch {
        if (!señal?.aborted) setError('conexion');
      }
    },
    [rutas],
  );

  useEffect(() => {
    const control = new AbortController();
    void cargar(control.signal);
    return () => control.abort();
  }, [cargar]);

  const nivel =
    ambito.api === 'panel'
      ? ambito.nivel
      : ambito.municipalidadId
        ? 'municipalidad'
        : 'instalacion';
  const buscado = plano(busqueda.trim());
  const grupos = useMemo(() => {
    const porGrupo = new Map<string, ParametroResueltoWeb[]>();
    for (const p of datos ?? []) {
      // El nombre se traduce con el idioma de la interfaz; i18n.language fuerza el recálculo.
      const nombre = t(`parametros.${p.clave}.nombre`);
      if (buscado && !plano(nombre).includes(buscado) && !plano(p.clave).includes(buscado))
        continue;
      const lista = porGrupo.get(prefijo(p.clave)) ?? [];
      lista.push(p);
      porGrupo.set(prefijo(p.clave), lista);
    }
    return [...porGrupo.entries()];
  }, [datos, buscado, i18n.language]);

  const hayEditable = datos?.some((p) => p.puedeCambiar) ?? false;
  const haySoloLectura = datos !== undefined && !hayEditable;
  const Encabezado = incrustada ? 'h2' : 'h1';

  function reemplazar(nuevo: ParametroResueltoWeb) {
    setDatos((actual) => actual?.map((p) => (p.clave === nuevo.clave ? { ...nuevo } : p)));
  }

  return (
    <section>
      <Encabezado>
        {incrustada ? t('configuracion.valoresQueRigen') : t(`configuracion.titulo.${nivel}`)}
      </Encabezado>
      {!datos ? (
        error ? (
          <p role="alert">{t(`configuracion.errores.${error}`)}</p>
        ) : (
          <p role="status">{t('configuracion.cargando')}</p>
        )
      ) : (
        <>
          {haySoloLectura && (
            <p role="note">
              {t(
                ambito.api === 'operacion' && ambito.municipalidadId
                  ? 'configuracion.soloLecturaMunicipalidad'
                  : 'configuracion.soloLectura',
              )}
            </p>
          )}
          <label htmlFor="configuracion-buscar">{t('configuracion.buscar')}</label>
          <input
            id="configuracion-buscar"
            type="search"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
          />
          {grupos.length === 0 && <p role="status">{t('configuracion.sinResultados')}</p>}
          {grupos.map(([grupo, lista]) => (
            <section key={grupo} aria-labelledby={[base, grupo].join('-')}>
              <h2 id={[base, grupo].join('-')}>{t(`configuracion.grupos.${grupo}`)}</h2>
              {lista.map((p) => (
                <FilaParametro
                  key={p.clave}
                  p={p}
                  rutas={rutas}
                  alCambiar={reemplazar}
                  alVolverALeer={() => void cargar()}
                />
              ))}
            </section>
          ))}
          {error && <p role="alert">{t(`configuracion.errores.${error}`)}</p>}
        </>
      )}
    </section>
  );
}
