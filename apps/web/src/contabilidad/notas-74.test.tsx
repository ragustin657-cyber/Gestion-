import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../auth/AuthContext';
import { camposCuenta } from '../paginas/PlanCuentasPage';
import { AnexoGastosPage } from './EstadosPages';
import { NotasPage } from './NotasPage';

const NOTAS = [
  { id: 'n1', orden: 1, titulo: 'Bases de presentación', texto: 'Pesos' },
  { id: 'n2', orden: 2, titulo: 'Criterios de valuación', texto: 'Costo' },
];
const ANEXO = {
  desde: '2026-01-01', hasta: '2026-12-31', columnas: ['COSTO', 'ADMINISTRACION', 'COMERCIALIZACION', 'FINANCIACION', 'SIN_CLASIFICAR'],
  filas: [{ codigo: '5.1.01', nombre: 'Costo de mercaderías vendidas', importes: { COSTO: '50000' }, total: '50000' }],
  totales: { COSTO: '50000', ADMINISTRACION: '0', COMERCIALIZACION: '0', FINANCIACION: '0', SIN_CLASIFICAR: '0' }, total: '50000', control: '0', aviso: 'Hay 1 cuentas de gastos sin función asignada',
};
let llamadas: { url: string; metodo: string; body: unknown }[] = [];
beforeEach(() => {
  localStorage.setItem('gestion.sesion', JSON.stringify({ token: 't', usuario: { id: 'u', nombre: 'U' }, empresa: { id: 'e', razonSocial: 'E', condicionIva: 'RESPONSABLE_INSCRIPTO' }, permisos: ['plancuentas.ver', 'contabilidad.cerrar'] }));
  llamadas = [];
  vi.stubGlobal('fetch', vi.fn(async (u: string, init?: RequestInit) => {
    const url = String(u);
    const metodo = init?.method ?? 'GET';
    llamadas.push({ url, metodo, body: init?.body ? JSON.parse(String(init.body)) : null });
    const json = (d: unknown) => new Response(JSON.stringify(d), { status: 200 });
    if (metodo !== 'GET') return json({ ok: true });
    if (url.includes('/contabilidad/ejercicios')) return json([{ id: 'e1', numero: 1, desde: '2026-01-01', hasta: '2026-12-31', estado: 'ABIERTO' }]);
    if (url.includes('/contabilidad/notas')) return json(NOTAS);
    if (url.includes('anexo-gastos')) return json(ANEXO);
    return json([]);
  }));
});
afterEach(() => { vi.unstubAllGlobals(); localStorage.clear(); });
const envolver = (n: React.ReactNode) => render(<MantineProvider><QueryClientProvider client={new QueryClient()}><MemoryRouter><AuthProvider>{n}</AuthProvider></MemoryRouter></QueryClientProvider></MantineProvider>);

describe('notas, anexo de gastos y función del gasto (web, E74)', () => {
  it('E74: lista las notas del ejercicio, mueve una y copia del anterior', async () => {
    envolver(<NotasPage />);
    const fila = (await screen.findByText('Criterios de valuación')).closest('tr')!;
    expect(within(fila).getByText('2')).toBeInTheDocument();
    fireEvent.click(within(fila).getByRole('button', { name: 'Subir' }));
    await waitFor(() => expect(llamadas.find((l) => l.url.includes('/contabilidad/notas/n2/mover'))?.body).toEqual({ direccion: 'ARRIBA' }));
    fireEvent.click(screen.getByRole('button', { name: 'Copiar del ejercicio anterior' }));
    await waitFor(() => expect(llamadas.find((l) => l.url.includes('/contabilidad/notas/copiar'))?.body).toEqual({ ejercicioId: 'e1' }));
    expect(screen.getByRole('button', { name: 'Juego completo (PDF)' })).toBeInTheDocument();
  });

  it('E74: anexo de gastos con columnas por función y aviso', async () => {
    envolver(<AnexoGastosPage />);
    expect(await screen.findByText('5.1.01 Costo de mercaderías vendidas')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Comercialización' })).toBeInTheDocument();
    expect(screen.getByText('Hay 1 cuentas de gastos sin función asignada')).toBeInTheDocument();
  });

  it('E74: el campo de función del gasto aparece solo en cuentas de resultado negativo', () => {
    expect(camposCuenta('RESULTADO_NEGATIVO', []).map((c) => c.nombre)).toContain('funcionGasto');
    expect(camposCuenta('ACTIVO', []).map((c) => c.nombre)).not.toContain('funcionGasto');
  });
});
