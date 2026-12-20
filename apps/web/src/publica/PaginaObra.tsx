import { lazy, Suspense, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Enlace } from '../componentes/Enlace.js';
import {
  BarraAvance,
  Cabecera,
  ChipCui,
  FranjaDemostracion,
  Insignia,
  Pie,
} from '../componentes/ui/index.js';
import { Animo } from './Animo.js';
import { PreguntasFrecuentes } from './PreguntasFrecuentes.js';
import { Respuestas } from './Respuestas.js';
import { Timelapse, urlImagen, type BorradosWeb, type CuadroWeb } from './Timelapse.js';
import {
  fechaLima,
  locale,
  type MetaWeb,
  type PreguntaFrecuenteWeb,
  type RespuestaWeb,
  type ResultadoWeb,
} from './tipos.js';

/** Las metas se cargan aparte: no pesan en la primera pintura (US3). */
const Metas = lazy(() => import('./Metas.js'));

interface FichaWeb {
  readonly queSeConstruye: string;
  readonly ejecutor: string;
  readonly monto: number;
  readonly moneda: string;
  readonly plazoInicio: string;
  readonly plazoFin: string;
  readonly avancePct: number;
  readonly fuente: string;
  readonly datosAl: string;
}

interface PuntoWeb {
  readonly codigo: string;
  readonly nombre: string;
  readonly estado: 'activo' | 'inactivo';
  readonly resultado: ResultadoWeb;
  readonly total: number;
  readonly ultimo: CuadroWeb | null;
}

/** Lo que devuelve `GET /api/v1/publica/obras/{cui}` (contracts/publica.openapi.yaml). */
interface VistaObraPublica {
  readonly obra: {
    readonly cui: string;
    readonly nombre: string;
    readonly estado: 'activa' | 'terminada';
    readonly municipalidad: string;
    /** `true` si la municipalidad es de demostración (010 FR-017); falta en vistas viejas. */
    readonly demostracion?: boolean;
  };
  readonly ficha: FichaWeb | null;
  readonly resultado: ResultadoWeb;
  readonly puntos: readonly PuntoWeb[];
  readonly respuestas: readonly RespuestaWeb[];
  readonly preguntasFrecuentes: readonly PreguntaFrecuenteWeb[];
  readonly metas: readonly MetaWeb[];
  readonly borrados?: BorradosWeb;
  readonly generadaEn: string;
}

const TONO_OK = 'ok';

type Estado =
  | { readonly tipo: 'cargando' }
  | { readonly tipo: 'noEncontrada' }
  | { readonly tipo: 'error' }
  | { readonly tipo: 'lista'; readonly vista: VistaObraPublica };

function monto(valor: number, moneda: string, idioma: string): string {
  try {
    return new Intl.NumberFormat(locale(idioma), { style: 'currency', currency: moneda }).format(
      valor,
    );
  } catch {
    return `${valor} ${moneda}`;
  }
}

/** Fechas de calendario (`2026-03-01`): se formatean en UTC para que no cambien de día. */
function fechaCalendario(iso: string, idioma: string): string {
  const fecha = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(fecha.getTime())) return iso;
  return new Intl.DateTimeFormat(locale(idioma), { dateStyle: 'long', timeZone: 'UTC' }).format(
    fecha,
  );
}

type Cuadros =
  | { readonly tipo: 'cerrado' }
  | { readonly tipo: 'cargando' }
  | { readonly tipo: 'error' }
  | { readonly tipo: 'lista'; readonly cuadros: readonly CuadroWeb[] };

