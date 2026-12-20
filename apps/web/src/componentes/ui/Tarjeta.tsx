import type { ReactNode } from 'react';
import { Enlace } from '../Enlace.js';

/** Tarjeta con encabezado; si hay `href`, todo el título es el enlace. */
export function Tarjeta({
  titulo,
  nivel = 2,
  href,
  children,
}: {
  titulo: string;
  nivel?: 2 | 3;
  href?: string;
  children?: ReactNode;
}) {
  const Encabezado = nivel === 2 ? 'h2' : 'h3';
  return (
    <article className="tarjeta">
      <Encabezado>{href ? <Enlace href={href}>{titulo}</Enlace> : titulo}</Encabezado>
      {children}
    </article>
  );
}
