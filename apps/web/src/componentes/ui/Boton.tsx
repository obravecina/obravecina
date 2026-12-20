import type { ButtonHTMLAttributes } from 'react';

export type VarianteBoton = 'primario' | 'secundario' | 'peligro';

export function Boton({
  variante = 'primario',
  type = 'button',
  className,
  ...resto
}: { variante?: VarianteBoton } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...resto}
      type={type}
      className={`boton boton-${variante}${className ? ` ${className}` : ''}`}
    />
  );
}
