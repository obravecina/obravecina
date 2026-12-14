import { useTranslation } from 'react-i18next';
import { SelectorIdioma } from './componentes/SelectorIdioma.js';

export function App() {
  const { t } = useTranslation();
  return (
    <>
      <header>
        <SelectorIdioma />
      </header>
      <main>
        <h1>{t('app.nombre')}</h1>
        <p>{t('inicio.instrucciones')}</p>
        <p>{t('inicio.sinCuenta')}</p>
      </main>
    </>
  );
}
