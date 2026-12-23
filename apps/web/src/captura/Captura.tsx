import { Enlace } from '../componentes/Enlace.js';
import { MinimapaPMTiles } from '../mapa/MinimapaPMTiles.js';
import { useAreasObra } from '../mapa/areas.js';
import { estadoUbicacion, distanciaAlPunto } from '../mapa/ubicacion.js';
import type { Ajuste } from '../workers/alineacion.worker.js';
import {
  cardinal,
  DisparadorEstable,
  alineado,
  dentroDelRadio,
  manualDisponible,
  type LecturaGuia,
  type ModoGuia,
  type PosicionMedida,
} from '@obravecina/domain';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  anotarCaptura,
  encolar,
  guardarOpinion,
  pedirEnvioEnSegundoPlano,
  type OpinionPendiente,
} from '../cola/cola.js';
import { guardarPendiente } from '../cola/pendientes-difuminar.js';
import { enviarEntrada } from '../cola/envio.js';
import { ExplicacionPermisos } from '../componentes/ExplicacionPermisos.js';
import { tokenDispositivo } from '../dispositivo/token.js';
import { AvisoPrivacidad } from '../privacidad/AvisoPrivacidad.js';
import { aceptarAviso, avisoAceptado } from '../privacidad/privacidad.js';
import type { PuntoPublico } from '../punto/punto.js';
import {
  pedirPermisoOrientacion,
  useSensores,
  type PermisoOrientacion,
} from '../sensores/sensores.js';
import { prepararDifuminado } from '../difuminado/cliente.js';
import { placasBajoMetaPublicado } from '../difuminado/detectores.js';
import { Revision, type FotoProtegida } from '../difuminado/Revision.js';
import { Opinion, YaOpino } from '../opinion/Opinion.js';

const CODIGOS_CAPTURA = [
  'punto_no_encontrado',
  'punto_inactivo',
  'fuera_del_radio',
  'ya_capturado_hoy',
  'captura_vencida',
  'pedido_invalido',
  'captura_no_encontrada',
  'archivo_no_recibido',
] as const;

type CodigoCaptura = (typeof CODIGOS_CAPTURA)[number];

function esCodigoCaptura(valor: unknown): valor is CodigoCaptura {
  return typeof valor === 'string' && (CODIGOS_CAPTURA as readonly string[]).includes(valor);
}

type Resultado =
  | 'captura.enviando'
  | 'captura.enviada'
  | 'captura.pendiente'
  | 'captura.rechazada'
  | 'captura.sinDifuminado'
  | 'captura.camaraNoDisponible'
  | `errores.captura.${CodigoCaptura}`
  | `errores.difuminado.${
      'modelo_no_carga' | 'huella_invalida' | 'fallo_deteccion' | 'fallo_codificacion'}`;

type Paso =
  | { readonly tipo: 'cargando' | 'privacidad' | 'permisos' | 'camara' }
  | { readonly tipo: 'no_disponible'; readonly motivo: 'ya_capturado_hoy' | 'punto_inactivo' }
  | { readonly tipo: 'revision'; readonly toma: Toma }
  | { readonly tipo: 'pendiente'; readonly toma: Toma; readonly motivo: MotivoPendiente }
  | { readonly tipo: 'resultado'; readonly clave: Resultado };

type MotivoPendiente =
  'modelo_no_carga' | 'huella_invalida' | 'fallo_deteccion' | 'fallo_codificacion';

interface Toma {
  readonly foto: Blob;
  readonly capturaManual: boolean;
  readonly modoGuia: ModoGuia;
  readonly ubicacion: PosicionMedida;
  readonly capturadaEn: Date;
}

/**
 * `/p/:codigo/captura` (contracts/pantallas.md): aviso de privacidad (FR-019), límite diario
 * antes de la cámara (FR-017), explicación de permisos (FR-013) y aviso fijo de no ingresar a la
 * obra (FR-005). La foto pasa por el difuminado y, sin red, va a la cola (FR-012, FR-018).
 */
