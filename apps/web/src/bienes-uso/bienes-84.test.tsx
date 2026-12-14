import { MantineProvider } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider } from '../auth/AuthContext';
import { BienesPage, FichaBienPage } from './BienesPage';

const BIEN = {
  id: 'b1', numero: 7, descripcion: 'Camión', rubro: { id: 'r', nombre: 'Rodados' }, fechaAlta: '2026-03-15', valorOrigen: '1200000.00', vidaUtilMeses: 60, valorResidual: '0.00', origen: 'FACTURA', estado: 'ACTIVO',
  fechaBaja: null, motivoBaja: null, vidaUtilImpositivaAnios: null, valorTerreno: '0.00', amortizaciones: [], amortizacionContabilizada: '0.00', residualContable: '1500000.00', asientoAltaId: null, asientoBajaId: null,
  amortizacionInicial: '0.00', fechaAmortizacionInicial: null, centroCostoId: null, bienPadreId: null, bienPadre: null, componentes: [],
  valorTotal: '1500000.00', finVida: '2032-02',
  mejoras: [{ id: 'm1', fecha: '2026-10-20', descripcion: 'Motor nuevo', importe: '300000.00', mesesAdicionales: 12, asientoId: 'a1' }],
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

describe('bienes de uso: mejoras (web, E84)', () => {
  it('la ficha muestra el valor total, el fin de la vida útil y las mejoras', async () => {
    montar();
    expect(await screen.findByText('Mejoras y revalúos')).toBeInTheDocument();
    expect(screen.getByText('Motor nuevo')).toBeInTheDocument();
    expect(screen.getAllByText('$ 1.500.000,00').length).toBeGreaterThan(0);
    expect(screen.getByText('02/2032')).toBeInTheDocument();
  });

  it('agregar una mejora y eliminar la última', async () => {
    montar();
    fireEvent.click(await screen.findByRole('button', { name: 'Agregar mejora' }));
    fireEvent.change(await screen.findByLabelText('Descripción de la mejora'), { target: { value: 'Caja' } });
    fireEvent.change(screen.getByLabelText('Importe'), { target: { value: '1000' } });
    fireEvent.change(screen.getByLabelText('Meses que agrega'), { target: { value: '6' } });
    fireEvent.click(screen.getByRole('textbox', { name: 'Cuenta de contrapartida' }));
    fireEvent.click(await screen.findByRole('option', { name: /Proveedores/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar mejora' }));
    await waitFor(() => expect(llamadas.find((l) => l.metodo === 'POST')).toBeTruthy());
    expect(llamadas.find((l) => l.metodo === 'POST')).toMatchObject({ url: expect.stringContaining('/bienes-uso/b1/mejoras'), body: { descripcion: 'Caja', importe: 1000, mesesAdicionales: 6, cuentaContrapartidaId: 'c1' } });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    fireEvent.click(screen.getByRole('button', { name: 'Eliminar mejora Motor nuevo' }));
    await waitFor(() => expect(llamadas.find((l) => l.metodo === 'DELETE')?.url).toContain('/bienes-uso/b1/mejoras/m1'));
  });

  it('revisión: el listado muestra el valor con mejoras', async () => {
    render(<MantineProvider><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter><AuthProvider><BienesPage /></AuthProvider></MemoryRouter></QueryClientProvider></MantineProvider>);
    expect(await screen.findAllByText('$ 1.500.000,00', { selector: 'td' })).toHaveLength(2);
    expect(screen.queryByText('$ 1.200.000,00')).toBeNull();
  });

  it('revisión: con mejoras no se elimina el bien ni se editan sus valores', async () => {
    ficha = { ...BIEN, origen: 'MANUAL' };
    montar();
    fireEvent.click(await screen.findByRole('button', { name: 'Editar' }));
    expect(screen.queryByRole('button', { name: 'Eliminar' })).toBeNull();
    expect(await screen.findByLabelText('Vida útil (meses)')).toBeDisabled();
  });
});
