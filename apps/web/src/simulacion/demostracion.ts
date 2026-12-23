import { useEffect, useState } from 'react';
export function useEsDemostracion(cui?: string) {
  const [confirmado, setConfirmado] = useState<string>();
  useEffect(() => {
    setConfirmado(undefined);
    if (!cui || navigator.onLine === false) return;
    let vigente = true;
    async function comprobar(codigo: string) {
      try {
        const r = await fetch('/api/v1/publica/obras/' + encodeURIComponent(codigo), {
          cache: 'no-store',
        });
        if (!r.ok) return;
        const datos = await r.json();
        if (vigente && datos?.obra?.demostracion === true) setConfirmado(codigo);
      } catch {
        /* Sin confirmación no se habilita la cámara. */
      }
    }
    void comprobar(cui);
    return () => {
      vigente = false;
    };
  }, [cui]);
  return !!cui && confirmado === cui;
}
