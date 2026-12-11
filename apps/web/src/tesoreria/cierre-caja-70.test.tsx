import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../auth/AuthContext';
import { ArqueoPage, cuerpoArqueo, totalBilletes } from './BancosCajasPages';
import { DiferenciaCambioPage } from './DiferenciaCambioPage';

const ARQUEO = { id: 'a1', numero: 3, fecha: '2026-11-12', cajaId: 'k1', saldoSistema: '5000', contado: '5000', diferencia: '0', motivo: null, cierra: true, reabiertoEn: null };
const GRUPOS = {
  fecha: '2026-11-30',
  grupos: [
    { cuentaContableId: 'cc1', cuenta: '1.1.01.006 Banco en dólares', monedaCodigo: 'USD', saldoMoneda: '1000', cotizacion: '1100', valorPesos: '1100000', saldoContable: '1000000', ajuste: '100000', aviso: null },
    { cuentaContableId: 'cc2', cuenta: '1.1.01.002 Bancos', monedaCodigo: null, saldoMoneda: null, cotizacion: null, valorPesos: null, saldoContable: '5000', ajuste: null, aviso: 'La cuenta contable la usan cuentas de distinta moneda' },
  ],
};
let llamadas: { url: string; metodo: string; body: unknown }[] = [];
beforeEach(() => {
  localStorage.setItem('gestion.sesion', JSON.stringify({ token: 't', usuario: { id: 'u', nombre: 'U' }, empresa: { id: 'e', razonSocial: 'E', condicionIva: 'RESPONSABLE_INSCRIPTO' }, permisos: ['tesoreria.ver', 'tesoreria.operar'] }));
  llamadas = [];
  vi.stubGlobal('fetch', vi.fn(async (u: string, init?: RequestInit) => {
    const url = String(u);
    const metodo = init?.method ?? 'GET';
    llamadas.push({ url, metodo, body: init?.body ? JSON.parse(String(init.body)) : null });
    const json = (d: unknown) => new Response(JSON.stringify(d), { status: 200 });
    if (url.includes('/tesoreria/arqueos/a1/reabrir')) return json({ ...ARQUEO, cierra: false });
    if (url.includes('/tesoreria/arqueos')) return json({ items: [ARQUEO], total: 1 });
    if (url.includes('/tesoreria/diferencia-cambio/ajustes')) return json({ items: [], total: 0 });
    if (url.includes('/tesoreria/diferencia-cambio') && metodo === 'POST') return json({ id: 'x', numero: 1, asientoId: 'as' });
    if (url.includes('/tesoreria/diferencia-cambio')) return json(GRUPOS);
    return json([]);
  }));
});
afterEach(() => { vi.unstubAllGlobals(); localStorage.clear(); });
const envolver = (n: React.ReactNode) => render(<MantineProvider><QueryClientProvider client={new QueryClient()}><MemoryRouter><AuthProvider>{n}</AuthProvider></MemoryRouter></QueryClientProvider></MantineProvider>);

describe('cierre de caja y diferencia de cambio (web, E70)', () => {
  it('E70: los billetes suman el contado y el cuerpo lleva cierra y denominaciones', () => {
    const filas = [{ valor: '1000', cantidad: '4' }, { valor: '500', cantidad: '2' }, { valor: '', cantidad: '' }];
    expect(totalBilletes(filas)).toBe(5000);
    expect(cuerpoArqueo({ fecha: '2026-11-12', cajaId: 'k1', contado: '5000', motivo: '', cierra: true, billetes: filas })).toEqual({
      fecha: '2026-11-12', cajaId: 'k1', contado: 5000, motivo: null, cierra: true, denominaciones: [{ valor: 1000, cantidad: 4 }, { valor: 500, cantidad: 2 }],
    });
    expect(cuerpoArqueo({ fecha: '2026-11-12', cajaId: 'k1', contado: '10', motivo: 'x', cierra: false, billetes: [] })).toEqual({
      fecha: '2026-11-12', cajaId: 'k1', contado: 10, motivo: 'x', cierra: false, denominaciones: null,
    });
  });

  it('E70: el listado muestra el cierre y Reabrir pide motivo', async () => {
    envolver(<ArqueoPage />);
    expect(await screen.findByRole('columnheader', { name: 'Cierre' })).toBeInTheDocument();
    expect(screen.getByLabelText('Cerrar la caja hasta esta fecha')).toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: 'Reabrir' }));
    fireEvent.change(await screen.findByLabelText('Motivo de la reapertura'), { target: { value: 'Faltó un gasto' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar reapertura' }));
    await waitFor(() => expect(llamadas.find((l) => l.url.includes('/arqueos/a1/reabrir'))).toMatchObject({ metodo: 'POST', body: { motivo: 'Faltó un gasto' } }));
  });

  it('E70: diferencia de cambio muestra grupos y avisos y genera el asiento', async () => {
    envolver(<DiferenciaCambioPage />);
    expect(await screen.findByText('1.1.01.006 Banco en dólares')).toBeInTheDocument();
    expect(screen.getByText('La cuenta contable la usan cuentas de distinta moneda')).toBeInTheDocument();
    expect(screen.getByText('$ 100.000,00')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Generar asiento' }));
    await waitFor(() => expect(llamadas.find((l) => l.metodo === 'POST' && l.url.includes('/diferencia-cambio'))?.body).toMatchObject({ fecha: expect.any(String) }));
  });
});
