import type { ReactNode } from 'react';

export function Vacio({
  titulo,
  children,
  accion,
}: {
  titulo: string;
  children?: ReactNode;
  accion?: ReactNode;
}) {
  return (
    <section className="vacio">
      <h2>{titulo}</h2>
      {children}
      {accion}
    </section>
  );
}
