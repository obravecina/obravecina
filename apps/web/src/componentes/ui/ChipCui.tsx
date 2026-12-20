import { useTranslation } from 'react-i18next';

export function ChipCui({ cui }: { cui: string }) {
  const { t } = useTranslation();
  return (
    <span className="chip-cui" aria-label={t('ui.cui', { cui })}>
      {cui}
    </span>
  );
}
