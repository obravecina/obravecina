import { claveZona } from './zonas.js';
import { useCallback, useEffect, useState } from 'react';
import { centroDelArchivo, protocoloPmtiles } from './protocolo.js';
import { crearAlmacen, type AlmacenMapa, type MetadatosMapa } from './sin-conexion/almacen.js';
import { quitarCopiaLocal, usarCopiaLocal } from './sin-conexion/copia.js';
import { configMapa, type CentroMapa, type ConfigMapa } from './zona.js';

export interface FuenteMapa {
  readonly config: ConfigMapa;
  readonly listo: boolean;
  readonly almacen: AlmacenMapa | undefined;
  readonly guardado: MetadatosMapa | undefined;
  readonly centro: CentroMapa | undefined;
  readonly version: number;
  readonly guardarCopia: (blob: Blob, meta: MetadatosMapa) => void;
  readonly borrarCopia: () => void;
}

interface EstadoResuelto {
  readonly objetivo: string;
  readonly almacen: AlmacenMapa | undefined;
  readonly guardado: MetadatosMapa | undefined;
  readonly centro: CentroMapa | undefined;
}

function claveObjetivo(cfg: ConfigMapa): string {
  if (cfg.modo !== 'real') return 'demo';
  const c = cfg.centro ? `${cfg.centro.lng},${cfg.centro.lat},${cfg.centro.zoom}` : '';
  return `${cfg.pmtilesUrl}|${cfg.copia?.clave}|${c}`;
}

/**
 * Prepara la fuente del mapa antes de crear la instancia de MapLibre (011 D-164, FR-003; contrato
 * compartido con 015 D-206): abre el almacén local, restaura la copia guardada en el `Protocol`
 * único y lee el centro del archivo cuando aplica.
 */
export function useFuenteMapa(cfg: ConfigMapa): FuenteMapa {
  const [fallo, setFallo] = useState<{ zona: ConfigMapa; respaldo: ConfigMapa }>();
  const efectiva = fallo?.zona === cfg ? fallo.respaldo : cfg;
  return useFuenteEfectiva(efectiva, setFallo);
}
function useFuenteEfectiva(
  cfg: ConfigMapa,
  setFallo: (error: { zona: ConfigMapa; respaldo: ConfigMapa }) => void,
): FuenteMapa {
  const objetivo = claveObjetivo(cfg);
  const [resuelto, setResuelto] = useState<EstadoResuelto>();
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (cfg.modo !== 'real') return;
    let activo = true;
    const objetivoActual = claveObjetivo(cfg);
    void (async () => {
      const almacen = await crearAlmacen().catch(() => undefined);
      const destino = cfg.copia;
      let copia = await almacen?.leer(destino?.clave).catch(() => undefined);
      if (!copia && destino && almacen) {
        const anteriores = await almacen.listar().catch(() => []);
        const version = Math.max(
          0,
          ...anteriores.map((m) =>
            m.municipalidadId === destino.municipalidadId &&
            m.version &&
            m.version < destino.version
              ? m.version
              : 0,
          ),
        );
        if (version)
          copia = await almacen
            .leer(claveZona(destino.municipalidadId, version))
            .catch(() => undefined);
      }
      // La copia local entra al `Protocol` antes de marcar el hook como `listo`.
      if (!activo) return;
      if (copia) usarCopiaLocal(protocoloPmtiles(), cfg.pmtilesUrl, copia.blob);
      else if (destino) quitarCopiaLocal(protocoloPmtiles(), cfg.pmtilesUrl);
      const centro = cfg.centro ?? (await centroDelArchivo(cfg.pmtilesUrl));
      if (!activo) return;
      if (cfg.copia && !centro) {
        setFallo({ zona: cfg, respaldo: configMapa() });
        return;
      }
      setResuelto({
        objetivo: objetivoActual,
        almacen,
        guardado: copia?.meta,
        centro,
      });
    })();
    return () => {
      activo = false;
    };
  }, [cfg, setFallo]);

  const guardarCopia = useCallback(
    (blob: Blob, meta: MetadatosMapa) => {
      if (cfg.modo !== 'real') return;
      usarCopiaLocal(protocoloPmtiles(), cfg.pmtilesUrl, blob);
      setResuelto((prev) => (prev ? { ...prev, guardado: meta } : prev));
      setVersion((v) => v + 1);
    },
    [cfg],
  );

  const borrarCopia = useCallback(() => {
    if (cfg.modo !== 'real') return;
    // Primero la lectura remota de vuelta en el `Protocol`; después se recarga el mapa.
    quitarCopiaLocal(protocoloPmtiles(), cfg.pmtilesUrl);
    setResuelto((prev) => (prev ? { ...prev, guardado: undefined } : prev));
    setVersion((v) => v + 1);
  }, [cfg]);

  const coincide = cfg.modo === 'real' && resuelto?.objetivo === objetivo;
  return {
    config: cfg,
    listo: cfg.modo !== 'real' || coincide,
    almacen: coincide ? resuelto.almacen : undefined,
    guardado: coincide ? resuelto.guardado : undefined,
    centro: coincide ? resuelto.centro : undefined,
    version,
    guardarCopia,
    borrarCopia,
  };
}
