import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { TramosAprobacion } from './TramosAprobacion';

const ROLES = [{ id: 'r1', nombre: 'Gerente' }, { id: 'r2', nombre: 'Director' }];
let tramos: unknown[] = [];
let enviado: unknown = null;
let errorPut: string | null = null;

beforeEach(() => {
  enviado = null;
  errorPut = null;
  tramos = [{ desde: '0', niveles: [{ nombre: 'Jefe', rolIds: [] }] }, { desde: '20000000', niveles: [{ nombre: 'Gerente', rolIds: ['r1'] }, { nombre: 'Director', rolIds: ['r2'] }] }];
  vi.stubGlobal('fetch', vi.fn(async (u: string, init?: RequestInit) => {
    const url = String(u);
    if (url.includes('/roles')) return new Response(JSON.stringify(ROLES), { status: 200 });
    if (init?.method === 'PUT') {
      enviado = JSON.parse(String(init.body));
      if (errorPut) return new Response(JSON.stringify({ statusCode: 400, message: errorPut }), { status: 400 });
      return new Response(JSON.stringify(enviado), { status: 200 });
    }
    return new Response(JSON.stringify({ tramos }), { status: 200 });
  }));
});
afterEach(() => vi.unstubAllGlobals());

const envolver = () => render(<MantineProvider><QueryClientProvider client={new QueryClient()}><TramosAprobacion ruta="/compras/config/aprobacion" /></QueryClientProvider></MantineProvider>);

describe('TramosAprobacion (E68)', () => {
  it('E68: muestra los tramos con sus niveles en orden y los roles por nombre', async () => {
    envolver();
    expect(await screen.findByDisplayValue('Director')).toBeInTheDocument();
    const niveles = screen.getAllByLabelText('Nombre del nivel').map((i) => (i as HTMLInputElement).value);
    expect(niveles).toEqual(['Jefe', 'Gerente', 'Director']);
    expect(screen.getAllByText('Gerente').length).toBeGreaterThan(0);
  });

  it('E68: un nivel sin roles se muestra como "Cualquiera con permiso de aprobar"', async () => {
    envolver();
    expect(await screen.findByPlaceholderText('Cualquiera con permiso de aprobar')).toBeInTheDocument();
  });

  it('E68: agregar un tramo y un nivel y guardar manda el PUT con { tramos }', async () => {
    tramos = [];
    envolver();
    fireEvent.click(await screen.findByRole('button', { name: 'Agregar tramo' }));
    fireEvent.change(screen.getByLabelText('Desde $'), { target: { value: '5000' } });
    fireEvent.change(screen.getByLabelText('Nombre del nivel'), { target: { value: 'Gerente' } });
    fireEvent.click(screen.getByRole('button', { name: 'Agregar nivel' }));
    fireEvent.change(screen.getAllByLabelText('Nombre del nivel')[1], { target: { value: 'Director' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar tramos' }));
    await waitFor(() => expect(enviado).toEqual({ tramos: [{ desde: 5000, niveles: [{ nombre: 'Gerente', rolIds: [] }, { nombre: 'Director', rolIds: [] }] }] }));
  });

  it('E68: el error del servidor se muestra (desde repetido)', async () => {
    errorPut = 'Hay dos tramos con el mismo monto desde';
    envolver();
    fireEvent.click(await screen.findByRole('button', { name: 'Guardar tramos' }));
    expect(await screen.findByText('Hay dos tramos con el mismo monto desde')).toBeInTheDocument();
  });
  it('E68 fix: el monto desde acepta puntos de miles y coma decimal', async () => {
    tramos = [];
    envolver();
    fireEvent.click(await screen.findByRole('button', { name: 'Agregar tramo' }));
    fireEvent.change(screen.getByLabelText('Desde $'), { target: { value: '1.000.000,50' } });
    fireEvent.change(screen.getByLabelText('Nombre del nivel'), { target: { value: 'Gerente' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar tramos' }));
    await waitFor(() => expect(enviado).toEqual({ tramos: [{ desde: 1000000.5, niveles: [{ nombre: 'Gerente', rolIds: [] }] }] }));
  });

  it('E68 fix: un monto desde vacío o inválido no se manda como 0: muestra el error', async () => {
    tramos = [];
    envolver();
    fireEvent.click(await screen.findByRole('button', { name: 'Agregar tramo' }));
    fireEvent.change(screen.getByLabelText('Nombre del nivel'), { target: { value: 'Gerente' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar tramos' }));
    expect(await screen.findByText('El monto desde del tramo 1 no es válido')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Desde $'), { target: { value: 'mil' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar tramos' }));
    expect(await screen.findByText('El monto desde del tramo 1 no es válido')).toBeInTheDocument();
    expect(enviado).toBeNull();
  });
  it('E68b: la ayuda dice qué se aprueba solo según el primer tramo', async () => {
    const { unmount } = envolver();
    expect(await screen.findByText(/Todas las órdenes requieren firma/)).toBeInTheDocument();
    unmount();
    tramos = [{ desde: '1000000', niveles: [{ nombre: 'Jefe', rolIds: [] }] }];
    const otra = envolver();
    expect(await screen.findByText(/Las órdenes de hasta \$ 1\.000\.000,00 se aprueban solas/)).toBeInTheDocument();
    otra.unmount();
    tramos = [];
    envolver();
    expect(await screen.findByText(/Sin tramos, todas las órdenes requieren una firma/)).toBeInTheDocument();
  });
});
