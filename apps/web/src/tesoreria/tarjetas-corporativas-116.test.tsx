import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MantineProvider } from '@mantine/core';
import { fireEvent, render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import { MedioEditable, MediosPago } from '../pagos/MediosPago';
import { CONCEPTOS } from '../compras/ConfigComprasPage';
import { FormResumen, totalResumen } from './TarjetasCorporativasPages';

const props = { cuentas: [], cajas: [], chequeras: [], cotizacion: '1', totalACubrir: '18150', onChange: () => {} };
const consumos = [
  { id: 'a', fecha: '2026-11-15', importe: '18150.00', descripcion: 'OP 0001-00000001 - Proveedor SA' },
  { id: 'b', fecha: '2026-11-22', importe: '5000.00', descripcion: 'OP 0001-00000002 - Otro SA' },
];

describe('tarjeta corporativa (116)', () => {
  it('el medio tarjeta corporativa elige la tarjeta y cuenta por su importe', () => {
    const medio: MedioEditable = { tipo: 'TARJETA_CORPORATIVA', monedaCodigo: 'ARS', importe: '18150', tarjetaCorporativaId: 't1' };
    render(<MantineProvider><QueryClientProvider client={new QueryClient()}><MediosPago {...props} tarjetasCorporativas={[{ id: 't1', etiqueta: 'Amex ···1234', monedaCodigo: 'ARS' }]} medios={[medio]} /></QueryClientProvider></MantineProvider>);
    expect(screen.getByDisplayValue('Amex ···1234')).toHaveAttribute('aria-label', 'Tarjeta');
    expect(screen.queryByTestId('falta-cubrir')).toBeNull();
  });

  it('la cuenta del pasivo se configura en compras', () => {
    expect(CONCEPTOS.TARJETAS_CORPORATIVAS_A_PAGAR).toBe('Tarjetas corporativas a pagar');
  });

  it('total del resumen: consumos elegidos más cargos e IVA', () => {
    expect(totalResumen(consumos, ['a'], '1000', '210')).toBe(19360);
    expect(totalResumen(consumos, ['a', 'b'], '', '')).toBe(23150);
    expect(totalResumen(consumos, [], '100,5', '')).toBe(100.5);
  });

  it('formulario del resumen: elige los consumos hasta el cierre y paga', () => {
    const onPagar = vi.fn();
    render(<MantineProvider><FormResumen consumos={consumos} fechaInicial="2026-11-20" onPagar={onPagar} cuentas={[{ value: 'c1', label: 'Nación 1' }, { value: 'c2', label: 'Galicia 2' }]} cuentaInicial="c1" /></MantineProvider>);
    // Solo se preseleccionan los consumos hasta la fecha de cierre
    expect(screen.getByLabelText('Incluir OP 0001-00000001 - Proveedor SA')).toBeChecked();
    expect(screen.getByLabelText('Incluir OP 0001-00000002 - Otro SA')).not.toBeChecked();
    fireEvent.change(screen.getByLabelText('Cargos del resumen'), { target: { value: '1000' } });
    fireEvent.change(screen.getByLabelText('IVA de los cargos'), { target: { value: '210' } });
    expect(screen.getByTestId('total-resumen')).toHaveTextContent('$ 19.360,00');
    expect(screen.getByDisplayValue('Nación 1')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Pagar resumen' }));
    expect(onPagar).toHaveBeenCalledWith({ fechaCierre: '2026-11-20', fechaPago: '2026-11-20', consumoIds: ['a'], cargos: 1000, ivaCargos: 210, cuentaBancariaId: 'c1' });
  });
});
