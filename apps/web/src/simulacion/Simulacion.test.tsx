// @vitest-environment happy-dom
import { cleanup, render, screen, fireEvent, waitFor } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, beforeEach, it, expect, vi } from 'vitest';
import { crearI18n } from '../i18n/index.js';
import { es } from '../i18n/es.js';
import { Simulacion } from './Simulacion.js';
const foto = new Blob(['foto']);
const detener = vi.fn();
const abrir = vi.fn();
const prohibido = vi.fn();
const pedir = vi.fn<typeof fetch>();
const s = es.simulacion;
vi.mock('../difuminado/Revision.js', () => ({
  Revision: ({
    original,
    onLista,
    onError,
  }: {
    original: Blob;
    onLista: () => void;
    onError: (m: string) => void;
  }) => {
    expect(original).toBe(foto);
    return (
      <>
        <button onClick={() => onLista()}>OK</button>
        <button onClick={() => onError('modelo_no_carga')}>Error</button>
      </>
    );
  },
}));
beforeEach(() => {
  vi.clearAllMocks();
  Object.defineProperty(HTMLVideoElement.prototype, 'srcObject', {
    configurable: true,
    writable: true,
    value: null,
  });
  abrir.mockResolvedValue({ getTracks: () => [{ stop: detener }] });
  pedir.mockImplementation(async () => Response.json({ obra: { demostracion: true } }));
  vi.stubGlobal('fetch', pedir);
  vi.stubGlobal('indexedDB', { open: prohibido });
  vi.stubGlobal('navigator', {
    mediaDevices: { getUserMedia: abrir },
    geolocation: { getCurrentPosition: prohibido, watchPosition: prohibido },
    storage: { getDirectory: prohibido },
  });
  Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
    configurable: true,
    value: () => ({ drawImage: vi.fn() }),
  });
  Object.defineProperty(HTMLCanvasElement.prototype, 'toBlob', {
    configurable: true,
    value: (cb: BlobCallback) => cb(foto),
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  expect(prohibido).not.toHaveBeenCalled();
  for (const [url, init] of pedir.mock.calls) {
    expect(init?.method ?? 'GET').toBe('GET');
    expect(String(url)).toMatch(/^\/api\/v1\/(publica\/obras\/1234567\?lang=es|detectores)$/);
  }
});
function montar() {
  return render(
    <I18nextProvider i18n={crearI18n('es')}>
      <Simulacion
        punto={{ codigo: 'demo', obra: { cui: '1234567' }, siluetaUrl: '/silueta.png' }}
      />
    </I18nextProvider>,
  );
}
async function tomar() {
  const { container } = montar();
  await waitFor(() => expect(abrir).toHaveBeenCalled());
  const video = container.querySelector('video');
  if (!video) throw Error();
  Object.defineProperties(video, { videoWidth: { value: 320 }, videoHeight: { value: 240 } });
  fireEvent.loadedData(video);
  expect(screen.getByRole('note').textContent).toBe(s.etiqueta);
  expect(screen.getByRole('img').className).toBe('silueta-simulacion');
  expect(document.title).toBe(s.tituloPagina);
  fireEvent.click(screen.getByText(s.tomar));
  await screen.findByText('OK');
  expect(detener).toHaveBeenCalled();
  expect(screen.getByRole('note').textContent).toBe(s.etiqueta);
}
it('FR-004 FR-005 FR-006 FR-007 FR-008 FR-009 FR-012 FR-013 SC-001 revisión solo local', async () => {
  await tomar();
  fireEvent.click(screen.getByText('OK'));
  expect(screen.getByRole('note').textContent).toBe(s.etiqueta);
  screen.getByText(s.final);
  screen.getByText(s.explicacion);
  screen.getByText(s.volver);
  expect(screen.queryByRole('textbox')).toBeNull();
  fireEvent.click(screen.getByText(s.otra));
  await screen.findByText(s.tomar);
});
it('FR-006 FR-008 SC-001 descarta la toma al fallar el modelo', async () => {
  await tomar();
  fireEvent.click(screen.getByText('Error'));
  await screen.findByText(es.errores.difuminado.modelo_no_carga);
  expect(screen.queryByText('OK')).toBeNull();
});
it('FR-008 SC-001 detiene la cámara al salir', async () => {
  const vista = montar();
  await waitFor(() => expect(abrir).toHaveBeenCalled());
  vista.unmount();
  await waitFor(() => expect(detener).toHaveBeenCalled());
});
it.each([
  ['NotFoundError', s.sinCamara],
  ['OverconstrainedError', s.sinCamara],
  ['NotAllowedError', s.denegada],
  ['SecurityError', s.denegada],
  ['NotReadableError', s.ocupada],
])('FR-014 FR-007 FR-008 SC-001 %s sin foto de reemplazo', async (nombre, mensaje) => {
  abrir.mockRejectedValueOnce(new DOMException('', nombre));
  montar();
  await screen.findByText(mensaje);
  screen.getByText(s.volver);
  expect(screen.queryByText('OK')).toBeNull();
  expect(screen.queryByRole('img')).toBeNull();
  expect(screen.queryByText(s.tomar)).toBeNull();
});
