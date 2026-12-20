import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { normalizarCodigoCaso, formatearCodigoCaso } from '@obravecina/domain';
import { Aviso, Vacio } from '../componentes/ui/index.js';
import { IDIOMAS, esIdioma } from '../i18n/index.js';
import { DetalleCaso } from './DetalleCaso.js';
import {
  consultarCasos,
  quitarMiCaso,
  refrescarMisCasos,
  type CasoConsultado,
  type MiCaso,
} from './mis-casos.js';

/** `/casos`: lo que este teléfono recuerda de sus preguntas y su estado (006 FR-002, FR-003). */
export function MisCasos({
  fabrica = indexedDB,
  ejecutar,
}: {
  fabrica?: IDBFactory;
  ejecutar?: typeof fetch;
}) {
  const { t, i18n } = useTranslation();
  const [lista, setLista] = useState<readonly MiCaso[]>();
  const [sinConexion, setSinConexion] = useState(false);
  const [codigo, setCodigo] = useState('');
  const [invalido, setInvalido] = useState(false);
  const [otro, setOtro] = useState<CasoConsultado | 'error'>();
  const [abierto, setAbierto] = useState<{ id: string; caso: CasoConsultado | 'error' }>();

  useEffect(() => {
    let vivo = true;
    void refrescarMisCasos(fabrica, ejecutar).then((r) => {
      if (!vivo) return;
      setLista(r.lista);
      setSinConexion(!r.actualizado);
    });
    return () => {
      vivo = false;
    };
  }, [fabrica, ejecutar]);

  async function consultar(e: FormEvent) {
    e.preventDefault();
    setOtro(undefined);
    const normal = normalizarCodigoCaso(codigo);
    setInvalido(normal === null);
    if (normal === null) return;
    const [r] = (await consultarCasos([formatearCodigoCaso(normal)], ejecutar)) ?? [];
    setOtro(r ?? 'error');
  }

  async function ver(c: MiCaso) {
    const [r] = (await consultarCasos([c.codigo], ejecutar)) ?? [];
    setAbierto({ id: c.id, caso: r ?? 'error' });
  }

  async function quitar(id: string) {
    await quitarMiCaso(id, fabrica);
    setLista((l) => l?.filter((c) => c.id !== id));
  }

  const lang = esIdioma(i18n.language) ? IDIOMAS[i18n.language].htmlLang : undefined;
  const fecha = (iso: string) => new Date(iso).toLocaleDateString(lang, { dateStyle: 'medium' });
  return (
    <main>
      <h1>{t('caso.mis.titulo')}</h1>
      {sinConexion && <Aviso vivo>{t('caso.mis.sinConexion')}</Aviso>}
      {lista?.length === 0 && <Vacio titulo={t('caso.mis.vacia')} />}
      <ul>
        {lista?.map((c) => (
          <li key={c.id}>
            {t('caso.mis.item', { obra: c.cui, fecha: fecha(c.enviadoEn), codigo: c.codigo })}
            {c.estado && (
              <p>
                {t(`caso.estado.${c.estado}`)}
                {c.vencido && c.ultimaActualizacionEn && (
                  <> {t('caso.vencido', { fecha: fecha(c.ultimaActualizacionEn) })}</>
                )}
              </p>
            )}
            {c.estado && c.estado !== 'no_encontrado' && (
              <button type="button" onClick={() => void ver(c)}>
                {t('caso.mis.ver')}
              </button>
            )}
            {abierto?.id === c.id && abierto.caso === 'error' && (
              <p role="alert">{t('caso.mis.sinConexion')}</p>
            )}
            {abierto?.id === c.id && abierto.caso !== 'error' && (
              <DetalleCaso
                key={abierto.caso.ultimaActualizacionEn}
                caso={abierto.caso}
                codigo={c.codigo}
                {...(ejecutar && { ejecutar })}
              />
            )}
            {c.estado === 'no_encontrado' && (
              <button type="button" onClick={() => void quitar(c.id)}>
                {t('caso.mis.quitar')}
              </button>
            )}
          </li>
        ))}
      </ul>

      <h2>{t('caso.mis.otro.titulo')}</h2>
      <form onSubmit={(e) => void consultar(e)}>
        <label>
          {t('caso.mis.otro.etiqueta')}
          <input
            value={codigo}
            onChange={(e) => setCodigo(e.target.value)}
            autoComplete="off"
            spellCheck={false}
          />
        </label>{' '}
        <button type="submit">{t('caso.mis.otro.consultar')}</button>
      </form>
      {invalido && <p role="alert">{t('caso.mis.otro.invalido')}</p>}
      {otro === 'error' && <p role="alert">{t('caso.mis.sinConexion')}</p>}
      {otro && otro !== 'error' && (
        <DetalleCaso
          caso={otro}
          codigo={formatearCodigoCaso(normalizarCodigoCaso(codigo) ?? '')}
          {...(ejecutar && { ejecutar })}
        />
      )}
    </main>
  );
}
