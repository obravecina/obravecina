import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { IDIOMAS, esIdioma } from '../i18n/index.js';
import { Vacio } from '../componentes/ui/index.js';
import { borrar, listar, type PendienteVisible } from './cola.js';

/** `/pendientes` (FR-018): el vecino ve las fotos que esperan señal y puede borrarlas. */
export function Pendientes({ fabrica = indexedDB }: { fabrica?: IDBFactory }) {
  const { t, i18n } = useTranslation();
  const [fotos, setFotos] = useState<PendienteVisible[]>();
  const cargar = () => void listar(fabrica).then(setFotos);
  useEffect(cargar, [fabrica]);

  const lang = esIdioma(i18n.language) ? IDIOMAS[i18n.language].htmlLang : undefined;
  const fecha = (iso: string) =>
    new Date(iso).toLocaleString(lang, { dateStyle: 'medium', timeStyle: 'short' });
  return (
    <main>
      <h1>{t('pendientes.titulo')}</h1>
      {fotos?.length === 0 && <Vacio titulo={t('pendientes.vacia')} />}
      <ul>
        {fotos?.map((f) => (
          <li key={f.id}>
            {t(f.tipo === 'propuesta' ? 'pendientes.propuesta' : 'pendientes.foto', {
              codigo: f.puntoCodigo,
              obra: f.puntoCodigo,
              tomada: fecha(f.capturadaEn),
              vence: fecha(f.venceEn),
            })}{' '}
            <button type="button" onClick={() => void borrar(f.id, fabrica).then(cargar)}>
              {f.tipo === 'propuesta'
                ? t('pendientes.borrarPropuesta', { obra: f.puntoCodigo })
                : t('pendientes.borrar', { codigo: f.puntoCodigo })}
            </button>
          </li>
        ))}
      </ul>
    </main>
  );
}
