import type { ReactNode } from 'react';

export type TonoAviso = 'info' | 'error' | 'exito' | 'demo';

/** `vivo` lo anuncia a los lectores de pantalla: `alert` para errores, `status` para el resto. */
export function Aviso({
  tono = 'info',
  vivo = false,
  children,
}: {
  tono?: TonoAviso;
  vivo?: boolean;
  children: ReactNode;
}) {
  const rol = vivo ? (tono === 'error' ? 'alert' : 'status') : undefined;
  return (
    <div className={`aviso aviso-${tono}`} role={rol}>
      {children}
    </div>
  );
}
