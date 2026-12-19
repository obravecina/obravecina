import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { detectarSensible, LISTA_POR_DEFECTO, numeroVigente } from '@obravecina/domain';
import { Enlace } from '../componentes/Enlace.js';
import { tokenDispositivo } from '../dispositivo/token.js';
import { IDIOMAS, esIdioma } from '../i18n/index.js';
import { CLAVE_CASO_ANTERIOR } from './DetalleCaso.js';
import { Denuncia } from './Denuncia.js';
import { Emergencia, Telefonos } from './Emergencia.js';
import { TELEFONOS_EMERGENCIA } from './canales.js';
import { guardarFichaCaso, guardarMiCaso, leerFichaCaso, type FichaGuardada } from './mis-casos.js';

interface Creado {
  readonly codigo: string;
  readonly estado: 'en_revision' | 'atencion_personal';
  readonly requierePersona: boolean;
  readonly mostrarEmergencia: boolean;
  readonly mostrarCanalDenuncia: boolean;
  readonly ficha: FichaGuardada | null;
}

function Ficha({ ficha }: { readonly ficha: FichaGuardada | null | undefined }) {
  const { t, i18n } = useTranslation();
  const lang = esIdioma(i18n.language) ? IDIOMAS[i18n.language].htmlLang : undefined;
  const dia = (iso: string) => new Date(iso).toLocaleDateString(lang, { dateStyle: 'medium' });
  if (!ficha) return <p>{t('caso.ficha.noDisponible')}</p>;
  const monto = new Intl.NumberFormat(lang, { style: 'currency', currency: ficha.moneda }).format(
    ficha.monto,
  );
  return (
    <section aria-label={t('caso.ficha.titulo')}>
      <h2>{t('caso.ficha.titulo')}</h2>
      <ul>
        <li>{t('caso.ficha.queSeConstruye', { valor: ficha.queSeConstruye })}</li>
        <li>{t('caso.ficha.ejecutor', { valor: ficha.ejecutor })}</li>
        <li>{t('caso.ficha.monto', { monto })}</li>
        <li>
          {t('caso.ficha.plazo', { inicio: dia(ficha.plazoInicio), fin: dia(ficha.plazoFin) })}
        </li>
        <li>{t('caso.ficha.avance', { pct: ficha.avancePct })}</li>
        <li>{t('caso.ficha.fuente', { valor: ficha.fuente })}</li>
      </ul>
      <p>{t('caso.ficha.datosAl', { fecha: dia(ficha.datosAl) })}</p>
    </section>
  );
}

/**
 * `/obras/:cui/preguntar`: paso 1 con tres botones (Emergencia, Denuncia, Consulta; sin campo de
 * texto antes de elegir, FR-008), formulario, envío y código (006 US1 y US4; FR-001, FR-004,
 * FR-009, FR-011, FR-019). Emergencia y Denuncia muestran sus teléfonos o canal antes del
 * formulario y no guardan nada hasta que el vecino sigue. El token y el código no van en la URL;
 * el código solo se guarda en «Mis casos».
 */
type Paso = 'elegir' | 'emergencia' | 'denuncia' | 'formulario';
type Via = 'emergencia' | 'denuncia' | 'consulta';

