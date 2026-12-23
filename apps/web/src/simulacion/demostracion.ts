import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

export function useMarcaPublica(cui?: string) {
  const { i18n } = useTranslation();
  // La marca es independiente del idioma. Usamos el inicial para no reiniciar la cámara al cambiarlo.
  const [lang] = useState(() => (i18n.language === 'es' ? 'es' : 'en'));
  const [respuesta, guardar] = useState<{ cui: string; permitido: boolean }>();
  useEffect(() => {
    guardar(undefined);
    if (!cui) return;
    let vigente = true;
    async function comprobar(codigo: string) {
      let permitido = false;
      try {
        if (navigator.onLine !== false) {
          const r = await fetch(
            `/api/v1/publica/obras/${encodeURIComponent(codigo)}?lang=${lang}`,
            {
              cache: 'no-store',
            },
          );
          permitido = r.ok && (await r.json())?.obra?.demostracion === true;
        }
      } catch {
        /* Sin confirmación no se habilita la cámara. */
      }
      if (vigente) guardar({ cui: codigo, permitido });
    }
    void comprobar(cui);
    return () => {
      vigente = false;
    };
  }, [cui, lang]);
  if (!cui) return false;
  return respuesta?.cui === cui ? respuesta.permitido : undefined;
}
export function useEsDemostracion(cui?: string) {
  return useMarcaPublica(cui) === true;
}
