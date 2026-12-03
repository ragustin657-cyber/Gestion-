import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../auth/AuthContext';
import { EditorFormatoPago } from './FormatosPago';

const EJEMPLO = {
  tipo: 'ANCHO_FIJO', separador: null, extension: 'txt',
  cabecera: [{ dato: 'FIJO', tipo: 'FIJO', largo: 1, valor: 'H' }, { dato: 'CUIT_EMPRESA', tipo: 'NUM', largo: 11 }],
  detalle: [{ dato: 'CBU_PROVEEDOR', tipo: 'NUM', largo: 22 }, { dato: 'IMPORTE', tipo: 'IMPORTE', largo: 15, decimales: 2, separadorDecimal: '' }],
  pie: [{ dato: 'CANTIDAD', tipo: 'NUM', largo: 6 }],
};

describe('formatos de archivo de pago (web)', () => {
  it('carga el ejemplo, muestra la vista previa, cambia a separado y guarda', async () => {
    const llamadas: { url: string; metodo: string; body: unknown }[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      llamadas.push({ url: String(url), metodo: init?.method ?? 'GET', body: init?.body ? JSON.parse(String(init.body)) : null });
      if (String(url).includes('/ejemplo')) return new Response(JSON.stringify(EJEMPLO), { status: 200 });
      if (String(url).includes('/vista-previa')) return new Response(JSON.stringify({ texto: 'H30712345678\r\nD0001\r\n', advertencias: ['El campo X se recortó'] }), { status: 200 });
      return new Response(JSON.stringify(EJEMPLO), { status: 200 });
    }));
    render(
      <MantineProvider><QueryClientProvider client={new QueryClient()}>
        <MemoryRouter><AuthProvider><EditorFormatoPago cuentaId="c1" inicial={null} /></AuthProvider></MemoryRouter>
      </QueryClientProvider></MantineProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Cargar ejemplo genérico' }));
    expect(await screen.findByDisplayValue('CBU del proveedor')).toBeInTheDocument();
    expect(screen.getByDisplayValue('CUIT de la empresa')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Cantidad de registros')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Vista previa' }));
    expect(await screen.findByText(/H30712345678/)).toBeInTheDocument();
    expect(screen.getByText('El campo X se recortó')).toBeInTheDocument();
    expect(llamadas.find((l) => l.url.includes('/vista-previa'))?.metodo).toBe('POST');

    expect(screen.queryByLabelText('Separador')).toBeNull();
    fireEvent.click(screen.getByText('Separado'));
    expect(await screen.findByLabelText('Separador')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Guardar formato' }));
    await waitFor(() => expect(llamadas.some((l) => l.metodo === 'PUT')).toBe(true));
    const put = llamadas.find((l) => l.metodo === 'PUT')!;
    expect(put.url).toContain('/tesoreria/formatos-pago/c1');
    expect(put.body).toMatchObject({ tipo: 'SEPARADO', separador: ';', detalle: EJEMPLO.detalle });
  });

  it('agrega, mueve y quita campos del detalle', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 200 })));
    render(
      <MantineProvider><QueryClientProvider client={new QueryClient()}>
        <MemoryRouter><AuthProvider><EditorFormatoPago cuentaId="c1" inicial={EJEMPLO as never} /></AuthProvider></MemoryRouter>
      </QueryClientProvider></MantineProvider>,
    );
    const filas = () => screen.getAllByLabelText(/^Dato del detalle/).map((e) => (e as HTMLSelectElement).value);
    expect(filas()).toEqual(['CBU_PROVEEDOR', 'IMPORTE']);
    fireEvent.click(screen.getByRole('button', { name: 'Subir campo 2 del detalle' }));
    expect(filas()).toEqual(['IMPORTE', 'CBU_PROVEEDOR']);
    fireEvent.click(screen.getByRole('button', { name: 'Agregar campo al detalle' }));
    expect(filas()).toHaveLength(3);
    fireEvent.click(screen.getByRole('button', { name: 'Quitar campo 1 del detalle' }));
    expect(filas()).toEqual(['CBU_PROVEEDOR', 'NUMERO_REGISTRO']);
  });
});