export function Preguntar({ cui, ejecutar }: { cui: string; ejecutar?: typeof fetch }) {
  const { t } = useTranslation();
  const max = numeroVigente('caso.pregunta_max_caracteres');
  const [paso, setPaso] = useState<Paso>('elegir');
  const [via, setVia] = useState<Via>('consulta');
  const [texto, setTexto] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string>();
  const [creado, setCreado] = useState<Creado>();
  const [copiado, setCopiado] = useState(false);
  const [fichaGuardada, setFichaGuardada] = useState<FichaGuardada | undefined>();
  // D-89: el caso cerrado deja su código aquí al elegir «Hacer una pregunta nueva».
  const [anterior] = useState(() => sessionStorage.getItem(CLAVE_CASO_ANTERIOR) ?? undefined);
  useEffect(() => sessionStorage.removeItem(CLAVE_CASO_ANTERIOR), []);

  useEffect(() => {
    void leerFichaCaso(cui).then(setFichaGuardada);
  }, [cui]);

  const peligro =
    via === 'consulta' &&
    texto.trim().length > 0 &&
    detectarSensible(texto, LISTA_POR_DEFECTO).resultado === 'peligro';

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setError(undefined);
    setEnviando(true);
    try {
      const r = await (ejecutar ?? fetch)('/api/v1/casos', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          obraCui: cui,
          via,
          pregunta: texto,
          tokenDispositivo: await tokenDispositivo(),
          ...(anterior && { casoAnteriorCodigo: anterior }),
        }),
      });
      if (!r.ok) {
        const p = (await r.json().catch(() => ({}))) as { codigo?: string };
        setError(p.codigo ?? 'pedido_invalido');
        return;
      }
      const c = (await r.json()) as Creado;
      await guardarMiCaso({ codigo: c.codigo, cui, enviadoEn: new Date().toISOString() });
      if (c.ficha) await guardarFichaCaso(cui, c.ficha);
      setCreado(c);
    } catch {
      setError('sin_conexion');
    } finally {
      setEnviando(false);
    }
  }

  async function copiar(codigo: string) {
    await navigator.clipboard.writeText(codigo);
    setCopiado(true);
  }

  if (creado) {
    return (
      <main>
        <h1>{t('caso.enviado.titulo')}</h1>
        {creado.mostrarEmergencia && (
          <>
            <p role="alert">{t('caso.enviado.emergencia')}</p>
            <Telefonos canales={TELEFONOS_EMERGENCIA} />
          </>
        )}
        {creado.mostrarCanalDenuncia && <p>{t('caso.enviado.denuncia')}</p>}
        <p>{t('caso.enviado.codigo', { codigo: creado.codigo })}</p>
        <p>{t('caso.enviado.guardalo')}</p>
        <button type="button" onClick={() => void copiar(creado.codigo)}>
          {copiado ? t('caso.enviado.copiado') : t('caso.enviado.copiar')}
        </button>
        <p role="status">{t(`caso.estado.${creado.estado}`)}</p>
        <Ficha ficha={creado.ficha ?? fichaGuardada} />
        <p>
          <Enlace href="/casos">{t('caso.enviado.verCasos')}</Enlace>
        </p>
      </main>
    );
  }

  const irAlFormulario = (v: Via) => {
    setVia(v);
    setPaso('formulario');
  };
  if (paso === 'elegir') {
    return (
      <main>
        <h1>{t('caso.titulo')}</h1>
        <p>{t('caso.obra', { cui })}</p>
        <h2>{t('caso.via.titulo')}</h2>
        <p>
          <button type="button" onClick={() => setPaso('emergencia')}>
            {t('caso.via.emergencia')}
          </button>{' '}
          {t('caso.via.ayudaEmergencia')}
        </p>
        <p>
          <button type="button" onClick={() => setPaso('denuncia')}>
            {t('caso.via.denuncia')}
          </button>{' '}
          {t('caso.via.ayudaDenuncia')}
        </p>
        <p>
          <button type="button" onClick={() => irAlFormulario('consulta')}>
            {t('caso.via.consulta')}
          </button>{' '}
          {t('caso.via.ayudaConsulta')}
        </p>
        <p>
          <Enlace href={`/obras/${encodeURIComponent(cui)}/preguntas-frecuentes`}>
            {t('caso.frecuentes.enlace')}
          </Enlace>
        </p>
        <Ficha ficha={fichaGuardada} />
      </main>
    );
  }
  if (paso === 'emergencia') {
    return (
      <Emergencia
        cui={cui}
        {...(ejecutar && { ejecutar })}
        alSeguir={() => irAlFormulario('emergencia')}
        alVolver={() => setPaso('elegir')}
      />
    );
  }
  if (paso === 'denuncia') {
    return (
      <Denuncia
        cui={cui}
        {...(ejecutar && { ejecutar })}
        alSeguir={() => irAlFormulario('denuncia')}
        alVolver={() => setPaso('elegir')}
      />
    );
  }

  return (
    <main>
      <h1>{t('caso.titulo')}</h1>
      <p>{t('caso.obra', { cui })}</p>
      {via !== 'consulta' && <p>{t('caso.avisoPersona')}</p>}
      {anterior && <p>{t('caso.reaccion.anterior', { codigo: anterior })}</p>}
      <form onSubmit={(e) => void enviar(e)}>
        <label>
          {t('caso.etiqueta')}
          <textarea
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            maxLength={max}
            rows={5}
          />
        </label>
        <p>{t('caso.contador', { n: texto.length, max })}</p>
        <p>{t('caso.avisoDatos')}</p>
        <p>{t('caso.sinContacto')}</p>
        {peligro && (
          <>
            <p role="alert">{t('caso.peligroAntes')}</p>
            <Telefonos canales={TELEFONOS_EMERGENCIA} />
          </>
        )}
        {error && (
          <p role="alert">{t(`errores.casos.${error}` as 'errores.casos.pedido_invalido')}</p>
        )}
        <button type="submit" disabled={enviando || texto.trim().length === 0}>
          {enviando ? t('caso.enviando') : t('caso.enviar')}
        </button>
      </form>
      <Ficha ficha={fichaGuardada} />
    </main>
  );
}