/** Un punto: el time-lapse pide sus cuadros solo al abrirlo (D-99). */
function PuntoObra({
  cui,
  punto,
  borrados,
  ejecutar,
}: {
  readonly cui: string;
  readonly punto: PuntoWeb;
  readonly borrados?: BorradosWeb | undefined;
  readonly ejecutar: typeof fetch;
}) {
  const { t, i18n } = useTranslation();
  const [cuadros, setCuadros] = useState<Cuadros>(
    punto.total === 0 ? { tipo: 'lista', cuadros: [] } : { tipo: 'cerrado' },
  );

  async function abrir() {
    setCuadros({ tipo: 'cargando' });
    try {
      const r = await ejecutar(
        `/api/v1/publica/obras/${encodeURIComponent(cui)}/puntos/${encodeURIComponent(punto.codigo)}/cuadros`,
      );
      if (!r.ok) throw new Error('respuesta');
      const datos = (await r.json()) as { cuadros: readonly CuadroWeb[] };
      setCuadros({ tipo: 'lista', cuadros: datos.cuadros });
    } catch {
      setCuadros({ tipo: 'error' });
    }
  }

  return (
    <li className="publica-punto">
      <h3>{punto.nombre}</h3>
      {punto.estado === 'inactivo' && <p>{t('publica.puntos.inactivo')}</p>}
      {cuadros.tipo === 'cerrado' && (
        <>
          {punto.ultimo && (
            <img
              src={urlImagen(punto.ultimo.clave, 480)}
              alt={t('publica.reproductor.cuadroAlt', {
                punto: punto.nombre,
                fecha: fechaLima(punto.ultimo.capturadaEn, i18n.language),
              })}
              width={480}
              height={360}
              decoding="async"
              loading="lazy"
            />
          )}
          <button type="button" onClick={() => void abrir()}>
            {t('publica.puntos.ver', { punto: punto.nombre, n: punto.total })}
          </button>
        </>
      )}
      {cuadros.tipo === 'cargando' && <p role="status">{t('publica.puntos.cargandoCuadros')}</p>}
      {cuadros.tipo === 'error' && (
        <>
          <p role="alert">{t('publica.puntos.errorCuadros')}</p>
          <button type="button" onClick={() => void abrir()}>
            {t('publica.puntos.ver', { punto: punto.nombre, n: punto.total })}
          </button>
        </>
      )}
      {cuadros.tipo === 'lista' && (
        <Timelapse punto={punto} cuadros={cuadros.cuadros} borrados={borrados} />
      )}
      <Animo resultado={punto.resultado} nivel={4} />
    </li>
  );
}

/**
 * Página pública de una obra, `/obras/{cui}` (007 US1; FR-001, FR-006, FR-014). Lee solo la API
 * pública, sin cuenta ni cookies. Se carga de forma diferida: no arrastra el mapa, ONNX ni el panel.
 */
