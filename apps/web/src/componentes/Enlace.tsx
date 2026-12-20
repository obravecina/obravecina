import { useSyncExternalStore, type ReactNode } from 'react';

/** Cambia de pantalla sin recargar: la PWA tiene pocas rutas y no necesita un enrutador. */
export function navegar(ruta: string): void {
  window.history.pushState(null, '', ruta);
  window.dispatchEvent(new PopStateEvent('popstate'));
}

function suscribir(avisar: () => void) {
  window.addEventListener('popstate', avisar);
  return () => window.removeEventListener('popstate', avisar);
}

export function useRuta(): string {
  return useSyncExternalStore(suscribir, () => window.location.pathname);
}

export function Enlace({
  href,
  children,
  className,
  actual,
}: {
  href: string;
  children: ReactNode;
  className?: string;
  /** Marca el enlace de la página actual (`aria-current="page"`). */
  actual?: boolean;
}) {
  return (
    <a
      href={href}
      className={className}
      aria-current={actual ? 'page' : undefined}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey) return;
        e.preventDefault();
        navegar(href);
      }}
    >
      {children}
    </a>
  );
}