export function Captura({ punto, acciones }: { punto: PuntoPublico; acciones?: React.ReactNode }) {
  const { t } = useTranslation();
  const [paso, setPaso] = useState<Paso>({ tipo: 'cargando' });
  const [permisoOrientacion, setPermisoOrientacion] = useState<PermisoOrientacion>('no_requerido');
  const [placasBajoMeta, setPlacasBajoMeta] = useState(false);
  const [yaOpino, setYaOpino] = useState(false);
  const [capturaId, setCapturaId] = useState<string | null>(null);
  const permisoPedido = useRef(false);
  const tomaRevision = useRef<Toma | undefined>(undefined);
  const colaParaOpinion = useRef<{
    id: string;
    entrada: Parameters<typeof encolar>[0];
  } | null>(null);

  const alErrorDifuminado = useCallback(
    (motivo: MotivoPendiente) => {
      const toma = tomaRevision.current;
      if (!toma) return;
      void guardarPendiente({
        puntoCodigo: punto.codigo,
        capturadaEn: toma.capturadaEn,
        foto: toma.foto,
        ultimoError: motivo,
        modoGuia: toma.modoGuia,
        capturaManual: toma.capturaManual,
        ubicacion: toma.ubicacion,
      })
        .catch(() => undefined)
        .then(() => {
          window.dispatchEvent(new Event('pendientes-difuminar'));
          setPaso({ tipo: 'pendiente', toma, motivo });
        });
    },
    [punto.codigo],
  );

  useEffect(() => {
    void placasBajoMetaPublicado().then(setPlacasBajoMeta);
  }, []);

  async function verificar() {
    try {
      const r = await fetch('/api/v1/capturas/disponibilidad', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          puntoCodigo: punto.codigo,
          tokenDispositivo: await tokenDispositivo(),
        }),
      });
      if (r.ok) {
        const d = (await r.json()) as {
          disponible: boolean;
          motivo?: 'ya_capturado_hoy' | 'punto_inactivo';
          yaOpino?: boolean;
        };
        setYaOpino(d.yaOpino === true);
        if (!d.disponible) {
          setPaso({ tipo: 'no_disponible', motivo: d.motivo ?? 'ya_capturado_hoy' });
          return;
        }
      }
    } catch {
      // Sin red se sigue: el servidor vuelve a aplicar el límite al recibir la foto.
    }
    setPaso({ tipo: 'permisos' });
  }

  useEffect(() => {
    void avisoAceptado()
      .catch(() => false)
      .then((ok) => (ok ? verificar() : setPaso({ tipo: 'privacidad' })));
  }, []);

  function tomada(toma: Toma) {
    tomaRevision.current = toma;
    setPaso({ tipo: 'revision', toma });
  }

  async function enviarProtegida(toma: Toma, protegida: FotoProtegida) {
    setPaso({ tipo: 'resultado', clave: 'captura.enviando' });
    const foto = protegida.foto;
    const entrada = {
      ...toma,
      puntoCodigo: punto.codigo,
      foto,
      zonasAuto: protegida.zonasAuto,
      zonasVecino: protegida.zonasVecino,
      versionDetectoresTel: protegida.versionDetectoresTel,
      placasBajoMeta: protegida.placasBajoMeta,
    };
    let codigo: CodigoCaptura | undefined;
    let idConfirmado: string | undefined;
    const r = navigator.onLine
      ? await enviarEntrada(
          { ...entrada, capturadaEn: toma.capturadaEn.toISOString() },
          await tokenDispositivo(),
          {
            desdeCola: false,
            onCapturaId: (id) => {
              idConfirmado = id;
            },
            fetch: async (url, init) => {
              const respuesta = await fetch(url, init);
              if (!respuesta.ok) {
                try {
                  const cuerpo = (await respuesta.clone().json()) as { codigo?: unknown };
                  if (esCodigoCaptura(cuerpo.codigo)) codigo = cuerpo.codigo;
                } catch {
                  // Sin cuerpo de problema: se muestra el aviso genérico.
                }
              }
              return respuesta;
            },
          },
        )
      : 'reintentar';
    if (r === 'reintentar') {
      const nueva = { ...entrada, difuminada: true as const };
      const id = await encolar(nueva, punto.parametros.envioPendienteMaxHoras);
      if (idConfirmado) await anotarCaptura(id, idConfirmado);
      colaParaOpinion.current = { id, entrada: nueva };
      pedirEnvioEnSegundoPlano();
    }
    if (idConfirmado) setCapturaId(idConfirmado);
    const claves = {
      enviada: 'captura.enviada',
      rechazada: codigo ? (`errores.captura.${codigo}` as const) : 'captura.rechazada',
      reintentar: 'captura.pendiente',
    } as const;
    setPaso({ tipo: 'resultado', clave: claves[r] });
  }

  async function guardarOpinionPendiente(opinion: OpinionPendiente) {
    const pendiente = colaParaOpinion.current;
    if (pendiente) {
      await guardarOpinion(pendiente.id, opinion);
      pedirEnvioEnSegundoPlano();
      return;
    }
    const toma = tomaRevision.current;
    if (!toma || !capturaId) return;
    const nueva = {
      puntoCodigo: punto.codigo,
      capturadaEn: toma.capturadaEn,
      modoGuia: toma.modoGuia,
      capturaManual: toma.capturaManual,
      foto: toma.foto,
      difuminada: true as const,
      ubicacion: toma.ubicacion,
      capturaId,
      opinion,
    };
    const id = await encolar(nueva, punto.parametros.envioPendienteMaxHoras);
    colaParaOpinion.current = { id, entrada: nueva };
    pedirEnvioEnSegundoPlano();
  }

  const conAvisoObra =
    paso.tipo === 'permisos' ||
    paso.tipo === 'camara' ||
    paso.tipo === 'revision' ||
    paso.tipo === 'resultado';
  const conAvisoPlacas =
    placasBajoMeta &&
    (paso.tipo === 'permisos' || paso.tipo === 'camara' || paso.tipo === 'revision');
  return (
    <>
      {conAvisoObra && (
        <p role="note">
          <strong>{t('captura.noIngreses')}</strong>
        </p>
      )}
      {conAvisoPlacas && paso.tipo !== 'revision' && (
        <p role="note">{t('difuminado.placasBajoMeta.aviso')}</p>
      )}
      {paso.tipo === 'privacidad' && (
        <AvisoPrivacidad
          horas={punto.parametros.envioPendienteMaxHoras}
          onAceptar={() => void aceptarAviso().then(verificar)}
        />
      )}
      {paso.tipo === 'no_disponible' && <p role="alert">{t(`errores.captura.${paso.motivo}`)}</p>}
      {paso.tipo === 'permisos' && (
        <>
          <ExplicacionPermisos />
          <button
            type="button"
            onClick={() => {
              // iOS solo concede la orientación dentro del gesto del vecino.
              // FR-008: en esta captura no se vuelve a pedir el permiso.
              if (permisoPedido.current) {
                setPaso({ tipo: 'camara' });
                return;
              }
              permisoPedido.current = true;
              void pedirPermisoOrientacion().then((permiso) => {
                setPermisoOrientacion(permiso);
                setPaso({ tipo: 'camara' });
              });
            }}
          >
            {t('permisos.continuar')}
          </button>
        </>
      )}
      {paso.tipo === 'camara' && (
        <Camara
          acciones={acciones}
          punto={punto}
          permisoOrientacion={permisoOrientacion}
          onTomada={(toma) => void tomada(toma)}
          onError={() => setPaso({ tipo: 'resultado', clave: 'captura.camaraNoDisponible' })}
        />
      )}
      {paso.tipo === 'revision' && (
        <Revision
          original={paso.toma.foto}
          placasBajoMeta={placasBajoMeta}
          onLista={(protegida) => void enviarProtegida(paso.toma, protegida)}
          onError={alErrorDifuminado}
        />
      )}
      {paso.tipo === 'pendiente' && (
        <>
          <p role="alert">{t(`errores.difuminado.${paso.motivo}`)}</p>
          <p role="status">{t('difuminado.pendiente')}</p>
        </>
      )}
      {paso.tipo === 'resultado' && (
        <>
          <p role="status">{t(paso.clave)}</p>
          {(paso.clave === 'captura.enviada' || paso.clave === 'captura.pendiente') &&
            (yaOpino ? (
              <YaOpino />
            ) : (
              <Opinion
                capturaId={capturaId}
                municipalidadId={punto.municipalidadId}
                onGuardarEnCola={guardarOpinionPendiente}
              />
            ))}
        </>
      )}
    </>
  );
}

