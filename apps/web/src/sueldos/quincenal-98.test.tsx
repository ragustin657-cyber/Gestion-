import { MantineProvider } from '@mantine/core';
import { fireEvent, render, screen } from '@testing-library/react';
import { periodoLiquidacion } from './comun';
import { conNovedades, PanelNovedades, salidasCerrada } from './LiquidacionPage';
import { fechaPagoSugerida, TIPOS_NUEVA_LIQUIDACION } from './LiquidacionesPage';

const m = (ui: React.ReactNode) => render(<MantineProvider>{ui}</MantineProvider>);

describe('primera quincena (E98)', () => {
  it('período, tipo al crear y fecha de pago sugerida', () => {
    expect(periodoLiquidacion({ tipo: 'QUINCENA', anio: 2026, mes: 11 })).toBe('1.ª quincena 11/2026');
    expect(TIPOS_NUEVA_LIQUIDACION).toContainEqual({ value: 'QUINCENA', label: 'Primera quincena' });
    expect(fechaPagoSugerida('QUINCENA', '2026-11')).toBe('2026-11-16');
    expect(fechaPagoSugerida('MENSUAL', '2026-11')).toBe('2026-11-30');
  });

  it('en la quincena solo se cargan días u horas trabajados', () => {
    expect(conNovedades('QUINCENA')).toBe(true);
    const cambios: unknown[] = [];
    m(<PanelNovedades soloUnidades remuneracion="DIARIA" novedades={[]} conceptosFijos={[{ id: 'c1', codigo: '200', nombre: 'Premio' }]} onCambiar={(n) => cambios.push(n)} />);
    expect(screen.queryByLabelText('Horas extra 50 %')).toBeNull();
    expect(screen.queryByLabelText('200 Premio')).toBeNull();
    fireEvent.change(screen.getByLabelText('Días trabajados'), { target: { value: '8' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar novedades' }));
    expect(cambios[0]).toEqual([{ tipo: 'DIAS_TRABAJADOS', cantidad: 8 }]);
  });

  it('la quincena cerrada se paga sin asiento y no ofrece contabilizar, F.931 ni Libro', () => {
    expect(salidasCerrada({ tipo: 'QUINCENA', asiento: null })).toEqual({ contabilizar: false, declaraciones: false, pagar: true });
    expect(salidasCerrada({ tipo: 'MENSUAL', asiento: null })).toEqual({ contabilizar: true, declaraciones: true, pagar: false });
    expect(salidasCerrada({ tipo: 'MENSUAL', asiento: { id: 'a' } })).toEqual({ contabilizar: false, declaraciones: true, pagar: true });
  });

  it('mensualizado en la quincena: no hay novedades que cargar', () => {
    m(<PanelNovedades soloUnidades novedades={[]} onCambiar={() => undefined} />);
    expect(screen.getByText('En la primera quincena de un mensualizado no hay novedades: se liquidan los días 1 a 15.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Guardar novedades' })).toBeNull();
  });
});
