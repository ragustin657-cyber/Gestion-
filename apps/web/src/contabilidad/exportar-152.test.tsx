import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../auth/AuthContext';
import { DiarioPage } from './ConsultasContablesPages';

describe('Libro Diario: exportar (E152)', () => {
  it('muestra el error del servidor cuando la descarga falla', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) =>
      url.includes('formato=')
        ? new Response(JSON.stringify({ message: 'Indique las fechas desde y hasta' }), { status: 400 })
        : new Response(JSON.stringify({ items: [], total: 0, totales: { debe: '0', haber: '0' } }), { status: 200 })));
    render(
      <MantineProvider>
        <QueryClientProvider client={new QueryClient()}>
          <MemoryRouter><AuthProvider><DiarioPage /></AuthProvider></MemoryRouter>
        </QueryClientProvider>
      </MantineProvider>,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Excel' }));
    expect(await screen.findByText('Indique las fechas desde y hasta')).toBeInTheDocument();
  });
});
