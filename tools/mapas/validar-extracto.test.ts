import { expect, it } from 'vitest';
import { validarMetadatos } from './validar-extracto.js';

const capas = ['earth', 'landuse', 'water', 'buildings', 'roads', 'places'];
const vector_layers = capas.map((id) => ({
  id,
  fields: id === 'roads' ? { kind: 'String', name: 'String' } : {},
}));
it('FR-012 acepta capas y campos de estilo real', () => {
  expect(() => validarMetadatos({ vector_layers })).not.toThrow();
});
it.each(capas)('FR-012 identifica la capa ausente %s', (capa) => {
  expect(() =>
    validarMetadatos({ vector_layers: vector_layers.filter((c) => c.id !== capa) }),
  ).toThrow(capa);
});
it.each(['kind', 'name'])(
  'FR-012 identifica el campo ausente %s aunque figure en una capa ajena',
  (campo) => {
    const fields = campo === 'kind' ? { name: 'String' } : { kind: 'String' };
    expect(() =>
      validarMetadatos({
        vector_layers: [
          ...capas.map((id) => ({ id, fields })),
          { id: 'extra', fields: { [campo]: 'String' } },
        ],
      }),
    ).toThrow(campo);
  },
);
