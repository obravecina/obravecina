import { numeroVigente, parametro } from '@obravecina/domain';
import { perfilDe } from '@obravecina/domain/paises';
import { useTranslation } from 'react-i18next';
import { Enlace } from '../componentes/Enlace.js';

function Puntos({ horas }: { horas: number }) {
  const { t } = useTranslation();
  const horasHuella = numeroVigente('opinion.huella_red_horas');
  return (
    <ul>
      <li>{t('privacidad.aviso.ubicacion')}</li>
      <li>{t('privacidad.aviso.cola', { horas })}</li>
      <li>{t('privacidad.aviso.difuminado')}</li>
      <li>{t('privacidad.aviso.identificador')}</li>
      <li>{t('privacidad.aviso.huellaRed', { horas: horasHuella })}</li>
    </ul>
  );
}

/** Aviso breve antes de la primera captura (FR-019). */
export function AvisoPrivacidad({ horas, onAceptar }: { horas: number; onAceptar: () => void }) {
  const { t } = useTranslation();
  return (
    <section className="aviso-privacidad">
      <h2>{t('privacidad.aviso.titulo')}</h2>
      <Puntos horas={horas} />
      <p>
        <Enlace href="/privacidad">
          {t('privacidad.aviso.politica', { ley: perfilDe().leyDatos })}
        </Enlace>
      </p>
      <button type="button" onClick={onAceptar}>
        {t('privacidad.aviso.aceptar')}
      </button>
    </section>
  );
}

/** `/privacidad`. Sin un punto a la vista, la política da el plazo más largo que permite el catálogo. */
export function PaginaPrivacidad() {
  const { t } = useTranslation();
  const p = parametro('captura.envio_pendiente_max_horas');
  return (
    <main>
      <h1>{t('privacidad.pagina.titulo')}</h1>
      <p>{t('privacidad.pagina.intro', { ley: perfilDe().leyDatos })}</p>
      <Puntos horas={p.tipo === 'texto' ? 0 : p.max} />
    </main>
  );
}
