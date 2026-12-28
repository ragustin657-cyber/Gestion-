import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../auth/AuthContext';
import { DiarioPage } from './ConsultasContablesPages';

describe('Libro Diario: exportar (E159)', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('el error de una descarga que termina después de cambiar los filtros no se muestra bajo los nuevos', async () => {
    let fallar: () => void = () => {};
    const pendiente = new Promise<Response>((r) => { fallar = () => r(new Response(JSON.stringify({ message: 'Indique las fechas desde y hasta' }), { status: 400 })); });
    vi.stubGlobal('fetch', vi.fn(async (url: string) =>
      url.includes('formato=') ? pendiente : new Response(JSON.stringify({ items: [], total: 0, totales: { debe: '0', haber: '0' } }), { status: 200 })));
    render(
      <MantineProvider>
        <QueryClientProvider client={new QueryClient()}>
          <MemoryRouter><AuthProvider><DiarioPage /></AuthProvider></MemoryRouter>
        </QueryClientProvider>
      </MantineProvider>,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Excel' }));
    fireEvent.change(screen.getByLabelText('Desde'), { target: { value: '2026-01-01' } });
    await act(async () => { fallar(); await pendiente; await new Promise((r) => setTimeout(r, 20)); });
    expect(screen.queryByText('Indique las fechas desde y hasta')).toBeNull();
  });
});
