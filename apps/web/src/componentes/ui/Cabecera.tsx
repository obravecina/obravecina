import type { ReactNode } from 'react';
import { SelectorIdioma } from '../SelectorIdioma.js';
import { Marca } from './Marca.js';

/** Cabecera de la app: marca, navegación y selector de idioma (siempre visible). */
export function Cabecera({ children }: { children?: ReactNode }) {
  return (
    <header className="cabecera sobre-oscuro">
      <div className="cabecera-contenido">
        <Marca />
        {children}
        <SelectorIdioma />
      </div>
    </header>
  );
}
