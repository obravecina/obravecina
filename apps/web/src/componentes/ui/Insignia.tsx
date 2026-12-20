import type { ReactNode } from 'react';

export type TonoInsignia = 'neutra' | 'oficial' | 'alerta' | 'ok' | 'ia';

/** El texto siempre se ve: el color nunca es la única señal. */
export function Insignia({
  tono = 'neutra',
  children,
}: {
  tono?: TonoInsignia;
  children: ReactNode;
}) {
  return <span className={`insignia-ui insignia-${tono}`}>{children}</span>;
}
