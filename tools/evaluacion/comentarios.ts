/**
 * Valida el conjunto de 200 comentarios de demostración (T002, D-42, SC-004).
 * Cuando exista el filtro de datos personales, también mide SC-004. Hasta entonces solo
 * comprueba el archivo: las marcas están en el texto y el esperado las oculta.
 * Uso: `pnpm evaluacion:comentarios`
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '../..');
const ARCHIVO = join(RAIZ, 'tools/evaluacion/comentarios.json');
const FILTRO = join(RAIZ, 'packages/domain/src/filtro-datos-personales.ts');

type TipoMarca = 'dni' | 'telefono' | 'nombre';

interface Marca {
  readonly tipo: TipoMarca;
  readonly texto: string;
}
interface Comentario {
  readonly id: string;
  readonly texto: string;
  readonly marcas: readonly Marca[];
  readonly esperado: string;
}
interface Corpus {
  readonly total: number;
  readonly ocultoEs: string;
  readonly comentarios: readonly Comentario[];
}

function fallar(mensaje: string): never {
  console.error(mensaje);
  process.exit(1);
}

function validar(corpus: Corpus): void {
  if (corpus.total !== 200 || corpus.comentarios.length !== 200) {
    fallar(`Se esperaban 200 comentarios, hay ${corpus.comentarios.length}`);
  }
  if (corpus.ocultoEs !== '[dato oculto]') fallar('El reemplazo en español debe ser [dato oculto]');
  const ids = new Set<string>();
  const tipos = new Set<TipoMarca>();
  for (const c of corpus.comentarios) {
    if (ids.has(c.id)) fallar(`Id repetido: ${c.id}`);
    ids.add(c.id);
    for (const m of c.marcas) {
      if (m.tipo !== 'dni' && m.tipo !== 'telefono' && m.tipo !== 'nombre') {
        fallar(`${c.id}: tipo de marca desconocido`);
      }
      if (!c.texto.includes(m.texto)) fallar(`${c.id}: la marca no está en el texto`);
      if (c.esperado.includes(m.texto)) fallar(`${c.id}: el esperado todavía muestra ${m.texto}`);
      tipos.add(m.tipo);
    }
    if (c.marcas.length === 0 && c.esperado !== c.texto) {
      fallar(`${c.id}: un comentario sin marcas no debe cambiar`);
    }
  }
  for (const tipo of ['dni', 'telefono', 'nombre'] as const) {
    if (!tipos.has(tipo)) fallar(`Falta al menos una marca de tipo ${tipo}`);
  }
}

async function medirSiHayFiltro(corpus: Corpus): Promise<void> {
  if (!existsSync(FILTRO)) {
    console.log('Conjunto válido. El filtro de datos personales llega con T021.');
    return;
  }
  const mod = (await import(pathToFileURL(FILTRO).href)) as {
    filtrarDatosPersonales?: (texto: string, idioma: 'es' | 'en') => string;
  };
  if (!mod.filtrarDatosPersonales)
    fallar('El filtro existe pero no exporta filtrarDatosPersonales');
  let dni = 0;
  let dniOk = 0;
  let tel = 0;
  let telOk = 0;
  let nom = 0;
  let nomOk = 0;
  for (const c of corpus.comentarios) {
    const salida = mod.filtrarDatosPersonales(c.texto, 'es');
    for (const m of c.marcas) {
      const oculto = !salida.includes(m.texto);
      if (m.tipo === 'dni') {
        dni++;
        if (oculto) dniOk++;
      } else if (m.tipo === 'telefono') {
        tel++;
        if (oculto) telOk++;
      } else {
        nom++;
        if (oculto) nomOk++;
      }
    }
  }
  const pct = (ok: number, total: number) => (total === 0 ? 1 : ok / total);
  console.log(`SC-004: DNI ${dniOk}/${dni}, teléfonos ${telOk}/${tel}, nombres ${nomOk}/${nom}`);
  if (pct(dniOk, dni) < 0.99 || pct(telOk, tel) < 0.99 || pct(nomOk, nom) < 0.9) {
    fallar('SC-004: el filtro no llega a 99% de DNI y teléfonos y 90% de nombres');
  }
}

const corpus = JSON.parse(readFileSync(ARCHIVO, 'utf8')) as Corpus;
validar(corpus);
await medirSiHayFiltro(corpus);
