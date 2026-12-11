import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../auth/AuthContext';
import { cuerpoRendicion, FondosFijosPage } from './FondosFijosPage';

const RESUMEN = [{ cajaId: 'k1', nombre: 'Caja chica', monedaCodigo: 'ARS', montoFondo: '10000', saldo: '7000', pendienteReponer: '3000', diferencia: '0', presentadas: 1 }];
const RENDICIONES = { items: [
  { id: 'r1', numero: 1, cajaId: 'k1', fecha: '2026-11-15', estado: 'PRESENTADA', total: '3000', motivoRechazo: null, transferenciaId: null },
  { id: 'r2', numero: 2, cajaId: 'k1', fecha: '2026-11-16', estado: 'APROBADA', total: '500', motivoRechazo: null, transferenciaId: null },
], total: 2 };
let llamadas: { url: string; metodo: string; body: unknown }[] = [];
beforeEach(() => {
  localStorage.setItem('gestion.sesion', JSON.stringify({ token: 't', usuario: { id: 'u', nombre: 'U' }, empresa: { id: 'e', razonSocial: 'E', condicionIva: 'RESPONSABLE_INSCRIPTO' }, permisos: ['tesoreria.ver', 'tesoreria.operar', 'tesoreria.aceptar', 'tesoreria.anular'] }));
  llamadas = [];
  vi.stubGlobal('fetch', vi.fn(async (u: string, init?: RequestInit) => {
    const url = String(u);
    const metodo = init?.method ?? 'GET';
    llamadas.push({ url, metodo, body: init?.body ? JSON.parse(String(init.body)) : null });
    const json = (d: unknown) => new Response(JSON.stringify(d), { status: 200 });
    if (metodo !== 'GET') return json({ id: 'r1', numero: 1, estado: 'APROBADA' });
    if (url.includes('/fondos-fijos/rendiciones')) return json(RENDICIONES);
    if (url.includes('/fondos-fijos')) return json(RESUMEN);
    if (url.includes('/tesoreria/cajas')) return json([{ id: 'k1', nombre: 'Caja chica', monedaCodigo: 'ARS', activa: true, sucursalId: 's', sucursal: { nombre: 'Central' }, fondoFijo: true }]);
    return json([]);
  }));
});
afterEach(() => { vi.unstubAllGlobals(); localStorage.clear(); });
const envolver = (n: React.ReactNode) => render(<MantineProvider><QueryClientProvider client={new QueryClient()}><MemoryRouter><AuthProvider>{n}</AuthProvider></MemoryRouter></QueryClientProvider></MantineProvider>);

describe('fondos fijos (web, E72)', () => {
  it('E72: cuerpo de la rendición con renglones completos', () => {
    expect(cuerpoRendicion('k1', '2026-11-15', [
      { fecha: '2026-11-12', cuentaContableId: 'c1', concepto: ' Taxi ', proveedor: '', comprobante: 'T 1', importe: '1500,5' },
      { fecha: '', cuentaContableId: '', concepto: '', proveedor: '', comprobante: '', importe: '' },
    ])).toEqual({ cajaId: 'k1', fecha: '2026-11-15', renglones: [{ fecha: '2026-11-12', cuentaContableId: 'c1', concepto: 'Taxi', proveedor: null, comprobante: 'T 1', importe: 1500.5 }] });
  });

  it('E72: resumen del fondo y acciones según estado', async () => {
    envolver(<FondosFijosPage />);
    expect((await screen.findAllByText('Caja chica')).length).toBeGreaterThan(0);
    expect(screen.getByText('$ 3.000,00', { selector: '[data-testid="pendiente-k1"]' })).toBeInTheDocument();
    const fila1 = (await screen.findByText('Presentada')).closest('tr')!;
    fireEvent.click(within(fila1).getByRole('button', { name: 'Aprobar' }));
    await waitFor(() => expect(llamadas.find((l) => l.url.includes('/rendiciones/r1/aprobar'))?.metodo).toBe('POST'));
    const fila2 = screen.getByText('Aprobada').closest('tr')!;
    expect(within(fila2).getByRole('button', { name: 'Reponer' })).toBeInTheDocument();
    expect(within(fila2).getByRole('button', { name: 'Anular' })).toBeInTheDocument();
  });

  it('E72 revisión: el formulario vuelve vacío tras guardar y Anular aparece también en presentada', async () => {
    envolver(<FondosFijosPage />);
    const fila1 = (await screen.findByText('Presentada')).closest('tr')!;
    expect(within(fila1).getByRole('button', { name: 'Anular' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Nueva rendición' }));
    fireEvent.change(await screen.findByLabelText('Concepto 1'), { target: { value: 'Taxi' } });
    expect(screen.getByLabelText('Concepto 1')).toHaveValue('Taxi');
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByLabelText('Concepto 1')).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Nueva rendición' }));
    expect(await screen.findByLabelText('Concepto 1')).toHaveValue('');
  });
});
