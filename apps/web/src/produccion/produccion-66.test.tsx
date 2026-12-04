import type React from 'react';
import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider } from '../auth/AuthContext';
import { FormulasPage } from './FormulasPage';
import { OrdenProduccionPage } from './OrdenProduccionPage';

const PROD = { id: 'p', codigo: 'PROD', descripcion: 'Producto', alicuotaIva: '21', controlLote: 'LOTE', controlaStock: true, unidad: null, activo: true };
const orden = {
  id: 'o1', numero: 7, fecha: '2026-11-05T00:00:00.000Z', articuloId: 'p', codigo: 'PROD', descripcion: 'Producto', cantidad: '10', cantidadTerminada: '0', estado: 'PENDIENTE',
  depositoInsumosId: 'd', depositoProductoId: 'd', costoConversionUnitario: '0', motivoCierre: null, motivoAnulacion: null, renglones: [], partes: [],
};
let urls: string[] = [];

function montar(elemento: React.ReactElement, ruta: string) {
  urls = [];
  localStorage.setItem('gestion.sesion', JSON.stringify({ token: 't', usuario: { id: 'u', nombre: 'U' }, empresa: { id: 'e', razonSocial: 'E' }, permisos: ['stock.ver', 'stock.operar'] }));
  vi.stubGlobal('fetch', vi.fn(async (u: string) => {
    const url = String(u);
    urls.push(url);
    const ids = new URL(url, 'http://x').searchParams.get('ids');
    const datos = url.includes('/produccion/ordenes/o1') ? orden : url.includes('/api/articulos') ? { items: ids ? [PROD].filter((a) => ids.includes(a.id)) : [PROD], total: 1 } : [];
    return new Response(JSON.stringify(datos), { status: 200 });
  }));
  render(
    <MantineProvider><QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={[ruta]}>
      <AuthProvider><Routes><Route path="/produccion/ordenes/:id" element={elemento} /><Route path="/produccion/formulas" element={elemento} /></Routes></AuthProvider>
    </MemoryRouter></QueryClientProvider></MantineProvider>,
  );
}

describe('producción (E66)', () => {
  afterEach(() => { vi.unstubAllGlobals(); localStorage.clear(); });

  it('E66: fórmulas busca producto e insumos con controlaStock=true y sin activo', async () => {
    montar(<FormulasPage />, '/produccion/formulas');
    fireEvent.click(await screen.findByRole('button', { name: 'Nueva fórmula' }));
    fireEvent.click(await screen.findByRole('textbox', { name: 'Producto' }));
    expect(await screen.findByRole('option', { name: 'PROD - Producto' })).toBeTruthy();
    const u = urls.find((x) => x.includes('/api/articulos?') && x.includes('porPagina=20'))!;
    expect(u).toContain('controlaStock=true');
    expect(u).not.toContain('activo=');
    expect(screen.getByRole('textbox', { name: 'Insumo 1' })).toBeTruthy();
  });

  it('E66: el detalle de la orden muestra Lotes con el control pedido por id', async () => {
    montar(<OrdenProduccionPage />, '/produccion/ordenes/o1');
    fireEvent.click(await screen.findByRole('button', { name: 'Terminar' }));
    expect(await screen.findByRole('button', { name: 'Lotes de PROD' })).toBeTruthy();
    expect(urls.some((x) => x.includes('ids=p'))).toBe(true);
  });
});