/** Cámara guiada: estados de contracts/pantallas.md, disparo automático (FR-007) y manual (FR-009). */
function Camara({
  acciones,
  punto,
  permisoOrientacion,
  onTomada,
  onError,
}: {
  punto: PuntoPublico;
  acciones?: React.ReactNode;
  permisoOrientacion: PermisoOrientacion;
  onTomada: (toma: Toma) => void;
  onError: () => void;
}) {
  const { t, i18n } = useTranslation();
  const [dispositivo, elegir] = useState<string>();
  const [siguiente, cambiar] = useState<string>();
  const ajuste = useRef<Ajuste | undefined>(undefined);
  const ultimoCuadro = useRef(0);
  const { cui } = punto.obra;
  const areas = useAreasObra(cui ? [cui] : []);
  const [sinMapa, falloMapa] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const coincidencia = useRef<number | undefined>(undefined);
  const disparador = useRef(new DisparadorEstable());
  const [desde, setDesde] = useState<number>();
  const [ahora, setAhora] = useState(() => Date.now());
  const [disparada, setDisparada] = useState(false);
  const [modelos, setModelos] = useState<'cargando' | 'listos' | 'error'>('cargando');
  const brujulaPermitida = permisoOrientacion !== 'denegado';
  const haySilueta = Boolean(punto.siluetaUrl);
  const sensores = useSensores(haySilueta, brujulaPermitida);
  const { posicion, modo } = sensores;
  // Sin brújula y sin silueta no hay alineación automática (FR-010).
  const sinAlineacionAutomatica = !brujulaPermitida && !haySilueta;

  useEffect(() => {
    void prepararDifuminado()
      .then(() => setModelos('listos'))
      .catch(() => setModelos('error'));
  }, []);

  useEffect(() => {
    let vigente = true;
    let flujo: MediaStream | undefined;
    if (!navigator.mediaDevices?.getUserMedia) {
      onError();
      return;
    }
    navigator.mediaDevices
      .getUserMedia({
        video: dispositivo
          ? { deviceId: { exact: dispositivo } }
          : { facingMode: { ideal: 'environment' } },
        audio: false,
      })
      .then(async (f) => {
        flujo = f;
        if (!vigente) return f.getTracks().forEach((p) => p.stop());
        void navigator.mediaDevices
          .enumerateDevices?.()
          .then((lista) => {
            if (!vigente) return;
            const camaras = lista.filter((d) => d.kind === 'videoinput' && d.deviceId);
            const actual = f.getVideoTracks?.()[0]?.getSettings?.().deviceId ?? dispositivo;
            const indice = camaras.findIndex((d) => d.deviceId === actual);
            if (camaras.length > 1)
              cambiar(camaras[((indice < 0 ? 0 : indice) + 1) % camaras.length]?.deviceId);
          })
          .catch(() => undefined);
        setDesde(Date.now());
        if (video.current) {
          video.current.srcObject = f;
          await video.current.play().catch(() => undefined);
        }
      })
      .catch(() => {
        if (vigente) onError();
      });
    return () => {
      vigente = false;
      flujo?.getTracks().forEach((p) => p.stop());
    };
  }, [dispositivo]);

  useEffect(() => {
    const url = punto.siluetaUrl;
    const worker = url
      ? new Worker(new URL('../workers/alineacion.worker.ts', import.meta.url), { type: 'module' })
      : undefined;
    if (worker && url) {
      worker.onmessage = (e: MessageEvent<{ coincidencia: number; ajuste?: Ajuste }>) => {
        ultimoCuadro.current = Date.now();
        ajuste.current = e.data.ajuste;
        coincidencia.current = e.data.coincidencia;
      };
      // shortcut: si la silueta no se puede leer (sin CORS o sin red), solo queda el disparo manual.
      void fetch(url)
        .then((r) => r.blob())
        .then((b) => createImageBitmap(b))
        .then((imagen) => worker.postMessage({ tipo: 'silueta', imagen }, [imagen]))
        .catch(() => undefined);
    }
    // Unas 8 veces por segundo (research.md D-21).
    const id = window.setInterval(() => {
      setAhora(Date.now());
      const v = video.current;
      if (worker && v && v.readyState >= 2) {
        void createImageBitmap(v)
          .then((imagen) => worker.postMessage({ tipo: 'cuadro', imagen }, [imagen]))
          .catch(() => undefined);
      }
    }, 125);
    return () => {
      window.clearInterval(id);
      worker?.terminate();
    };
  }, [punto.siluetaUrl, dispositivo]);

  const radio = posicion && dentroDelRadio(posicion, punto, punto.radioM);
  const enElPunto = !sensores.ubicacionDenegada && radio !== undefined && radio !== 'fuera';
  // Sin referencia del punto no hay contra qué comparar el sensor.
  const lectura: LecturaGuia = {
    ...(punto.rumboRef !== undefined && sensores.rumbo !== undefined
      ? { rumbo: sensores.rumbo }
      : {}),
    ...(punto.inclinacionRef !== undefined && sensores.inclinacion !== undefined
      ? { inclinacion: sensores.inclinacion }
      : {}),
    ...(coincidencia.current !== undefined ? { coincidencia: coincidencia.current } : {}),
  };
  const estaAlineado =
    desde !== undefined &&
    enElPunto &&
    alineado(
      modo,
      lectura,
      { rumbo: punto.rumboRef ?? 0, inclinacion: punto.inclinacionRef ?? 0 },
      {
        rumboGrados: punto.parametros.toleranciaRumboGrados,
        inclinacionGrados: punto.parametros.toleranciaInclinacionGrados,
      },
    );
  const manual =
    enElPunto &&
    desde !== undefined &&
    (sinAlineacionAutomatica ||
      manualDisponible(desde, ahora, punto.parametros.disparoManualTrasS));
  const estado = disparada
    ? 'disparada'
    : !posicion
      ? 'buscando_ubicacion'
      : !enElPunto
        ? 'fuera_del_radio'
        : estaAlineado
          ? 'alineado'
          : manual
            ? 'manual_disponible'
            : 'alineando';

  async function disparar(capturaManual: boolean) {
    const v = video.current;
    if (disparada || !v || !posicion) return;
    setDisparada(true);
    const capturadaEn = new Date();
    const lienzo = document.createElement('canvas');
    lienzo.width = v.videoWidth;
    lienzo.height = v.videoHeight;
    lienzo.getContext('2d')?.drawImage(v, 0, 0);
    const foto = await new Promise<Blob | null>((r) => lienzo.toBlob(r, 'image/jpeg', 0.9));
    (v.srcObject as MediaStream | null)?.getTracks().forEach((p) => p.stop());
    if (!foto) return onError();
    onTomada({ foto, capturaManual, modoGuia: modo, ubicacion: posicion, capturadaEn });
  }

  useEffect(() => {
    if (!disparada && disparador.current.actualizar(ahora, estaAlineado)) void disparar(false);
  }, [ahora]);

  // FR-015: además del texto, vibración al alinear y al disparar, si el teléfono la tiene.
  useEffect(() => {
    if (estado === 'alineado') navigator.vibrate?.(50);
    if (estado === 'disparada') navigator.vibrate?.([100, 50, 100]);
  }, [estado]);

  const ubicacion = estadoUbicacion(
    sensores.ubicacionDenegada ? undefined : posicion,
    sensores.ubicacionDenegada,
    [punto],
  );
  const gps = ubicacion === 'ok' ? posicion : undefined;
  const distancia = gps && distanciaAlPunto(gps, punto);
  const delta =
    lectura.rumbo === undefined || punto.rumboRef === undefined
      ? undefined
      : ((punto.rumboRef - lectura.rumbo + 540) % 360) - 180;
  const pitch =
    sensores.inclinacion === undefined
      ? undefined
      : (punto.inclinacionRef ?? 0) - sensores.inclinacion;
  const indicador = (
    nombre: string,
    d: number | undefined,
    tolerancia: number,
    neg: string,
    pos: string,
  ) =>
    d !== undefined && (
      <span className={Math.abs(d) <= tolerancia ? 'correcto' : undefined}>
        {nombre} {Math.abs(d) <= tolerancia ? '✓' : d < 0 ? neg : pos} {Math.round(Math.abs(d))}°
      </span>
    );
  return (
    <div className="guia-captura">
      <div className="guia-barra">
        <strong>
          {enElPunto && <span className="guia-listo">{t('llegada.estado.listo')}</span>}{' '}
          {distancia
            ? distancia.metros === 0
              ? t('captura.guia.aqui', { radio: punto.radioM })
              : t('captura.guia.distancia', {
                  distancia: new Intl.NumberFormat(i18n.language, {
                    style: 'unit',
                    unit: distancia.metros >= 1000 ? 'kilometer' : 'meter',
                    maximumFractionDigits: 1,
                  }).format(distancia.metros >= 1000 ? distancia.metros / 1000 : distancia.metros),
                  direccion: t(`mapa.cardinal.${distancia.cardinal}`),
                  radio: punto.radioM,
                })
            : ubicacion === 'lejos'
              ? t('llegada.avisoLejos')
              : t('captura.guia.sinGps')}
        </strong>
        <p role="status">
          {t(`captura.guia.${estado}`)}
          {radio === 'impreciso' && estado !== 'disparada'
            ? ` ${t('captura.guia.ubicacion_imprecisa')}`
            : ''}
        </p>

        <div className="guia-acciones">
          <Enlace href={'/p/' + encodeURIComponent(punto.codigo) + '/llegada'}>
            {t('captura.guia.llegada')}
          </Enlace>
          {acciones}
          {siguiente && !disparada && (
            <button
              type="button"
              onClick={() => {
                cambiar(undefined);
                setDesde(undefined);
                coincidencia.current = undefined;
                ajuste.current = undefined;
                disparador.current = new DisparadorEstable();
                elegir(siguiente);
              }}
            >
              {t('captura.guia.cambiar')}
            </button>
          )}
        </div>
      </div>
      {!enElPunto && (
        <>
          <p>{t('captura.guia.seguridad')}</p>
          {sinMapa ? (
            <p>{t('llegada.respaldoSinMapa')}</p>
          ) : (
            <MinimapaPMTiles
              controles
              centro={punto}
              punto={punto}
              posicion={gps}
              orientacion={sensores.rumbo}
              municipalidadId={punto.municipalidadId}
              area={cui ? (areas.get(cui) ?? undefined) : undefined}
              etiqueta={t('llegada.minimapa.soloPunto', { nombre: punto.nombrePublico })}
              alFallar={() => falloMapa(true)}
              data-testid="mapa-captura"
            />
          )}
        </>
      )}
      <div className="visor-captura" data-testid="modelos-difuminado" data-estado={modelos}>
        <video ref={video} playsInline muted autoPlay />
        {punto.siluetaUrl && (
          <img src={punto.siluetaUrl} alt={t('captura.silueta')} className="silueta-superpuesta" />
        )}
        <div className="guia-hud">
          {indicador(
            t('captura.guia.rumbo'),
            delta,
            punto.parametros.toleranciaRumboGrados,
            '←',
            '→',
          )}
          {indicador(
            t('captura.guia.inclinacion'),
            pitch,
            punto.parametros.toleranciaInclinacionGrados,
            '↓',
            '↑',
          )}
          {indicador(t('captura.guia.giro'), sensores.giro, 10, '↷', '↶')}
        </div>
      </div>
      {enElPunto &&
        haySilueta &&
        ajuste.current &&
        ahora - ultimoCuadro.current < 750 &&
        !estaAlineado && (
          <p>
            {t(`captura.guia.${ajuste.current}`)} {t('captura.guia.seguridad')}
          </p>
        )}
      {!brujulaPermitida && haySilueta && (
        <p role="status">{t('captura.guia.orientacionDenegada')}</p>
      )}
      {sinAlineacionAutomatica && enElPunto && (
        <p role="status">{t('captura.guia.sinBrujulaNiSilueta')}</p>
      )}
      {(!brujulaPermitida ||
        sensores.rumbo === undefined ||
        sensores.inclinacion === undefined) && <p>{t('captura.guia.sinSensores')}</p>}
      {punto.rumboRef !== undefined && (
        <p>
          {t('captura.guia.destino', {
            direccion: t(`mapa.cardinal.${cardinal(punto.rumboRef)}`),
            grados: punto.rumboRef,
          })}
        </p>
      )}
      {!haySilueta && <p>{t('captura.guia.sinSilueta')}</p>}
      {manual && !disparada && (
        <button type="button" onClick={() => void disparar(true)}>
          {t('captura.disparar')}
        </button>
      )}
    </div>
  );
}
