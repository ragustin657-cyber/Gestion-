import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../auth/AuthContext';
import { LibroIvaVentasPage } from '../impuestos/LibrosIvaPages';
import { DiarioPage } from './ConsultasContablesPages';

const vacioIva = { filas: [], totales: { netoPorAlicuota: {}, ivaPorAlicuota: {}, noGravado: '0', exento: '0', total: '0' }, advertencias: [] };
const vacioDiario = { items: [], total: 0, totales: { debe: '0', haber: '0' } };

/** La primera descarga queda pendiente y falla al final; la segunda falla o sale bien según `segunda`. */
async function superpuestas(pagina: ReactElement, vacio: unknown, segunda: 'ok' | 'error') {
  let fallar: () => void = () => {};
  const pendiente = new Promise<Response>((r) => { fallar = () => r(new Response(JSON.stringify({ message: 'Falló la primera' }), { status: 500 })); });
  let descargas = 0;
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => undefined }));
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (!url.includes('formato=')) return new Response(JSON.stringify(vacio), { status: 200 });
    descargas += 1;
    if (descargas === 1) return pendiente;
    return segunda === 'ok' ? new Response('x', { status: 200 }) : new Response(JSON.stringify({ message: 'Falló la segunda' }), { status: 500 });
  }));
  render(
    <MantineProvider>
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter><AuthProvider>{pagina}</AuthProvider></MemoryRouter>
      </QueryClientProvider>
    </MantineProvider>,
  );
  fireEvent.click(await screen.findByRole('button', { name: 'Excel' }));
  fireEvent.click(screen.getByRole('button', { name: 'PDF' }));
  await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
  await act(async () => { fallar(); await pendiente; await new Promise((r) => setTimeout(r, 20)); });
}

describe('exportar: descargas superpuestas con los mismos filtros (E160)', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('Libro Diario: el error de la primera no se muestra si la segunda salió bien', async () => {
    await superpuestas(<DiarioPage />, vacioDiario, 'ok');
    expect(screen.queryByText('Falló la primera')).toBeNull();
  });
  it('Libro Diario: se ve el error de la última descarga, no el de una anterior', async () => {
    await superpuestas(<DiarioPage />, vacioDiario, 'error');
    expect(screen.getByText('Falló la segunda')).toBeTruthy();
    expect(screen.queryByText('Falló la primera')).toBeNull();
  });
  it('Libro IVA: el error de la primera no se muestra si la segunda salió bien', async () => {
    await superpuestas(<LibroIvaVentasPage />, vacioIva, 'ok');
    expect(screen.queryByText('Falló la primera')).toBeNull();
  });
  it('Libro IVA: se ve el error de la última descarga, no el de una anterior', async () => {
    await superpuestas(<LibroIvaVentasPage />, vacioIva, 'error');
    expect(screen.getByText('Falló la segunda')).toBeTruthy();
    expect(screen.queryByText('Falló la primera')).toBeNull();
  });
});
