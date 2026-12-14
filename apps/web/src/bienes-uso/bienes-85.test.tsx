import { MantineProvider } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider } from '../auth/AuthContext';
import { FichaBienPage } from './BienesPage';

const BIEN = {
  id: 'b1', numero: 7, descripcion: 'Camión', rubro: { id: 'r', nombre: 'Rodados' }, fechaAlta: '2026-03-15', valorOrigen: '1200000.00', vidaUtilMeses: 60, valorResidual: '0.00', origen: 'FACTURA', estado: 'ACTIVO',
  fechaBaja: null, motivoBaja: null, vidaUtilImpositivaAnios: null, valorTerreno: '0.00', amortizaciones: [], amortizacionContabilizada: '0.00', residualContable: '1500000.00', asientoAltaId: null, asientoBajaId: null,
  amortizacionInicial: '0.00', fechaAmortizacionInicial: null, centroCostoId: null, bienPadreId: null, bienPadre: null, componentes: [],
  valorTotal: '1500000.00', finVida: '2032-02',
  mejoras: [{ id: 'm1', tipo: 'REVALUO', fecha: '2026-10-20', descripcion: 'Revalúo técnico', importe: '300000.00', mesesAdicionales: 12, asientoId: 'a1' }],
};
let ficha: object = BIEN;
let llamadas: { url: string; metodo: string; body: unknown }[] = [];
beforeEach(() => {
  llamadas = [];
  ficha = BIEN;
  localStorage.setItem('gestion.sesion', JSON.stringify({ token: 't', usuario: { id: 'u', nombre: 'U' }, empresa: { id: 'e', razonSocial: 'SA', condicionIva: 'RESPONSABLE_INSCRIPTO' }, permisos: ['bienes.ver', 'bienes.gestionar', 'plancuentas.ver'] }));
  vi.stubGlobal('fetch', vi.fn(async (u: string, o?: RequestInit) => {
    const url = String(u);
    llamadas.push({ url, metodo: o?.method ?? 'GET', body: o?.body ? JSON.parse(String(o.body)) : null });
    const json = (d: unknown) => new Response(JSON.stringify(d), { status: 200 });
    if (url.includes('/plan-cuentas')) return json([{ id: 'c1', codigo: '2.1.01.001', nombre: 'Proveedores', imputable: true, hijos: [] }]);
    if (url.includes('/bienes-uso/b1')) return json(ficha);
    if (url.match(/\/bienes-uso(\?|$)/)) return json([{ id: 'b1', numero: 7, descripcion: 'Camión', rubro: 'Rodados', fechaAlta: '2026-03-15', valorOrigen: '1200000.00', valorTotal: '1500000.00', vidaUtilMeses: 60, valorResidual: '0.00', acumulada: '0.00', residual: '1500000.00', estado: 'ACTIVO', origen: 'FACTURA', bienPadre: null }]);
    return json([]);
  }));
});
afterEach(() => { vi.unstubAllGlobals(); localStorage.clear(); });
const montar = () => render(<MantineProvider><Notifications /><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter initialEntries={['/contabilidad/bienes/b1']}><AuthProvider><Routes><Route path="/contabilidad/bienes/:id" element={<FichaBienPage />} /></Routes></AuthProvider></MemoryRouter></QueryClientProvider></MantineProvider>);

describe('bienes de uso: revalúo técnico (web, E85)', () => {
  it('la tabla muestra el tipo y el revalúo se registra con el valor revaluado', async () => {
    montar();
    expect(await screen.findByText('Mejoras y revalúos')).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: 'Revalúo' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Eliminar revalúo Revalúo técnico' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Revalúo técnico' }));
    fireEvent.change(await screen.findByLabelText('Valor revaluado'), { target: { value: '1.300.000' } });
    expect(screen.getByText('Residual contable actual: $ 1.500.000,00')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('textbox', { name: 'Cuenta de contrapartida' }));
    fireEvent.click(await screen.findByRole('option', { name: /Proveedores/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar revalúo' }));
    await waitFor(() => expect(llamadas.find((l) => l.metodo === 'POST')).toBeTruthy());
    expect(llamadas.find((l) => l.metodo === 'POST')).toMatchObject({ url: expect.stringContaining('/bienes-uso/b1/revaluos'), body: { valorRevaluado: 1300000, mesesAdicionales: 0, cuentaContrapartidaId: 'c1' } });
  });
});
