import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../auth/AuthContext';
import { LibroIvaVentasPage } from './LibrosIvaPages';

const vacio = { filas: [], totales: { netoPorAlicuota: {}, ivaPorAlicuota: {}, noGravado: '0', exento: '0', total: '0' }, advertencias: [] };

describe('Libros IVA de Impuestos: exportar (E153)', () => {
  it('muestra el error del servidor al exportar y lo borra cuando una descarga sale bien', async () => {
    let falla = true;
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => undefined }));
    vi.stubGlobal('fetch', vi.fn(async (url: string) =>
      url.includes('formato=')
        ? (falla ? new Response(JSON.stringify({ message: 'Indique las fechas desde y hasta' }), { status: 400 }) : new Response('x', { status: 200 }))
        : new Response(JSON.stringify(vacio), { status: 200 })));
    render(
      <MantineProvider>
        <QueryClientProvider client={new QueryClient()}>
          <MemoryRouter><AuthProvider><LibroIvaVentasPage /></AuthProvider></MemoryRouter>
        </QueryClientProvider>
      </MantineProvider>,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Excel' }));
    expect(await screen.findByText('Indique las fechas desde y hasta')).toBeInTheDocument();
    // E157: al cambiar el período el error viejo desaparece
    fireEvent.change(screen.getByLabelText('Desde'), { target: { value: '2026-01-01' } });
    expect(screen.queryByText('Indique las fechas desde y hasta')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Excel' }));
    expect(await screen.findByText('Indique las fechas desde y hasta')).toBeInTheDocument();
    falla = false;
    fireEvent.click(screen.getByRole('button', { name: 'PDF' }));
    await waitFor(() => expect(screen.queryByText('Indique las fechas desde y hasta')).toBeNull());
  });
});
