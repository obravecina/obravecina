import { Panel } from './panel/Panel.js';
import { numeroVigente } from '@obravecina/domain';
import { lazy, Suspense, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { anotarCaptura, enviarPendientes, type EntradaCola } from './cola/cola.js';
import { enviarEntrada } from './cola/envio.js';
import { Pendientes } from './cola/Pendientes.js';
import {
  reintentarPendientes,
  vencerPendientes,
  type FotoDifuminada,
} from './cola/pendientes-difuminar.js';
import { useRuta } from './componentes/Enlace.js';
import { Cabecera, NavPildoras, Pie } from './componentes/ui/index.js';
import { procesarFotoTelefono } from './difuminado/cliente.js';
import { placasBajoMetaPublicado } from './difuminado/detectores.js';
import { Revision, type FotoProtegida } from './difuminado/Revision.js';
import { tokenDispositivo } from './dispositivo/token.js';
import { ComoFunciona } from './como/ComoFunciona.js';
import { Inicio } from './inicio/Inicio.js';
import { Mapa } from './mapa/Mapa.js';
import { PaginaPrivacidad } from './privacidad/AvisoPrivacidad.js';
import { PantallaPunto } from './punto/PantallaPunto.js';
import { MisPropuestas } from './propuesta/MisPropuestas.js';
import { MisCasos } from './caso/MisCasos.js';
import { Preguntar } from './caso/Preguntar.js';
import { PreguntasFrecuentes } from './caso/PreguntasFrecuentes.js';
import { guardarMiPropuesta } from './propuesta/mis-propuestas.js';
import { Proponer } from './propuesta/Proponer.js';

// 009: el panel de operación de la instalación se carga aparte; no arrastra el mapa ni el panel.
const Operacion = lazy(() =>
  import('./operacion/Operacion.js').then((m) => ({ default: m.Operacion })),
);

// 007: la página pública de la obra se carga aparte; no arrastra el mapa, ONNX ni el panel.
const PaginaObra = lazy(() =>
  import('./publica/PaginaObra.js').then((m) => ({ default: m.PaginaObra })),
);

const enviar = async (entrada: EntradaCola) =>
  enviarEntrada(entrada, await tokenDispositivo(), {
    anotarCaptura: (capturaId) => anotarCaptura(entrada.id, capturaId),
    onCodigoPropuesta: (codigo) =>
      void guardarMiPropuesta({ cui: entrada.puntoCodigo, enviadaEn: entrada.capturadaEn, codigo }),
    onPropuestaRechazada: (noAceptada) =>
      void guardarMiPropuesta({
        cui: entrada.puntoCodigo,
        enviadaEn: entrada.capturadaEn,
        noAceptada,
      }),
  });

export function App() {
  const ruta = useRuta();
  const publica = /^\/obras\/([^/]+)\/?$/.exec(ruta);
  if (publica?.[1]) {
    return (
      <Suspense fallback={null}>
        <PaginaObra cui={decodeURIComponent(publica[1])} />
      </Suspense>
    );
  }
  if (/^\/operacion(?:\/|$)/.test(ruta)) {
    return (
      <Suspense fallback={null}>
        <Operacion ruta={ruta} />
      </Suspense>
    );
  }
  return /^\/panel(?:\/|$)/.test(ruta) ? <Panel ruta={ruta} /> : <Vecinos ruta={ruta} />;
}
function Vecinos({ ruta }: { ruta: string }) {
  const { t } = useTranslation();
  const punto = /^\/p\/([^/]+)(?:\/(llegada|captura|simulacion))?\/?$/.exec(ruta);
  const simulando = punto?.[2] === 'simulacion';
  const [vencidas, setVencidas] = useState(0);
  const [vencidasDifuminado, setVencidasDifuminado] = useState(0);
  const [reintento, setReintento] = useState<FotoDifuminada>();
  const [placasBajoMeta, setPlacasBajoMeta] = useState(false);
  const [avisoEnvio, setAvisoEnvio] = useState<
    'captura.enviada' | 'captura.rechazada' | 'captura.pendiente'
  >();

  // FR-018: al abrir la app y al volver la conexión se envía lo pendiente; lo vencido se avisa.
  useEffect(() => {
    if (simulando || typeof indexedDB === 'undefined') return;
    const correr = () =>
      void enviarPendientes(enviar, new Date())
        .then((r) => r.vencidas > 0 && setVencidas(r.vencidas))
        .catch(() => undefined);
    correr();
    window.addEventListener('online', correr);
    return () => window.removeEventListener('online', correr);
  }, [simulando]);

  // FR-007: al abrir la app, al volver la conexión y cuando una foto queda pendiente,
  // se vencen las que pasaron el plazo y se reintenta el difuminado.
  useEffect(() => {
    if (simulando || typeof indexedDB === 'undefined') return;
    void placasBajoMetaPublicado().then(setPlacasBajoMeta);
    const horas = numeroVigente('difuminado.pendiente_max_horas');
    let enCurso = false;
    const correr = () => {
      if (enCurso) return;
      enCurso = true;
      void (async () => {
        try {
          const vencimiento = await vencerPendientes(new Date(), horas);
          if (vencimiento.aviso) setVencidasDifuminado(vencimiento.borradas);
          const resultado = await reintentarPendientes(async (foto) => {
            const procesada = await procesarFotoTelefono(foto);
            if (procesada.estado !== 'ok') throw new Error(procesada.motivo);
            return {
              foto: new Blob([new Uint8Array(procesada.archivo)], { type: procesada.tipoMime }),
              zonasAuto: procesada.zonasAuto,
              zonasVecino: procesada.zonasVecino,
              versionDetectoresTel: procesada.versionDetectores,
            };
          });
          const lista = resultado.difuminadas[0];
          if (lista) setReintento(lista);
        } catch {
          // Sin IndexedDB u OPFS no hay nada que reintentar.
        } finally {
          enCurso = false;
        }
      })();
    };
    correr();
    window.addEventListener('online', correr);
    window.addEventListener('pendientes-difuminar', correr);
    return () => {
      window.removeEventListener('online', correr);
      window.removeEventListener('pendientes-difuminar', correr);
    };
  }, [simulando]);

  async function enviarReintento(protegida: FotoProtegida) {
    if (!reintento?.ubicacion || !reintento.modoGuia) return;
    const resultado = await enviarEntrada(
      {
        puntoCodigo: reintento.puntoCodigo,
        capturadaEn: reintento.capturadaEn,
        modoGuia: reintento.modoGuia,
        capturaManual: reintento.capturaManual === true,
        foto: protegida.foto,
        ubicacion: reintento.ubicacion,
        zonasAuto: protegida.zonasAuto,
        zonasVecino: protegida.zonasVecino,
        versionDetectoresTel: protegida.versionDetectoresTel,
        placasBajoMeta: protegida.placasBajoMeta,
      },
      await tokenDispositivo(),
      { desdeCola: false },
    );
    setReintento(undefined);
    setAvisoEnvio(
      resultado === 'enviada'
        ? 'captura.enviada'
        : resultado === 'rechazada'
          ? 'captura.rechazada'
          : 'captura.pendiente',
    );
  }

  const proponer = /^\/obras\/([^/]+)\/proponer\/?$/.exec(ruta);
  const preguntar = /^\/obras\/([^/]+)\/preguntar\/?$/.exec(ruta);
  const frecuentes = /^\/obras\/([^/]+)\/preguntas-frecuentes\/?$/.exec(ruta);

  return (
    <div className="vecinos">
      <Cabecera>
        <NavPildoras
          etiqueta={t('ui.navegacion')}
          actual={ruta}
          enlaces={[
            { href: '/mapa', texto: t('mapa.enlace') },
            { href: '/como-funciona', texto: t('como.enlace') },
            { href: '/pendientes', texto: t('pendientes.enlace') },
            { href: '/propuestas', texto: t('propuesta.mis.enlace') },
            { href: '/casos', texto: t('caso.mis.enlace') },
          ]}
        />
      </Cabecera>
      {vencidas > 0 && <p role="alert">{t('pendientes.vencidas', { n: vencidas })}</p>}
      {vencidasDifuminado > 0 && (
        <p role="alert">{t('difuminado.pendientesVencidas', { n: vencidasDifuminado })}</p>
      )}
      {avisoEnvio && <p role="status">{t(avisoEnvio)}</p>}
      {!simulando && reintento && (
        <Revision
          original={reintento.original}
          placasBajoMeta={placasBajoMeta}
          onLista={(protegida) => void enviarReintento(protegida)}
          onError={() => setReintento(undefined)}
        />
      )}
      {punto?.[1] ? (
        <PantallaPunto key={punto[1]} codigo={decodeURIComponent(punto[1])} paso={punto[2]} />
      ) : proponer?.[1] ? (
        <Proponer cui={decodeURIComponent(proponer[1])} />
      ) : preguntar?.[1] ? (
        <Preguntar cui={decodeURIComponent(preguntar[1])} />
      ) : frecuentes?.[1] ? (
        <PreguntasFrecuentes cui={decodeURIComponent(frecuentes[1])} />
      ) : ruta === '/casos' ? (
        <MisCasos />
      ) : ruta === '/propuestas' ? (
        <MisPropuestas />
      ) : ruta === '/como-funciona' || ruta === '/como-funciona/' ? (
        <ComoFunciona />
      ) : ruta === '/privacidad' ? (
        <PaginaPrivacidad />
      ) : ruta === '/pendientes' ? (
        <Pendientes />
      ) : ruta === '/mapa' || ruta === '/mapa/' ? (
        <Mapa />
      ) : (
        <Inicio />
      )}
      <Pie />
    </div>
  );
}
