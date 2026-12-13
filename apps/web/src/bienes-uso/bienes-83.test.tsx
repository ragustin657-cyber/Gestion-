import { MantineProvider } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider } from '../auth/AuthContext';
import { BienesPage, FichaBienPage, FormEdicionBien } from './BienesPage';

const BIEN = {
  id: 'b1', numero: 7, descripcion: 'Camión', rubro: { id: 'r', nombre: 'Rodados' }, fechaAlta: '2026-03-15', valorOrigen: '1000.00', vidaUtilMeses: 60, valorResidual: '0.00', origen: 'FACTURA', estado: 'ACTIVO',
  fechaBaja: null, motivoBaja: null, vidaUtilImpositivaAnios: null, valorTerreno: '0.00', amortizaciones: [], amortizacionContabilizada: '0.00', residualContable: '1000.00', asientoAltaId: null, asientoBajaId: null,
  amortizacionInicial: '0.00', fechaAmortizacionInicial: null, centroCostoId: 'c1', bienPadreId: null, bienPadre: null,
  componentes: [{ id: 'b2', numero: 8, descripcion: 'Motor', estado: 'ACTIVO' }], valorTotal: '1000.00', finVida: '2031-02', mejoras: [],
};
let llamadas: { url: string; metodo: string; body: unknown }[] = [];
beforeEach(() => {
  llamadas = [];
  localStorage.setItem('gestion.sesion', JSON.stringify({ token: 't', usuario: { id: 'u', nombre: 'U' }, empresa: { id: 'e', razonSocial: 'SA', condicionIva: 'RESPONSABLE_INSCRIPTO' }, permisos: ['bienes.ver', 'bienes.gestionar'] }));
  vi.stubGlobal('fetch', vi.fn(async (u: string, o?: RequestInit) => {
    const url = String(u);
    llamadas.push({ url, metodo: o?.method ?? 'GET', body: o?.body ? JSON.parse(String(o.body)) : null });
    const json = (d: unknown) => new Response(JSON.stringify(d), { status: 200 });
    if (url.includes('/centros-costo')) return json([{ id: 'c1', codigo: 'ADM', nombre: 'Administración' }, { id: 'c2', codigo: 'VEN', nombre: 'Ventas' }]);
    if (url.includes('/bienes-uso/b1')) return json(BIEN);
    if (url.match(/\/bienes-uso(\?|$)/)) return json([
      { id: 'b3', numero: 9, descripcion: 'Acoplado', estado: 'ACTIVO', bienPadreId: null, bienPadre: null, rubro: 'Rodados', fechaAlta: '2026-03-15', valorOrigen: '1.00', acumulada: '0.00', residual: '1.00', motivoBaja: null },
      { id: 'b2', numero: 8, descripcion: 'Motor', estado: 'ACTIVO', bienPadreId: 'b1', bienPadre: { id: 'b1', numero: 7, descripcion: 'Camión' }, rubro: 'Rodados', fechaAlta: '2026-03-15', valorOrigen: '1.00', acumulada: '0.00', residual: '1.00', motivoBaja: null },
    ]);
    return json([]);
  }));
});
afterEach(() => { vi.unstubAllGlobals(); localStorage.clear(); });
const envolver = (n: React.ReactNode, ruta = '/') => render(<MantineProvider><Notifications /><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter initialEntries={[ruta]}><AuthProvider>{n}</AuthProvider></MemoryRouter></QueryClientProvider></MantineProvider>);

describe('bienes de uso: centro de costo y componentes (web, E83)', () => {
  it('la ficha muestra los componentes', async () => {
    envolver(<Routes><Route path="/contabilidad/bienes/:id" element={<FichaBienPage />} /></Routes>, '/contabilidad/bienes/b1');
    expect(await screen.findByText('Componentes')).toBeInTheDocument();
    expect(screen.getByText('N° 8 — Motor')).toBeInTheDocument();
    expect(await screen.findByText('ADM Administración')).toBeInTheDocument();
  });

  it('la edición cambia el centro de costo y el principal aunque tenga amortizaciones', async () => {
    let guardado = false;
    envolver(<FormEdicionBien bien={{ id: 'b2', origen: 'FACTURA', descripcion: 'Motor', vidaUtilMeses: 24, valorResidual: '0.00', fechaAlta: '2026-03-15', valorOrigen: '300.00', centroCostoId: 'c1', bienPadreId: null }} conAmortizaciones onGuardado={() => { guardado = true; }} />);
    fireEvent.click(screen.getByRole('textbox', { name: 'Centro de costo' }));
    fireEvent.click(await screen.findByRole('option', { name: 'VEN Ventas' }));
    fireEvent.click(screen.getByRole('textbox', { name: 'Componente de' }));
    fireEvent.click(await screen.findByRole('option', { name: 'N° 9 — Acoplado' }));
    // Un componente no se ofrece como principal
    expect(screen.queryByRole('option', { name: 'N° 8 — Motor' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(guardado).toBe(true));
    expect(llamadas.find((l) => l.metodo === 'PUT')!.body).toEqual({ centroCostoId: 'c2', bienPadreId: 'b3' });
  });

  it('el listado muestra de qué bien es componente', async () => {
    envolver(<BienesPage />);
    expect(await screen.findByRole('columnheader', { name: 'Componente de' })).toBeInTheDocument();
    expect(await screen.findByText('N° 7 — Camión')).toBeInTheDocument();
  });
});
