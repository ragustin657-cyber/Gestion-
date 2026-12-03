import type React from 'react';
import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider } from '../auth/AuthContext';
import { FormulasPage } from './FormulasPage';
import { OrdenProduccionPage } from './OrdenProduccionPage';

const orden = {
  id: 'o1', numero: 7, fecha: '2026-11-05T00:00:00.000Z', articuloId: 'p', codigo: 'PROD', descripcion: 'Producto', cantidad: '10', cantidadTerminada: '0', estado: 'CERRADA',
  depositoInsumosId: 'd', depositoProductoId: 'd', costoConversionUnitario: '0', motivoCierre: 'Fin de la campaña', motivoAnulacion: null, renglones: [], partes: [],
};
const ordenAbierta = { ...orden, estado: 'PENDIENTE', motivoCierre: null };

function montar(permisos: string[], elemento: React.ReactElement, ruta: string, datos: unknown) {
  localStorage.setItem('gestion.sesion', JSON.stringify({ token: 't', usuario: { id: 'u', nombre: 'U' }, empresa: { id: 'e', razonSocial: 'E' }, permisos }));
  vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(JSON.stringify(url.includes('/produccion/ordenes/o1') ? datos : url.includes('/articulos') ? { items: [] } : []), { status: 200 })));
  render(
    <MantineProvider>
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={[ruta]}>
          <AuthProvider><Routes><Route path="/produccion/ordenes/:id" element={elemento} /><Route path="/produccion/formulas" element={elemento} /></Routes></AuthProvider>
        </MemoryRouter>
      </QueryClientProvider>
    </MantineProvider>,
  );
}

describe('producción: permisos y motivos (E64)', () => {
  afterEach(() => localStorage.clear());

  it('§19 con solo stock.ver no se ven los botones de operar', async () => {
    montar(['stock.ver'], <OrdenProduccionPage />, '/produccion/ordenes/o1', ordenAbierta);
    expect(await screen.findByText('Orden de producción N° 7')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Terminar' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Cerrar' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Anular' })).toBeNull();
    expect(screen.getByRole('button', { name: 'PDF' })).toBeInTheDocument();
  });

  it('§19 con stock.operar se ven', async () => {
    montar(['stock.ver', 'stock.operar'], <OrdenProduccionPage />, '/produccion/ordenes/o1', ordenAbierta);
    expect(await screen.findByRole('button', { name: 'Terminar' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cerrar' })).toBeInTheDocument();
  });

  it('§19 fórmulas: sin stock.operar no hay Nueva fórmula', async () => {
    montar(['stock.ver'], <FormulasPage />, '/produccion/formulas', []);
    expect(await screen.findByText('Fórmulas')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Nueva fórmula' })).toBeNull();
  });

  it('§18 el detalle muestra el motivo de cierre', async () => {
    montar(['stock.ver'], <OrdenProduccionPage />, '/produccion/ordenes/o1', orden);
    expect(await screen.findByText('Motivo de cierre: Fin de la campaña')).toBeInTheDocument();
  });
});
