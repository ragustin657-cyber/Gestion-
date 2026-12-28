import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../auth/AuthContext';
import { LibroIvaVentasPage } from './LibrosIvaPages';

const vacio = { filas: [], totales: { netoPorAlicuota: {}, ivaPorAlicuota: {}, noGravado: '0', exento: '0', total: '0' }, advertencias: [] };

describe('Libros IVA de Impuestos: exportar (E159)', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('el error de una descarga que termina después de cambiar el período no se muestra', async () => {
    let fallar: () => void = () => {};
    const pendiente = new Promise<Response>((r) => { fallar = () => r(new Response(JSON.stringify({ message: 'Indique las fechas desde y hasta' }), { status: 400 })); });
    vi.stubGlobal('fetch', vi.fn(async (url: string) => url.includes('formato=') ? pendiente : new Response(JSON.stringify(vacio), { status: 200 })));
    render(
      <MantineProvider>
        <QueryClientProvider client={new QueryClient()}>
          <MemoryRouter><AuthProvider><LibroIvaVentasPage /></AuthProvider></MemoryRouter>
        </QueryClientProvider>
      </MantineProvider>,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Excel' }));
    fireEvent.change(screen.getByLabelText('Desde'), { target: { value: '2026-01-01' } });
    await act(async () => { fallar(); await pendiente; await new Promise((r) => setTimeout(r, 20)); });
    expect(screen.queryByText('Indique las fechas desde y hasta')).toBeNull();
  });
});
