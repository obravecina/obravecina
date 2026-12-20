import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { normalizarCodigoPropuesta } from '@obravecina/domain';
import { Enlace } from '../componentes/Enlace.js';
import { Aviso, Vacio } from '../componentes/ui/index.js';
import { IDIOMAS, esIdioma } from '../i18n/index.js';
import {
  consultarEstados,
  refrescarMisPropuestas,
  type EstadoConocido,
  type EstadoConsultado,
  type MiPropuesta,
} from './mis-propuestas.js';

const CON_ENLACE: readonly EstadoConocido[] = ['aprobada', 'ajustada', 'fusionada', 'archivada'];

/** Estado y, si corresponde, motivo y enlace. Nunca muestra foto, motivo ni ubicación (FR-010). */
function Estado({
  estado,
  motivoRechazo,
  puntoCodigo,
  puntoNombre,
}: {
  readonly estado: EstadoConocido;
  readonly motivoRechazo?: string | undefined;
  readonly puntoCodigo?: string | undefined;
  readonly puntoNombre?: string | undefined;
}) {
  const { t } = useTranslation();
  return (
    <>
      <p>{t('propuesta.mis.estadoEtiqueta', { estado: t(`propuesta.mis.estado.${estado}`) })}</p>
      {estado === 'rechazada' && motivoRechazo && (
        <p>
          {t('propuesta.mis.motivo', {
            motivo: t(`propuesta.mis.rechazo.${motivoRechazo}` as 'propuesta.mis.rechazo.otro'),
          })}
        </p>
      )}
      {CON_ENLACE.includes(estado) && puntoCodigo && (
        <p>
          <Enlace href={`/p/${encodeURIComponent(puntoCodigo)}`}>
            {t('propuesta.mis.verPunto', { nombre: puntoNombre ?? puntoCodigo })}
          </Enlace>
        </p>
      )}
    </>
  );
}

/** `/propuestas`: lo que este teléfono recuerda de sus propuestas y su estado (FR-005, FR-010, FR-021). */
export function MisPropuestas({
  fabrica = indexedDB,
  ejecutar,
}: {
  fabrica?: IDBFactory;
  ejecutar?: typeof fetch;
}) {
  const { t, i18n } = useTranslation();
  const [lista, setLista] = useState<readonly MiPropuesta[]>();
  const [sinConexion, setSinConexion] = useState(false);
  const [codigo, setCodigo] = useState('');
  const [invalido, setInvalido] = useState(false);
  const [consultada, setConsultada] = useState<EstadoConsultado | 'error'>();

  useEffect(() => {
    let vivo = true;
    void refrescarMisPropuestas(fabrica, ejecutar).then((r) => {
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
    setConsultada(undefined);
    const normal = normalizarCodigoPropuesta(codigo);
    setInvalido(normal === null);
    if (normal === null) return;
    const [r] = (await consultarEstados([normal], ejecutar)) ?? [];
    setConsultada(r ?? 'error');
  }

  const lang = esIdioma(i18n.language) ? IDIOMAS[i18n.language].htmlLang : undefined;
  const fecha = (iso: string) => new Date(iso).toLocaleDateString(lang, { dateStyle: 'medium' });
  return (
    <main>
      <h1>{t('propuesta.mis.titulo')}</h1>
      {sinConexion && <Aviso vivo>{t('propuesta.mis.sinConexion')}</Aviso>}
      {lista?.length === 0 && <Vacio titulo={t('propuesta.mis.vacia')} />}
      <ul>
        {lista?.map((p) => (
          <li key={p.id}>
            {p.codigo
              ? t('propuesta.mis.conCodigo', {
                  obra: p.cui,
                  fecha: fecha(p.enviadaEn),
                  codigo: p.codigo,
                })
              : t('propuesta.mis.sinCodigo', { obra: p.cui, fecha: fecha(p.enviadaEn) })}
            {p.noAceptada && (
              <>
                {' '}
                {t(`errores.propuestas.${p.noAceptada}` as 'errores.propuestas.pedido_invalido')}
              </>
            )}
            {p.estado && (
              <Estado
                estado={p.estado}
                motivoRechazo={p.motivoRechazo}
                puntoCodigo={p.puntoCodigo}
                puntoNombre={p.puntoNombre}
              />
            )}
          </li>
        ))}
      </ul>

      <h2>{t('propuesta.mis.otro.titulo')}</h2>
      <form onSubmit={(e) => void consultar(e)}>
        <label>
          {t('propuesta.mis.otro.etiqueta')}
          <input
            value={codigo}
            onChange={(e) => setCodigo(e.target.value)}
            autoComplete="off"
            spellCheck={false}
          />
        </label>{' '}
        <button type="submit">{t('propuesta.mis.otro.consultar')}</button>
      </form>
      {invalido && <p role="alert">{t('propuesta.mis.otro.invalido')}</p>}
      {consultada === 'error' && <p role="alert">{t('propuesta.mis.sinConexion')}</p>}
      {consultada && consultada !== 'error' && (
        <Estado
          estado={consultada.estado}
          motivoRechazo={consultada.motivoRechazo}
          puntoCodigo={consultada.punto?.codigo}
          puntoNombre={consultada.punto?.nombrePublico}
        />
      )}
    </main>
  );
}
