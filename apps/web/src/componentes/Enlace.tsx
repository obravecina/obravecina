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

export function Enlace({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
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