export function PaginaObra({
  cui,
  ejecutar,
}: {
  readonly cui: string;
  readonly ejecutar?: typeof fetch;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language.startsWith('es') ? 'es' : 'en';
  const pedir = ejecutar ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
  const [estado, setEstado] = useState<Estado>({ tipo: 'cargando' });

  useEffect(() => {
    let vivo = true;
    setEstado({ tipo: 'cargando' });
    void (async () => {
      try {
        const r = await pedir(`/api/v1/publica/obras/${encodeURIComponent(cui)}?lang=${lang}`);
        if (r.status === 404) {
          if (vivo) setEstado({ tipo: 'noEncontrada' });
          return;
        }
        if (!r.ok) throw new Error('respuesta');
        const vista = (await r.json()) as VistaObraPublica;
        if (vivo) setEstado({ tipo: 'lista', vista });
      } catch {
        if (vivo) setEstado({ tipo: 'error' });
      }
    })();
    return () => {
      vivo = false;
    };
    // `pedir` se rehace en cada render y solo envuelve `fetch`.
  }, [cui, lang, ejecutar]);

  return (
    <div className="vecinos">
      <Cabecera />
      <main className="pagina-obra">
        {estado.tipo === 'cargando' && <p role="status">{t('publica.cargando')}</p>}
        {estado.tipo === 'error' && <p role="alert">{t('publica.error')}</p>}
        {estado.tipo === 'noEncontrada' && (
          <>
            <h1>{t('publica.noEncontrada')}</h1>
            <p>{t('publica.noEncontradaAyuda')}</p>
            <p>
              <Enlace href="/">{t('publica.volverInicio')}</Enlace>
            </p>
          </>
        )}
        {estado.tipo === 'lista' && <ContenidoObra vista={estado.vista} ejecutar={pedir} />}
      </main>
      <Pie />
    </div>
  );
}

function ContenidoObra({
  vista,
  ejecutar,
}: {
  readonly vista: VistaObraPublica;
  readonly ejecutar: typeof fetch;
}) {
  const { t, i18n } = useTranslation();
  const { obra, ficha, puntos } = vista;
  return (
    <>
      {obra.demostracion === true && <FranjaDemostracion />}
      <h1>{obra.nombre}</h1>
      <p className="obra-datos">
        <ChipCui cui={obra.cui} />{' '}
        <span>{t('publica.municipalidad', { nombre: obra.municipalidad })}</span>
      </p>
      {obra.estado === 'terminada' ? (
        <section aria-label={t('publica.terminada')}>
          <p>
            <Insignia tono={TONO_OK}>{t('publica.terminada')}</Insignia>
          </p>
          <p>{t('publica.terminadaTexto')}</p>
        </section>
      ) : (
        <p>{t('publica.invitacion')}</p>
      )}

      <section aria-label={t('publica.ficha.titulo')}>
        <h2>{t('publica.ficha.titulo')}</h2>
        {ficha && (
          <div className="avance">
            <p className="avance-cifra">
              <span className="avance-numero">{`${ficha.avancePct} %`}</span>{' '}
              <span>{t('publica.ficha.avance')}</span>
            </p>
            <BarraAvance valor={ficha.avancePct} max={100} etiqueta={t('publica.ficha.avance')} />
            <p className="linea-tiempo">
              <span>{fechaCalendario(ficha.plazoInicio, i18n.language)}</span>
              <span aria-hidden={true}>→</span>
              <span>{fechaCalendario(ficha.plazoFin, i18n.language)}</span>
            </p>
          </div>
        )}
        {ficha ? (
          <dl className="cuadricula-datos">
            <dt>{t('publica.ficha.queSeConstruye')}</dt>
            <dd>{ficha.queSeConstruye}</dd>
            <dt>{t('publica.ficha.ejecutor')}</dt>
            <dd>{ficha.ejecutor}</dd>
            <dt>{t('publica.ficha.monto')}</dt>
            <dd>{monto(ficha.monto, ficha.moneda, i18n.language)}</dd>
            <dt>{t('publica.ficha.plazo')}</dt>
            <dd>
              {t('publica.ficha.plazoRango', {
                inicio: fechaCalendario(ficha.plazoInicio, i18n.language),
                fin: fechaCalendario(ficha.plazoFin, i18n.language),
              })}
            </dd>
            <dt>{t('publica.ficha.fuente')}</dt>
            <dd>{ficha.fuente}</dd>
          </dl>
        ) : (
          <p>{t('publica.ficha.noDisponible')}</p>
        )}
        {ficha && (
          <p>{t('publica.ficha.datosAl', { fecha: fechaLima(ficha.datosAl, i18n.language) })}</p>
        )}
      </section>

      <Animo resultado={vista.resultado} nivel={2} />

      <Suspense fallback={null}>
        <Metas metas={vista.metas} />
      </Suspense>

      <section aria-label={t('publica.puntos.titulo')}>
        <h2>{t('publica.puntos.titulo')}</h2>
        {puntos.length === 0 ? (
          <p>{t('publica.puntos.sinPuntos')}</p>
        ) : (
          <ul>
            {puntos.map((punto) => (
              <PuntoObra
                key={punto.codigo}
                cui={obra.cui}
                punto={punto}
                borrados={vista.borrados}
                ejecutar={ejecutar}
              />
            ))}
          </ul>
        )}
      </section>

      <Respuestas respuestas={vista.respuestas} municipalidad={obra.municipalidad} />
      <PreguntasFrecuentes preguntas={vista.preguntasFrecuentes} />

      {/* Siempre con su fecha (FR-011): un dato viejo servido por la caché nunca pasa por nuevo. */}
      <footer>
        <p>
          {t('publica.generadaEn', { fecha: fechaLima(vista.generadaEn, i18n.language, true) })}
        </p>
      </footer>
    </>
  );
}
