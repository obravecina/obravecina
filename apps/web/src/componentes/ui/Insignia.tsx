import type { ReactNode } from 'react';

export type TonoInsignia = 'neutra' | 'oficial' | 'alerta' | 'ok' | 'ia';

/** El texto siempre se ve: el color nunca es la única señal. */
export function Insignia({
  tono = 'neutra',
  ayuda,
  children,
}: {
  tono?: TonoInsignia;
  ayuda?: string | undefined;
  children: ReactNode;
}) {
  return (
    <span
      role={ayuda ? 'note' : undefined}
      title={ayuda}
      aria-label={ayuda}
      className={`insignia-ui insignia-${tono}`}
    >
      {children}
    </span>
  );
}
