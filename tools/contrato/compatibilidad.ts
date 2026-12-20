/**
 * Compatibilidad del contrato de la API v1 (008 FR-019, US5 escenario 3). Compara dos documentos
 * OpenAPI y lista lo que rompería a un cliente que ya integró la versión anterior:
 *
 * - una ruta, una operación o una respuesta (código de estado) quitadas;
 * - un campo de una respuesta quitado;
 * - un valor de `enum` quitado;
 * - un campo de entrada (cuerpo o parámetro) que pasa a ser obligatorio.
 *
 * Agregar rutas, campos opcionales o respuestas no rompe nada y no se informa.
 */

type Json = Record<string, unknown>;
const METODOS = ['get', 'put', 'post', 'patch', 'delete', 'head', 'options'];

const esObjeto = (x: unknown): x is Json =>
  typeof x === 'object' && x !== null && !Array.isArray(x);

function resolver(doc: Json, nodo: unknown): Json {
  let actual = nodo;
  for (let i = 0; i < 20 && esObjeto(actual) && typeof actual['$ref'] === 'string'; i++) {
    let destino: unknown = doc;
    for (const parte of actual['$ref'].replace(/^#\//, '').split('/'))
      destino = esObjeto(destino)
        ? destino[parte.replace(/~1/g, '/').replace(/~0/g, '~')]
        : undefined;
    actual = destino;
  }
  return esObjeto(actual) ? actual : {};
}

/** Propiedades y obligatorios de un esquema, con sus `allOf` ya mezclados. */
function forma(
  doc: Json,
  esquema: unknown,
): { props: Json; requeridos: string[]; enum: unknown[] | null; items: unknown; resto: Json } {
  const e = resolver(doc, esquema);
  const props: Json = {};
  const requeridos: string[] = [];
  let valores: unknown[] | null = Array.isArray(e['enum']) ? (e['enum'] as unknown[]) : null;
  let items: unknown = e['items'];
  for (const parte of Array.isArray(e['allOf']) ? (e['allOf'] as unknown[]) : []) {
    const p = forma(doc, parte);
    for (const [k, v] of Object.entries(p.props)) props[k] = v;
    requeridos.push(...p.requeridos);
    valores ??= p.enum;
    items ??= p.items;
  }
  if (esObjeto(e['properties'])) for (const [k, v] of Object.entries(e['properties'])) props[k] = v;
  if (Array.isArray(e['required'])) requeridos.push(...(e['required'] as string[]));
  return { props, requeridos, enum: valores, items, resto: e };
}

function compararEsquema(
  base: Json,
  actual: Json,
  b: unknown,
  a: unknown,
  ruta: string,
  entrada: boolean,
  visto: Set<string>,
  fallos: string[],
): void {
  const clave = `${ruta}|${entrada}`;
  if (visto.has(clave) || visto.size > 5000) return;
  visto.add(clave);
  const fb = forma(base, b);
  const fa = forma(actual, a);

  if (fb.enum && fa.enum) {
    for (const valor of fb.enum)
      if (!fa.enum.some((x) => JSON.stringify(x) === JSON.stringify(valor)))
        fallos.push(`${ruta}: se quitó el valor ${JSON.stringify(valor)} del enum`);
  }
  if (entrada) {
    for (const campo of fa.requeridos)
      if (!fb.requeridos.includes(campo))
        fallos.push(`${ruta}: el campo de entrada "${campo}" ahora es obligatorio`);
  }
  for (const [nombre, esquemaBase] of Object.entries(fb.props)) {
    if (!(nombre in fa.props)) {
      if (!entrada) fallos.push(`${ruta}: se quitó el campo de respuesta "${nombre}"`);
      continue;
    }
    compararEsquema(
      base,
      actual,
      esquemaBase,
      fa.props[nombre],
      `${ruta}.${nombre}`,
      entrada,
      visto,
      fallos,
    );
  }
  if (fb.items !== undefined && fa.items !== undefined)
    compararEsquema(base, actual, fb.items, fa.items, `${ruta}[]`, entrada, visto, fallos);
}

function operaciones(doc: Json, item: Json): Record<string, Json> {
  const deRuta = Array.isArray(item['parameters']) ? (item['parameters'] as unknown[]) : [];
  const salida: Record<string, Json> = {};
  for (const metodo of METODOS) {
    const op = item[metodo];
    if (!esObjeto(op)) continue;
    const propios = Array.isArray(op['parameters']) ? (op['parameters'] as unknown[]) : [];
    salida[metodo] = { ...op, parameters: [...deRuta, ...propios].map((p) => resolver(doc, p)) };
  }
  return salida;
}

function contenidos(doc: Json, nodo: unknown): Record<string, unknown> {
  const c = resolver(doc, nodo)['content'];
  const salida: Record<string, unknown> = {};
  if (esObjeto(c))
    for (const [tipo, v] of Object.entries(c)) salida[tipo] = esObjeto(v) ? v['schema'] : undefined;
  return salida;
}

/** Lista de cambios incompatibles de `actual` respecto de `base`; vacía si es compatible. */
export function compararContratos(base: Json, actual: Json): string[] {
  const fallos: string[] = [];
  const pb = esObjeto(base['paths']) ? base['paths'] : {};
  const pa = esObjeto(actual['paths']) ? actual['paths'] : {};
  for (const [camino, itemBase] of Object.entries(pb)) {
    const itemActual = pa[camino];
    if (!esObjeto(itemActual)) {
      fallos.push(`${camino}: se quitó la ruta`);
      continue;
    }
    const opsA = operaciones(actual, itemActual);
    for (const [metodo, opBase] of Object.entries(operaciones(base, itemBase as Json))) {
      const nombre = `${metodo.toUpperCase()} ${camino}`;
      const opActual = opsA[metodo];
      if (!opActual) {
        fallos.push(`${nombre}: se quitó la operación`);
        continue;
      }
      const visto = new Set<string>();
      for (const pBase of opBase['parameters'] as Json[]) {
        const igual = (opActual['parameters'] as Json[]).find(
          (x) => x['name'] === pBase['name'] && x['in'] === pBase['in'],
        );
        if (!igual) continue;
        if (igual['required'] === true && pBase['required'] !== true)
          fallos.push(`${nombre}: el parámetro "${String(pBase['name'])}" ahora es obligatorio`);
      }
      for (const p of opActual['parameters'] as Json[]) {
        const existia = (opBase['parameters'] as Json[]).some(
          (x) => x['name'] === p['name'] && x['in'] === p['in'],
        );
        if (!existia && p['required'] === true)
          fallos.push(`${nombre}: el parámetro nuevo "${String(p['name'])}" es obligatorio`);
      }
      const cuerpoBase = contenidos(base, opBase['requestBody']);
      const cuerpoActual = contenidos(actual, opActual['requestBody']);
      for (const [tipo, esquema] of Object.entries(cuerpoBase)) {
        if (!(tipo in cuerpoActual)) fallos.push(`${nombre}: la petición ya no acepta ${tipo}`);
        else
          compararEsquema(
            base,
            actual,
            esquema,
            cuerpoActual[tipo],
            `${nombre} petición ${tipo}`,
            true,
            visto,
            fallos,
          );
      }
      if (
        resolver(actual, opActual['requestBody'])['required'] === true &&
        resolver(base, opBase['requestBody'])['required'] !== true
      )
        fallos.push(`${nombre}: la petición ahora exige cuerpo`);
      const rBase = esObjeto(opBase['responses']) ? opBase['responses'] : {};
      const rActual = esObjeto(opActual['responses']) ? opActual['responses'] : {};
      for (const [estado, respuesta] of Object.entries(rBase)) {
        if (!(estado in rActual)) {
          fallos.push(`${nombre}: se quitó la respuesta ${estado}`);
          continue;
        }
        const cb = contenidos(base, respuesta);
        const ca = contenidos(actual, rActual[estado]);
        for (const [tipo, esquema] of Object.entries(cb)) {
          if (!(tipo in ca)) fallos.push(`${nombre} ${estado}: ya no responde ${tipo}`);
          else
            compararEsquema(
              base,
              actual,
              esquema,
              ca[tipo],
              `${nombre} ${estado} ${tipo}`,
              false,
              visto,
              fallos,
            );
        }
      }
    }
  }
  return fallos;
}
