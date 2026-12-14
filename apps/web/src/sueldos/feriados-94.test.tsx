import { MantineProvider } from '@mantine/core';
import { fireEvent, render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import { FormFeriado, TablaFeriados, textoDiasPeriodo } from './VacacionesPage';
import { VacacionesConvenio } from './ConveniosPage';

const m = (ui: React.ReactNode) => render(<MantineProvider>{ui}</MantineProvider>);

describe('feriados y vacaciones en días hábiles (E94)', () => {
  it('lista los feriados y permite quitarlos', () => {
    const onQuitar = vi.fn();
    m(<TablaFeriados feriados={[{ id: 'f1', fecha: '2026-12-08', descripcion: 'Inmaculada Concepción' }]} onQuitar={onQuitar} />);
    expect(screen.getByText('08/12/2026')).toBeTruthy();
    expect(screen.getByText('Inmaculada Concepción')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Quitar' }));
    expect(onQuitar).toHaveBeenCalledWith('f1');
  });

  it('agrega un feriado con fecha y descripción', () => {
    const onAgregar = vi.fn();
    m(<FormFeriado onAgregar={onAgregar} />);
    fireEvent.change(screen.getByLabelText('Fecha'), { target: { value: '2026-12-25' } });
    fireEvent.change(screen.getByLabelText('Descripción'), { target: { value: ' Navidad ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Agregar' }));
    expect(onAgregar).toHaveBeenCalledWith({ fecha: '2026-12-25', descripcion: 'Navidad' });
  });

  it('muestra los días hábiles cuando difieren de los corridos', () => {
    expect(textoDiasPeriodo({ dias: 7, diasSaldo: 4 })).toBe('7 (4 hábiles)');
    expect(textoDiasPeriodo({ dias: 7, diasSaldo: 7 })).toBe('7');
  });

  it('guarda las vacaciones del convenio', () => {
    const onGuardar = vi.fn();
    m(<VacacionesConvenio convenio={{ vacacionesHabiles: false, diasVacacionesAdicionales: 0 }} onGuardar={onGuardar} />);
    fireEvent.click(screen.getByLabelText('Vacaciones en días hábiles'));
    fireEvent.change(screen.getByLabelText('Días adicionales de vacaciones'), { target: { value: '3' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar vacaciones' }));
    expect(onGuardar).toHaveBeenCalledWith({ vacacionesHabiles: true, diasVacacionesAdicionales: 3 });
  });
});

describe('ficha del empleado (E94)', () => {
  it('el período muestra los días hábiles que descuenta', async () => {
    const { textoPeriodoEmpleado } = await import('./EmpleadosPage');
    expect(textoPeriodoEmpleado({ anio: 2026, desde: '2026-12-07', hasta: '2026-12-13', dias: 7, diasSaldo: 4, liquidado: false })).toBe('07/12/2026 al 13/12/2026 · 7 días (4 hábiles) (2026)');
    expect(textoPeriodoEmpleado({ anio: 2026, desde: '2026-12-07', hasta: '2026-12-13', dias: 7, diasSaldo: 7, liquidado: true })).toBe('07/12/2026 al 13/12/2026 · 7 días (2026) · pagado');
  });
});
