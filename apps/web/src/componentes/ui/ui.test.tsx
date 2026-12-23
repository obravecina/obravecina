// @vitest-environment happy-dom
/** FR-006, FR-009 (010): roles y nombres accesibles de los componentes base. */
import { DATO_OCULTO_EN, DATO_OCULTO_ES } from '@obravecina/domain';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { I18nextProvider } from 'react-i18next';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { crearI18n } from '../../i18n/index.js';
import {
  Aviso,
  BarraAvance,
  Boton,
  BotonCopiar,
  Cabecera,
  ChipCui,
  ChipDatoOculto,
  FranjaDemostracion,
  Insignia,
  Marca,
  NavPildoras,
  Pie,
  Tarjeta,
  Vacio,
} from './index.js';

function ver(ui: React.ReactNode, idioma: 'es' | 'en' = 'es') {
  return render(<I18nextProvider i18n={crearI18n(idioma)}>{ui}</I18nextProvider>);
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('componentes base (FR-006, FR-009)', () => {
  it('FR-009: Marca muestra el nombre como texto vivo junto a un icono decorativo y enlaza a /', () => {
    const { container } = ver(<Marca />);
    const enlace = screen.getByRole('link', { name: 'ObraVecina' });
    expect(enlace.getAttribute('href')).toBe('/');
    expect(container.querySelector('img')?.getAttribute('alt')).toBe('');
    expect(container.querySelector('img')?.getAttribute('src')).toBe('/icono.svg');
  });

  it('FR-009: Cabecera tiene Marca, navegación y selector de idioma', () => {
    ver(
      <Cabecera>
        <nav aria-label="n">
          <a href="/x">x</a>
        </nav>
      </Cabecera>,
    );
    const cabecera = screen.getByRole('banner');
    expect(within(cabecera).getByRole('link', { name: 'ObraVecina' })).toBeTruthy();
    expect(within(cabecera).getByRole('group', { name: 'Idioma' })).toBeTruthy();
    expect(within(cabecera).getByRole('navigation', { name: 'n' })).toBeTruthy();
  });

  it('FR-009: Pie enlaza a privacidad y a cómo funciona y dice la licencia', () => {
    ver(<Pie />);
    const pie = screen.getByRole('contentinfo');
    expect(within(pie).getByRole('link', { name: 'Privacidad' }).getAttribute('href')).toBe(
      '/privacidad',
    );
    expect(within(pie).getByRole('link', { name: 'Cómo funciona' }).getAttribute('href')).toBe(
      '/como-funciona',
    );
    expect(pie.textContent).toContain('Apache-2.0');
  });

  it('FR-009: Tarjeta es un article con encabezado y, con href, el título es el enlace', () => {
    ver(
      <Tarjeta titulo="Obra" nivel={3} href="/obras/x">
        cuerpo
      </Tarjeta>,
    );
    const art = screen.getByRole('article');
    expect(within(art).getByRole('heading', { level: 3 })).toBeTruthy();
    expect(within(art).getByRole('link', { name: 'Obra' })).toBeTruthy();
  });

  it('FR-009: ChipCui se anuncia con su código', () => {
    ver(<ChipCui cui="2123456" />);
    expect(screen.getByLabelText('Código de obra 2123456').textContent).toBe('2123456');
  });

  it('FR-009: Insignia muestra su texto en cada tono', () => {
    ver(
      <>
        {(['neutra', 'oficial', 'alerta', 'ok', 'ia'] as const).map((t) => (
          <Insignia key={t} tono={t}>
            {`tono-${t}`}
          </Insignia>
        ))}
      </>,
    );
    expect(screen.getAllByText(/^tono-/)).toHaveLength(5);
  });

  it('FR-009: BarraAvance es un progressbar con valores y etiqueta', () => {
    ver(<BarraAvance valor={30} max={120} etiqueta="Avance" />);
    const barra = screen.getByRole('progressbar', { name: 'Avance' });
    expect(barra.getAttribute('aria-valuenow')).toBe('30');
    expect(barra.getAttribute('aria-valuemin')).toBe('0');
    expect(barra.getAttribute('aria-valuemax')).toBe('120');
  });

  it('FR-009: Aviso solo se anuncia con `vivo`: alert para error, status para el resto', () => {
    ver(
      <>
        <Aviso tono="error" vivo>
          e
        </Aviso>
        <Aviso tono="exito" vivo>
          ok
        </Aviso>
        <Aviso tono="info">silencioso</Aviso>
        <Aviso tono="demo">demostración</Aviso>
      </>,
    );
    expect(screen.getByRole('alert').textContent).toBe('e');
    expect(screen.getByRole('status').textContent).toBe('ok');
    expect(screen.queryAllByRole('alert')).toHaveLength(1);
    expect(screen.getByText('demostración').className).toContain('aviso-demo');
  });

  it('FR-009: Vacio tiene encabezado, texto y acción', () => {
    const { container } = ver(
      <Vacio titulo="Nada aún" accion={<a href="/x">Hacer algo</a>}>
        Haz esto.
      </Vacio>,
    );
    expect(container.querySelector('.vacio')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Nada aún' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Hacer algo' })).toBeTruthy();
  });

  it('FR-009: NavPildoras marca aria-current="page" solo en el enlace actual', () => {
    ver(
      <NavPildoras
        etiqueta="Secciones"
        actual="/b"
        enlaces={[
          { href: '/a', texto: 'A' },
          { href: '/b', texto: 'B' },
        ]}
      />,
    );
    const nav = screen.getByRole('navigation', { name: 'Secciones' });
    expect(within(nav).getByRole('link', { name: 'B' }).getAttribute('aria-current')).toBe('page');
    expect(within(nav).getByRole('link', { name: 'A' }).getAttribute('aria-current')).toBeNull();
    expect(screen.queryByRole('tablist')).toBeNull();
  });

  it('FR-006: Boton es un button, por defecto type=button, con variantes', () => {
    ver(<Boton variante="peligro">Borrar</Boton>);
    const b = screen.getByRole('button', { name: 'Borrar' });
    expect(b.getAttribute('type')).toBe('button');
    expect(b.className).toContain('boton-peligro');
  });

  it('FR-006: los botones miden al menos --alto-tactil', () => {
    const css = readFileSync(`${import.meta.dirname}/../../estilos/componentes.css`, 'utf8');
    expect(css).toMatch(/\.boton\s*\{[^}]*min-height:\s*var\(--alto-tactil\)/);
    expect(css).toMatch(/\.marca\s*\{[^}]*min-height:\s*var\(--alto-tactil\)/);
  });

  it('FR-009: BotonCopiar copia el valor y anuncia el éxito', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    ver(<BotonCopiar valor="ABCD" texto="Copiar" textoCopiado="Copiado" textoError="No se pudo" />);
    fireEvent.click(screen.getByRole('button', { name: 'Copiar' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Copiado'));
    expect(writeText).toHaveBeenCalledWith('ABCD');
  });

  it('FR-009: BotonCopiar anuncia el error si el portapapeles falla', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('no'));
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    ver(<BotonCopiar valor="ABCD" texto="Copiar" textoCopiado="Copiado" textoError="No se pudo" />);
    fireEvent.click(screen.getByRole('button', { name: 'Copiar' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('No se pudo'));
  });

  it('FR-009: ChipDatoOculto reconoce los marcadores en español e inglés', () => {
    ver(<ChipDatoOculto texto={`Llama al ${DATO_OCULTO_ES} o al ${DATO_OCULTO_EN}.`} />);
    const chips = screen.getAllByLabelText('Dato oculto');
    expect(chips.map((c) => c.textContent)).toEqual([DATO_OCULTO_ES, DATO_OCULTO_EN]);
  });

  it('FR-009: ChipDatoOculto deja intacto el texto sin marcadores', () => {
    const { container } = ver(<ChipDatoOculto texto="[DNI] no es un marcador" />);
    expect(container.textContent).toBe('[DNI] no es un marcador');
    expect(screen.queryAllByLabelText('Dato oculto')).toHaveLength(0);
  });

  it('FR-009: FranjaDemostracion es una nota sobre fondo oscuro', () => {
    ver(<FranjaDemostracion />);
    const nota = screen.getByRole('note');
    expect(nota.className).toContain('sobre-oscuro');
    expect(nota.textContent).toContain('demostración');
  });
});
