import { MantineProvider } from '@mantine/core';
import { render, screen } from '@testing-library/react';
import { SelectorCheques } from './tesoreria/SelectorCheques';
import { nombreLibro } from './sueldos/LiquidacionPage';

describe('pulido (122)', () => {
  it('el selector de cheques totaliza por moneda', () => {
    const cheques = [
      { id: 'a', banco: 'Galicia', numero: '1', libradorNombre: 'Uno SA', fechaPago: '2026-12-01', monedaCodigo: 'ARS', importe: '50000' },
      { id: 'b', banco: 'Nación', numero: '2', libradorNombre: 'Dos SA', fechaPago: '2026-12-10', monedaCodigo: 'USD', importe: '300' },
    ];
    render(<MantineProvider><SelectorCheques cheques={cheques} seleccion={['a', 'b']} onChange={() => {}} /></MantineProvider>);
    expect(screen.getByTestId('total-seleccionado')).toHaveTextContent('Total seleccionado: $ 50.000,00 + US$ 300,00');
  });

  it('el archivo del Libro de Sueldos no se pisa entre liquidaciones del mismo mes', () => {
    expect(nombreLibro({ id: 'abcdef12-3456', anio: 2026, mes: 3, tipo: 'FINAL' })).toBe('LSD-202603-FINAL-abcdef12.txt');
  });
});
