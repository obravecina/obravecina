import { useTranslation } from 'react-i18next';
import type { MetaWeb } from './tipos.js';

/**
 * Metas del barrio (007 US3; FR-007): solo números y una clave del catálogo. Cada meta aparece
 * únicamente cuando la API la trae (es decir, cuando se cumple) y ninguna nombra a una persona.
 */
export function Metas({ metas }: { readonly metas: readonly MetaWeb[] }) {
  const { t } = useTranslation();
  if (metas.length === 0) return null;
  return (
    <ul className="publica-metas">
      {metas.map((m) => {
        let texto: string;
        if (m.tipo === 'racha_semanas') {
          texto = t('publica.metas.racha_semanas', { count: m.valor });
        } else if (m.tipo === 'puntos_con_foto_semana') {
          texto =
            m.total === undefined || m.total === m.valor
              ? t('publica.metas.puntos_con_foto_semana', { count: m.valor })
              : t('publica.metas.puntos_con_foto_semana_parcial', {
                  valor: m.valor,
                  total: m.total,
                });
        } else {
          texto = t('publica.metas.respuestas_publicadas', { count: m.valor });
        }
        return <li key={m.tipo}>{texto}</li>;
      })}
    </ul>
  );
}

export default Metas;
