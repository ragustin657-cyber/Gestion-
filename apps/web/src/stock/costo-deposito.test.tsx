import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ConfigStockPage } from './ConfigStockPage';
import { ExistenciasPage } from './ExistenciasPage';

const envolver = (n: React.ReactNode) => render(<MantineProvider><QueryClientProvider client={new QueryClient()}><MemoryRouter>{n}</MemoryRouter></QueryClientProvider></MantineProvider>);

describe('costo por depósito (web, E62)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('encender la casilla pide confirmación antes de guardar', async () => {
    const enviados: unknown[] = [];
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === 'PUT') enviados.push(JSON.parse(String(init.body)));
      return new Response(JSON.stringify({ stockNegativo: 'BLOQUEAR', lotesVencidos: 'AVISAR', costoPorDeposito: false }), { status: 200 });
    }));
    envolver(<ConfigStockPage />);
    fireEvent.click(await screen.findByLabelText('Costo promedio por depósito'));
    expect(await screen.findByText('Se valuará el stock de cada depósito al costo promedio actual')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    await screen.findByText('Guardar');
    await new Promise((r) => setTimeout(r, 0));
    expect(enviados).toEqual([expect.objectContaining({ costoPorDeposito: true })]);
  });

  it('existencias muestra el valor de cada depósito', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(JSON.stringify(String(url).includes('/stock/existencias')
      ? { filas: [{ articuloId: 'a', codigo: 'ART-1', descripcion: 'Uno', unidad: 'UN', depositos: [{ depositoId: 'd', nombre: 'Central', cantidad: '8', reservado: '0', disponible: '8', valor: '80.00', costoPromedio: '10' }], cantidad: '8', costoPromedio: '10', valor: '80.00', reservado: '0', disponible: '8' }], total: '80.00' }
      : []), { status: 200 })));
    envolver(<ExistenciasPage />);
    expect(await screen.findByText(/Central: 8 \(.*80,00\)/)).toBeInTheDocument();
  });
});
