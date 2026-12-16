import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { enviarPendientes, type EntradaCola } from './cola/cola.js';
import { enviarEntrada } from './cola/envio.js';
import { Pendientes } from './cola/Pendientes.js';
import { Enlace, useRuta } from './componentes/Enlace.js';
import { SelectorIdioma } from './componentes/SelectorIdioma.js';
import { tokenDispositivo } from './dispositivo/token.js';
import { Mapa } from './mapa/Mapa.js';
import { PaginaPrivacidad } from './privacidad/AvisoPrivacidad.js';
import { PantallaPunto } from './punto/PantallaPunto.js';

const enviar = async (entrada: EntradaCola) => enviarEntrada(entrada, await tokenDispositivo());

export function App() {
  const { t } = useTranslation();
  const ruta = useRuta();
  const [vencidas, setVencidas] = useState(0);

  // FR-018: al abrir la app y al volver la conexión se envía lo pendiente; lo vencido se avisa.
  useEffect(() => {
    if (typeof indexedDB === 'undefined') return;
    const correr = () =>
      void enviarPendientes(enviar, new Date())
        .then((r) => r.vencidas > 0 && setVencidas(r.vencidas))
        .catch(() => undefined);
    correr();
    window.addEventListener('online', correr);
    return () => window.removeEventListener('online', correr);
  }, []);

  const punto = /^\/p\/([^/]+)(?:\/(llegada|captura))?\/?$/.exec(ruta);
  return (
    <>
      <header>
        <SelectorIdioma />
        <Enlace href="/mapa">{t('mapa.enlace')}</Enlace>{' '}
        <Enlace href="/pendientes">{t('pendientes.enlace')}</Enlace>
      </header>
      {vencidas > 0 && <p role="alert">{t('pendientes.vencidas', { n: vencidas })}</p>}
      {punto?.[1] ? (
        <PantallaPunto codigo={decodeURIComponent(punto[1])} paso={punto[2]} />
      ) : ruta === '/privacidad' ? (
        <PaginaPrivacidad />
      ) : ruta === '/pendientes' ? (
        <Pendientes />
      ) : ruta === '/mapa' || ruta === '/mapa/' ? (
        <Mapa />
      ) : (
        <main>
          <h1>{t('app.nombre')}</h1>
          <p>{t('inicio.instrucciones')}</p>
          <p>{t('inicio.sinCuenta')}</p>
        </main>
      )}
    </>
  );
}
