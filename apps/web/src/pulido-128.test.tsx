import { MantineProvider } from '@mantine/core';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { FormLiquidacion } from './tesoreria/TarjetasPages';

describe('pulido (128): propuesta de costo financiero', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('al destildar todos los cupones se quita la propuesta que el usuario no cambió', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ costoFinanciero: '120.00', ivaCostoFinanciero: '25.20' }), { status: 200, headers: { 'content-type': 'application/json' } })));
    const cupones = [{ id: 'c1', fecha: '2026-11-02', numero: '1001', lote: null, cuotas: 3, importe: '1000.00', cliente: 'Uno' }];
    render(<MantineProvider><FormLiquidacion cupones={cupones} onConfirmar={() => {}} /></MantineProvider>);
    fireEvent.click(screen.getByLabelText('Cupón 1001'));
    await waitFor(() => expect((screen.getByLabelText('Costo financiero') as HTMLInputElement).value).toBe('120.00'));
    fireEvent.click(screen.getByLabelText('Cupón 1001'));
    await waitFor(() => expect((screen.getByLabelText('Costo financiero') as HTMLInputElement).value).toBe(''));
    expect((screen.getByLabelText('IVA del costo financiero') as HTMLInputElement).value).toBe('');
  });
});

describe('pulido (128): hoja de Ganancias', () => {
  it('muestra el impuesto determinado del mes antes del tope', async () => {
    const { HojaGananciasVista } = await import('./sueldos/GananciasPages');
    const hoja = { mes: 3, bruta: '1000', aportes: '170', gananciaNeta: '830', deducciones: [], personales: { gni: '100', especial: '100', cargas: '0' }, sujeta: '630', tramo: { desde: '0', fijo: '0', porcentaje: '5' }, impuesto: '31.5', retenidoAnterior: '60', pagosACuenta: '0', calculado: '-28.5', topeMes: '350', importe: '-20', noRetenido: '0', avisos: [] };
    render(<MantineProvider><HojaGananciasVista hoja={hoja as never} /></MantineProvider>);
    expect(screen.getByText('Impuesto determinado del mes').closest('tr')).toHaveTextContent('-$ 28,50');
  });
});

describe('pulido (129): propuesta al destildar, editar y volver a tildar', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('lo editado a mano después de destildar no se pisa al volver a tildar', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ costoFinanciero: '120.00', ivaCostoFinanciero: '25.20' }), { status: 200, headers: { 'content-type': 'application/json' } })));
    const cupones = [{ id: 'c1', fecha: '2026-11-02', numero: '1001', lote: null, cuotas: 3, importe: '1000.00', cliente: 'Uno' }];
    render(<MantineProvider><FormLiquidacion cupones={cupones} onConfirmar={() => {}} /></MantineProvider>);
    const costo = () => screen.getByLabelText('Costo financiero') as HTMLInputElement;
    fireEvent.click(screen.getByLabelText('Cupón 1001'));
    await waitFor(() => expect(costo().value).toBe('120.00'));
    fireEvent.click(screen.getByLabelText('Cupón 1001'));
    await waitFor(() => expect(costo().value).toBe(''));
    fireEvent.change(costo(), { target: { value: '99' } });
    fireEvent.click(screen.getByLabelText('Cupón 1001'));
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    await new Promise((ok) => setTimeout(ok, 20));
    expect(costo().value).toBe('99');
  });
});
