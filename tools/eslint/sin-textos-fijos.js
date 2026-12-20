/**
 * Regla local de ESLint (constitución, principio IX): ningún texto fijo en los componentes.
 * Todo texto visible o leído por un lector de pantalla pasa por el catálogo es/en.
 *
 * Reporta:
 * - Texto dentro de JSX:              <p>Hola</p>
 * - Cadenas en llaves dentro de JSX:   <p>{'Hola'}</p>, <p>{`Hola`}</p>
 * - Atributos con texto literal:       alt="Foto", aria-label="Enviar", title={'x'}
 *   salvo los atributos técnicos de la lista ATRIBUTOS_TECNICOS.
 *
 * Se ignora lo que no tiene letras (números, signos, espacios, emojis).
 */

const ATRIBUTOS_TECNICOS = new Set([
  'className',
  'style',
  'type',
  'key',
  'id',
  'width',
  'height',
  'lang',
  'href',
  'src',
  'srcSet',
  'rel',
  'target',
  'role',
  'aria-live',
  'name',
  'scope',
  'htmlFor',
  'autoComplete',
  'inputMode',
  'method',
  'action',
  'accept',
  'capture',
  'loading',
  'decoding',
  'data-testid',
]);

const TIENE_LETRAS = /\p{L}/u;

function textoDeLiteral(nodo) {
  if (!nodo) return undefined;
  if (nodo.type === 'Literal' && typeof nodo.value === 'string') return nodo.value;
  if (nodo.type === 'TemplateLiteral') return nodo.quasis.map((q) => q.value.cooked ?? '').join('');
  return undefined;
}

function nombreAtributo(nodo) {
  return nodo.name.type === 'JSXNamespacedName'
    ? `${nodo.name.namespace.name}:${nodo.name.name.name}`
    : nodo.name.name;
}

/** @type {import('eslint').Rule.RuleModule} */
const regla = {
  meta: {
    type: 'problem',
    docs: { description: 'Prohíbe textos fijos en JSX; usa el catálogo de mensajes es/en.' },
    schema: [],
    messages: {
      textoFijo:
        'Texto fijo "{{texto}}": muévelo al catálogo de mensajes es/en y usa t() (constitución, IX).',
    },
  },
  create(context) {
    const reportar = (nodo, texto) => {
      if (!TIENE_LETRAS.test(texto)) return;
      context.report({
        node: nodo,
        messageId: 'textoFijo',
        data: { texto: texto.trim().slice(0, 40) },
      });
    };

    return {
      JSXText(nodo) {
        reportar(nodo, nodo.value);
      },
      'JSXElement > JSXExpressionContainer, JSXFragment > JSXExpressionContainer'(nodo) {
        const texto = textoDeLiteral(nodo.expression);
        if (texto !== undefined) reportar(nodo, texto);
      },
      JSXAttribute(nodo) {
        if (ATRIBUTOS_TECNICOS.has(nombreAtributo(nodo)) || !nodo.value) return;
        const valor =
          nodo.value.type === 'JSXExpressionContainer' ? nodo.value.expression : nodo.value;
        const texto = textoDeLiteral(valor);
        if (texto !== undefined) reportar(nodo, texto);
      },
    };
  },
};

export default {
  meta: { name: 'obravecina' },
  rules: { 'sin-textos-fijos': regla },
};
