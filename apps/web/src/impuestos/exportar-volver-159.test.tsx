import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../auth/AuthContext';
import { LibroIvaVentasPage } from './LibrosIvaPages';

const vacio = { filas: [], totales: { netoPorAlicuota: {}, ivaPorAlicuota: {}, noGravado: '0', exento: '0', total: '0' }, advertencias: [] };

describe('Libros IVA: exportar, volver al período (revisión E159)', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('el error de un período no reaparece al volver a él sin reintentar', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => url.includes('formato=')
      ? new Response(JSON.stringify({ message: 'Indique las fechas desde y hasta' }), { status: 400 })
      : new Response(JSON.stringify(vacio), { status: 200 })));
    render(<MantineProvider><QueryClientProvider client={new QueryClient()}><MemoryRouter><AuthProvider><LibroIvaVentasPage /></AuthProvider></MemoryRouter></QueryClientProvider></MantineProvider>);
    fireEvent.click(await screen.findByRole('button', { name: 'Excel' }));
    expect(await screen.findByText('Indique las fechas desde y hasta')).toBeInTheDocument();
    const desde = screen.getByLabelText('Desde') as HTMLInputElement;
    const original = desde.value;
    fireEvent.change(desde, { target: { value: '2026-01-01' } });
    fireEvent.change(screen.getByLabelText('Desde'), { target: { value: original } });
    expect(screen.queryByText('Indique las fechas desde y hasta')).toBeNull();
  });
});
