// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { crearI18n } from '../i18n/index.js';
import { InvitarAdministradora, Municipalidades } from './Municipalidades.js';

/** FR-003, FR-021; US2: lista, alta de municipalidades e invitación de la primera administradora. */

interface Mun {
  id: string;
  nombre: string;
  pais: string;
  demostracion: boolean;
}
const NORTE: Mun = {
  id: 'm-1',
  nombre: 'Municipalidad Demo Norte',
  pais: 'pe',
  demostracion: false,
};
const DEMO: Mun = {
  id: 'm-2',
  nombre: 'Municipalidad de Demostración',
  pais: 'pe',
  demostracion: true,
};

let lista: Mun[] = [];
let llamadas: { url: string; metodo: string; cuerpo?: unknown }[] = [];
let respuestaPost: { status: number; cuerpo: unknown } = { status: 201, cuerpo: NORTE };

beforeEach(() => {
  lista = [NORTE];
  llamadas = [];
  respuestaPost = { status: 201, cuerpo: NORTE };
  vi.stubGlobal('fetch', async (entrada: RequestInfo | URL, init?: RequestInit) => {
    const url = String(entrada);
    const metodo = init?.method ?? 'GET';
    llamadas.push({ url, metodo, ...(init?.body && { cuerpo: JSON.parse(String(init.body)) }) });
    if (metodo === 'GET') return new Response(JSON.stringify(lista), { status: 200 });
    return new Response(JSON.stringify(respuestaPost.cuerpo), { status: respuestaPost.status });
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const envolver = (nodo: React.ReactNode, idioma: 'es' | 'en' = 'es') =>
  render(<I18nextProvider i18n={crearI18n(idioma)}>{nodo}</I18nextProvider>);

describe('Municipalidades (US2-1)', () => {
  it('lista nombre, país y marca de demostración', async () => {
    lista = [NORTE, DEMO];
    envolver(<Municipalidades />);
    expect(await screen.findByText('Municipalidad Demo Norte')).toBeTruthy();
    const filas = screen.getAllByRole('row');
    expect(filas).toHaveLength(3);
    expect(filas[1]?.textContent).toContain('pe');
    expect(filas[2]?.textContent).toContain('De demostración');
    expect(
      screen.getByRole('link', { name: /Municipalidad Demo Norte/ }).getAttribute('href'),
    ).toBe('/operacion/municipalidades/m-1');
  });

  it('la casilla «de demostración» solo está en el alta y se puede marcar si no hay una', async () => {
    envolver(<Municipalidades />);
    await screen.findByText('Municipalidad Demo Norte');
    const casilla = screen.getByLabelText('De demostración') as HTMLInputElement;
    expect(casilla.disabled).toBe(false);
    expect(screen.queryByText(/Ya hay una municipalidad de demostración/)).toBeNull();
    // Solo hay una casilla: la lista no ofrece cambiar la marca.
    expect(screen.getAllByRole('checkbox')).toHaveLength(1);
  });

  it('con una de demostración la casilla está desactivada y explicada', async () => {
    lista = [DEMO];
    envolver(<Municipalidades />);
    await screen.findByText('Municipalidad de Demostración');
    const casilla = screen.getByLabelText('De demostración') as HTMLInputElement;
    expect(casilla.disabled).toBe(true);
    const id = casilla.getAttribute('aria-describedby') ?? '';
    expect(document.getElementById(id)?.textContent).toMatch(
      /Ya hay una municipalidad de demostración/,
    );
  });

  it('crea con nombre, país y marca, y recarga la lista', async () => {
    envolver(<Municipalidades />);
    await screen.findByText('Municipalidad Demo Norte');
    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: 'Municipalidad Sur' } });
    fireEvent.change(screen.getByLabelText(/País/), { target: { value: 'pe' } });
    fireEvent.click(screen.getByRole('button', { name: 'Crear' }));
    await waitFor(() => expect(llamadas.some((l) => l.metodo === 'POST')).toBe(true));
    expect(llamadas.find((l) => l.metodo === 'POST')?.cuerpo).toEqual({
      nombre: 'Municipalidad Sur',
      pais: 'pe',
      demostracion: false,
    });
    await waitFor(() => expect(llamadas.filter((l) => l.metodo === 'GET').length).toBe(2));
  });

  it('no envía un nombre vacío o muy corto', async () => {
    envolver(<Municipalidades />);
    await screen.findByText('Municipalidad Demo Norte');
    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: 'ab' } });
    fireEvent.click(screen.getByRole('button', { name: 'Crear' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/nombre/i);
    expect(llamadas.some((l) => l.metodo === 'POST')).toBe(false);
  });

  it('muestra el 409 demostracion_existente con su texto', async () => {
    envolver(<Municipalidades />);
    await screen.findByText('Municipalidad Demo Norte');
    respuestaPost = { status: 409, cuerpo: { codigo: 'demostracion_existente' } };
    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: 'Otra demostración' } });
    fireEvent.click(screen.getByLabelText('De demostración'));
    fireEvent.click(screen.getByRole('button', { name: 'Crear' }));
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Ya hay una municipalidad de demostración. Solo puede haber una por instalación.',
    );
  });

  it('los textos salen del catálogo en inglés', async () => {
    envolver(<Municipalidades />, 'en');
    expect(await screen.findByRole('heading', { name: 'Municipalities' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Create' })).toBeTruthy();
  });
});

describe('InvitarAdministradora (US2-2)', () => {
  const invitar = (alHacer = vi.fn()) =>
    envolver(<InvitarAdministradora municipalidadId="m-1" alInvitar={alHacer} />);

  it('valida correo y nombre antes de enviar', async () => {
    invitar();
    fireEvent.change(screen.getByLabelText('Correo'), { target: { value: 'no-es-correo' } });
    fireEvent.click(screen.getByRole('button', { name: 'Invitar' }));
    const correo = screen.getByLabelText('Correo');
    const nombre = screen.getByLabelText('Nombre');
    await waitFor(() => expect(correo.getAttribute('aria-invalid')).toBe('true'));
    expect(nombre.getAttribute('aria-invalid')).toBe('true');
    expect(
      document.getElementById(correo.getAttribute('aria-describedby') ?? '')?.textContent,
    ).toBe('Escribe un correo válido.');
    expect(llamadas).toHaveLength(0);
  });

  it('envía correo y nombre limpios y avisa al terminar', async () => {
    respuestaPost = {
      status: 201,
      cuerpo: { id: 'a-1', nombre: 'Ana', correo: 'ana@demo.example', estado: 'invitado' },
    };
    const alInvitar = vi.fn();
    invitar(alInvitar);
    fireEvent.change(screen.getByLabelText('Correo'), { target: { value: ' ana@demo.example ' } });
    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: ' Ana ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Invitar' }));
    await waitFor(() => expect(alInvitar).toHaveBeenCalled());
    expect(llamadas[0]).toMatchObject({
      url: '/api/v1/operacion/municipalidades/m-1/administradoras',
      metodo: 'POST',
      cuerpo: { correo: 'ana@demo.example', nombre: 'Ana' },
    });
    expect((await screen.findByRole('status')).textContent).toMatch(/Ana/);
  });

  it.each([
    ['ya_tiene_administradora', 'Esta municipalidad ya tiene una administradora.'],
    ['correo_de_operador', 'Ese correo es de un operador y no puede ser de una administradora.'],
  ])('muestra el 409 %s con su texto', async (codigo, texto) => {
    respuestaPost = { status: 409, cuerpo: { codigo } };
    invitar();
    fireEvent.change(screen.getByLabelText('Correo'), { target: { value: 'ana@demo.example' } });
    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: 'Ana' } });
    fireEvent.click(screen.getByRole('button', { name: 'Invitar' }));
    expect((await screen.findByRole('alert')).textContent).toBe(texto);
  });
});
