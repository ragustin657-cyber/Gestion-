import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../auth/AuthContext';
import { BalancePresupuestadoPage, FinancieroPresupuestoPage } from './BalancePresupuestadoPage';
import { type Grilla } from './comun';
import { GrillaPresupuesto, PresupuestosPage } from './PresupuestosPage';

const envolver = (n: ReactNode) => render(<MantineProvider><QueryClientProvider client={new QueryClient()}><MemoryRouter><AuthProvider>{n}</AuthProvider></MemoryRouter></QueryClientProvider></MantineProvider>);
const base = { observaciones: null, ejercicioId: 'e1', totalIngresos: '0.00', totalEgresos: '0.00', motivoRechazo: null };
const LISTA = [
  { ...base, id: 'a', nombre: 'Borrador A', vigente: false, estado: 'BORRADOR' },
  { ...base, id: 'b', nombre: 'Presentado B', vigente: false, estado: 'PRESENTADO' },
  { ...base, id: 'c', nombre: 'Aprobado C', vigente: false, estado: 'APROBADO' },
  { ...base, id: 'd', nombre: 'Rechazado D', vigente: false, estado: 'RECHAZADO', motivoRechazo: 'Muy optimista' },
];
const BALANCE = {
  presupuesto: { id: 'c', nombre: 'Aprobado C' }, mes: '2026-12', resultado: '300000.00', control: '50000.00',
  avisos: ['El presupuesto patrimonial no cierra con el de resultados: diferencia 50000.00'],
  activo: { filas: [{ cuentaId: 'x', codigo: '1.1.01.002', nombre: 'Banco', inicial: '0.00', variacion: '1000000.00', presupuestado: '1000000.00', real: '900000.00', desvio: '-100000.00' }], total: { presupuestado: '1000000.00', real: '900000.00', desvio: '-100000.00' } },
  pasivo: { filas: [], total: { presupuestado: '0.00', real: '0.00', desvio: '0.00' } },
  patrimonioNeto: { filas: [], total: { presupuestado: '0.00', real: '0.00', desvio: '0.00' } },
};
const FINANCIERO = {
  presupuesto: { id: 'c', nombre: 'Aprobado C' }, rubroEfectivo: '1.1.01', avisos: ['Saldo presupuestado negativo en 04/2026'],
  meses: [{ mes: '2026-04', inicial: '1000000.00', variacion: '-1200000.00', final: '-200000.00', real: null, desvio: null }],
};
let llamadas: string[] = [];
beforeEach(() => {
  llamadas = [];
  localStorage.setItem('gestion.sesion', JSON.stringify({ token: 't', usuario: { id: 'u', nombre: 'U' }, empresa: { id: 'a', razonSocial: 'SA', condicionIva: 'RESPONSABLE_INSCRIPTO' }, permisos: ['presupuesto.ver', 'presupuesto.editar', 'presupuesto.aprobar'] }));
  vi.stubGlobal('fetch', vi.fn(async (u: string, init?: RequestInit) => {
    const url = String(u);
    const json = (d: unknown) => new Response(JSON.stringify(d), { status: 200 });
    if (init?.method === 'POST') { llamadas.push(url); return json({}); }
    if (url.includes('/contabilidad/ejercicios')) return json([{ id: 'e1', numero: 1, desde: '2026-01-01', hasta: '2026-12-31', estado: 'ABIERTO', periodos: [] }]);
    if (url.includes('/balance')) return json(BALANCE);
    if (url.includes('/financiero')) return json(FINANCIERO);
    if (url.includes('/presupuestos')) return json(LISTA);
    return json([]);
  }));
});
afterEach(() => { vi.unstubAllGlobals(); localStorage.clear(); });

describe('presupuestos (web, E77)', () => {
  it('E77: estado del circuito y acciones según estado', async () => {
    envolver(<PresupuestosPage />);
    const fila = async (n: string) => within((await screen.findByText(n)).closest('tr')!);
    const a = await fila('Borrador A');
    expect(a.getByText('Borrador')).toBeInTheDocument();
    expect(a.queryByRole('button', { name: 'Marcar vigente' })).toBeNull();
    const b = await fila('Presentado B');
    expect(b.getByRole('button', { name: 'Aprobar' })).toBeInTheDocument();
    expect(b.getByRole('button', { name: 'Rechazar' })).toBeInTheDocument();
    expect(b.queryByRole('button', { name: 'Eliminar' })).toBeNull();
    const c = await fila('Aprobado C');
    expect(c.getByRole('button', { name: 'Marcar vigente' })).toBeInTheDocument();
    expect(c.getByRole('button', { name: 'Reabrir' })).toBeInTheDocument();
    expect((await fila('Rechazado D')).getByText(/Muy optimista/)).toBeInTheDocument();
    fireEvent.click(a.getByRole('button', { name: 'Presentar' }));
    await waitFor(() => expect(llamadas.some((x) => x.endsWith('/presupuestos/a/presentar'))).toBe(true));
  });

  it('E77: las líneas patrimoniales admiten negativos; las de resultados no', () => {
    const cambios: unknown[] = [];
    const g: Grilla = {
      presupuesto: { id: 'p', nombre: 'P', vigente: false }, meses: ['2026-04'],
      lineas: [
        { cuentaContableId: 'b', codigo: '1.1.01.002', nombre: 'Banco', tipo: 'ACTIVO', centroCostoId: null, centroCosto: null, importes: { '2026-04': '0.00' }, total: '0.00' },
        { cuentaContableId: 'v', codigo: '4.1.01', nombre: 'Ventas', tipo: 'INGRESO', centroCostoId: null, centroCosto: null, importes: { '2026-04': '0.00' }, total: '0.00' },
      ],
      totales: { porMes: { '2026-04': '0.00' }, ingresos: '0.00', egresos: '0.00', resultado: '0.00' },
    };
    render(<MantineProvider><MemoryRouter><GrillaPresupuesto grilla={g} editable onCambiar={(l, imp) => cambios.push([l.codigo, imp])} /></MemoryRouter></MantineProvider>);
    for (const codigo of ['1.1.01.002', '4.1.01']) {
      const celda = screen.getByLabelText(`${codigo} 04/2026`);
      fireEvent.change(celda, { target: { value: '-1.200.000' } });
      fireEvent.blur(celda);
    }
    expect(cambios).toEqual([['1.1.01.002', { '2026-04': -1200000 }]]);
  });

  it('E77: balance presupuestado con control y presupuesto financiero con aviso', async () => {
    envolver(<BalancePresupuestadoPage />);
    expect(await screen.findByText('1.1.01.002 Banco')).toBeInTheDocument();
    expect(screen.getByText('El presupuesto patrimonial no cierra con el de resultados: diferencia 50000.00')).toBeInTheDocument();
    expect(screen.getByTestId('control-balance')).toHaveTextContent('50.000,00');
  });

  it('E77: presupuesto financiero con saldo negativo', async () => {
    envolver(<FinancieroPresupuestoPage />);
    expect(await screen.findByText('Saldo presupuestado negativo en 04/2026')).toBeInTheDocument();
    expect(screen.getByText('-$ 200.000,00')).toBeInTheDocument();
  });
});
