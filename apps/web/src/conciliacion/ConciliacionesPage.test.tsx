import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../auth/AuthContext';
import { ConciliacionesPage } from './ConciliacionesPage';

const cuenta = { id: 'cb1', numero: '1', monedaCodigo: 'ARS', activa: true, banco: { nombre: 'Banco Nación' } };
const conc = (id: string, desde: string, hasta: string, estado: string) => ({ id, cuentaBancariaId: 'cb1', desde: `${desde}T00:00:00.000Z`, hasta: `${hasta}T00:00:00.000Z`, saldoInicial: '0', saldoFinal: '0', estado, version: 0 });

function montar(lista: object[]) {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const cuerpo = url.includes('/tesoreria/cuentas-bancarias') ? [cuenta] : url.includes('/conciliacion/conciliaciones') ? lista : [];
    return new Response(JSON.stringify(cuerpo), { status: 200 });
  }));
  render(
    <MantineProvider>
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter><AuthProvider><ConciliacionesPage /></AuthProvider></MemoryRouter>
      </QueryClientProvider>
    </MantineProvider>,
  );
}

describe('ConciliacionesPage (E148)', () => {
  it('la nueva conciliación propone empezar al día siguiente de la última cerrada', async () => {
    montar([conc('c2', '2026-10-01', '2026-10-31', 'CERRADA'), conc('c1', '2026-09-01', '2026-09-30', 'CERRADA')]);
    await screen.findByText('01/10/2026 al 31/10/2026');
    await userEvent.click(screen.getByRole('button', { name: 'Nueva conciliación' }));
    expect(await screen.findByLabelText('Desde')).toHaveValue('2026-11-01');
  });
  it('sin conciliaciones anteriores el desde queda vacío', async () => {
    montar([]);
    await userEvent.click(await screen.findByRole('button', { name: 'Nueva conciliación' }));
    expect(await screen.findByLabelText('Desde')).toHaveValue('');
  });

  it('E149: con una conciliación abierta o la lista cargando no se puede crear otra', async () => {
    montar([conc('c3', '2026-11-01', '2026-11-30', 'ABIERTA'), conc('c1', '2026-09-01', '2026-09-30', 'CERRADA'), conc('c2', '2026-10-01', '2026-10-31', 'CERRADA')]);
    await screen.findByText('01/11/2026 al 30/11/2026');
    expect(screen.getByRole('button', { name: 'Nueva conciliación' })).toBeDisabled();
  });
  it('E149: propone el día siguiente de la cerrada con mayor hasta aunque venga desordenada', async () => {
    montar([conc('c1', '2026-09-01', '2026-09-30', 'CERRADA'), conc('c2', '2026-10-01', '2026-10-31', 'CERRADA')]);
    await screen.findByText('01/10/2026 al 31/10/2026');
    await userEvent.click(screen.getByRole('button', { name: 'Nueva conciliación' }));
    expect(await screen.findByLabelText('Desde')).toHaveValue('2026-11-01');
  });

  it('E150: con una conciliación abierta se explica por qué no se puede crear otra', async () => {
    montar([conc('c3', '2026-11-01', '2026-11-30', 'ABIERTA')]);
    expect(await screen.findByText('Hay una conciliación abierta: ciérrela para empezar otra.')).toBeInTheDocument();
  });
  it('E150: mientras la lista carga el botón está deshabilitado', async () => {
    let soltar: () => void = () => {};
    const espera = new Promise<void>((r) => { soltar = r; });
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url.includes('/conciliacion/conciliaciones')) await espera;
      const cuerpo = url.includes('/tesoreria/cuentas-bancarias') ? [cuenta] : [];
      return new Response(JSON.stringify(cuerpo), { status: 200 });
    }));
    render(
      <MantineProvider>
        <QueryClientProvider client={new QueryClient()}>
          <MemoryRouter><AuthProvider><ConciliacionesPage /></AuthProvider></MemoryRouter>
        </QueryClientProvider>
      </MantineProvider>,
    );
    await screen.findByDisplayValue(/Banco Nación/);
    expect(screen.getByRole('button', { name: 'Nueva conciliación' })).toBeDisabled();
    expect(screen.queryByText(/Hay una conciliación abierta/)).not.toBeInTheDocument();
    soltar();
    await vi.waitFor(() => expect(screen.getByRole('button', { name: 'Nueva conciliación' })).toBeEnabled());
  });

  it('E157: si la lista no carga, junto al botón se explica por qué está deshabilitado', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) =>
      url.includes('/conciliacion/conciliaciones')
        ? new Response(JSON.stringify({ message: 'Error interno' }), { status: 500 })
        : new Response(JSON.stringify(url.includes('/tesoreria/cuentas-bancarias') ? [cuenta] : []), { status: 200 })));
    render(
      <MantineProvider>
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
          <MemoryRouter><AuthProvider><ConciliacionesPage /></AuthProvider></MemoryRouter>
        </QueryClientProvider>
      </MantineProvider>,
    );
    expect(await screen.findByText('No se pudo cargar la lista de conciliaciones (Error interno): reintente')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Nueva conciliación' })).toBeDisabled();
    // E159: el error se ve una sola vez (no también como alerta aparte)
    expect(screen.queryByText('Error interno')).toBeNull();
  });
});
