import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';
import { beforeAll, describe, expect, it } from 'vitest';

// Comprueba que la regla de lint del principio IX de verdad detecta textos fijos.
const raizRepo = fileURLToPath(new URL('../../../', import.meta.url));
const eslint = new ESLint({ cwd: raizRepo });
const RUTA = 'apps/web/src/componentes/Ejemplo.tsx';

async function erroresDeTexto(codigo: string) {
  const [resultado] = await eslint.lintText(codigo, { filePath: RUTA });
  return (resultado?.messages ?? []).filter((m) => m.ruleId === 'obravecina/sin-textos-fijos');
}

describe('regla de lint: ningún texto fijo en los componentes (principio IX)', () => {
  // La primera pasada carga la configuración y los plugins de ESLint, que en frío tardan más que
  // el plazo por defecto de una prueba cuando corre toda la suite.
  beforeAll(async () => {
    await eslint.lintText('', { filePath: RUTA });
  }, 60_000);

  it('falla con texto fijo dentro de JSX', async () => {
    const errores = await erroresDeTexto('export const A = () => <p>Hola vecino</p>;\n');
    expect(errores).toHaveLength(1);
  });

  it('falla con texto fijo en atributos visibles o leídos por lectores de pantalla', async () => {
    const errores = await erroresDeTexto(
      'export const A = () => <img src="/a.png" alt="Foto de la obra" />;\n' +
        'export const B = () => <button type="button" aria-label="Enviar" />;\n',
    );
    expect(errores).toHaveLength(2);
  });

  it('falla con palabras en mayúsculas', async () => {
    const errores = await erroresDeTexto('export const A = () => <strong>AVISO</strong>;\n');
    expect(errores).toHaveLength(1);
  });

  it('falla con cadenas entre llaves dentro de JSX', async () => {
    const errores = await erroresDeTexto(
      "export const A = () => <p>{'Hola'}</p>;\n" +
        'export const B = () => <p title={`Ayuda`}>{`Chau`}</p>;\n',
    );
    expect(errores).toHaveLength(3);
  });

  it('ignora números y signos sin letras', async () => {
    const errores = await erroresDeTexto('export const A = () => <p>{1} / 10 · →</p>;\n');
    expect(errores).toEqual([]);
  });

  it('acepta textos que vienen del catálogo', async () => {
    const errores = await erroresDeTexto(
      "import { useTranslation } from 'react-i18next';\n" +
        'export function A() {\n' +
        '  const { t } = useTranslation();\n' +
        '  return <p className="x" lang="es">{t(\'inicio.sinCuenta\')}</p>;\n' +
        '}\n',
    );
    expect(errores).toEqual([]);
  });
});
