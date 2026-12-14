import { MantineProvider } from '@mantine/core';
import { fireEvent, render, screen } from '@testing-library/react';
import { FormEventual, TablaEventuales } from './EmpleadosPage';
import { ObservacionLibro } from './LiquidacionPage';
import { FormRectificativa } from './LiquidacionesPage';

const m = (ui: React.ReactNode) => render(<MantineProvider>{ui}</MantineProvider>);

describe('Libro de Sueldos: 05, 06 y RE (E99)', () => {
  it('asignaciones eventuales: tabla y alta', () => {
    m(<TablaEventuales filas={[{ id: 'a', empleadoId: 'e', cuitUsuaria: '30712345671', categoria: 'OPER', puesto: 'A1', desde: '2026-11-01', hasta: null }]} />);
    expect(screen.getByText('30-71234567-1')).toBeTruthy();
    expect(screen.getByText('01/11/2026')).toBeTruthy();
    expect(screen.getByText('Sin fin')).toBeTruthy();
  });

  it('alta de asignación eventual', () => {
    const guardados: unknown[] = [];
    m(<FormEventual onGuardar={(d) => guardados.push(d)} />);
    fireEvent.change(screen.getByLabelText('CUIT de la empresa usuaria'), { target: { value: '30-71234567-1' } });
    fireEvent.change(screen.getByLabelText('Categoría'), { target: { value: 'OPER' } });
    fireEvent.change(screen.getByLabelText('Puesto'), { target: { value: 'A1' } });
    fireEvent.change(screen.getByLabelText('Desde'), { target: { value: '2026-11-01' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar asignación' }));
    expect(guardados[0]).toEqual({ cuitUsuaria: '30-71234567-1', categoria: 'OPER', puesto: 'A1', desde: '2026-11-01', hasta: null });
  });

  it('observación del Libro', () => {
    const textos: string[] = [];
    m(<ObservacionLibro valor="Licencia" onGuardar={(t) => textos.push(t)} />);
    const campo = screen.getByLabelText('Observación del Libro (registro 06)') as HTMLInputElement;
    expect(campo.value).toBe('Licencia');
    expect(campo.maxLength).toBe(80);
    fireEvent.change(campo, { target: { value: 'Licencia por examen' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar observación' }));
    expect(textos).toEqual(['Licencia por examen']);
  });

  it('observación sin permiso: solo lectura', () => {
    m(<ObservacionLibro valor="Licencia" />);
    expect((screen.getByLabelText('Observación del Libro (registro 06)') as HTMLInputElement).readOnly).toBe(true);
    expect(screen.queryByRole('button', { name: 'Guardar observación' })).toBeNull();
  });

  it('rectificativa: mes y empleados', () => {
    const pedidos: unknown[] = [];
    m(<FormRectificativa mesInicial="2026-12" empleados={[{ value: 'e1', label: '1 · Pérez, Juan' }]} onDescargar={(d) => pedidos.push(d)} />);
    expect((screen.getByRole('button', { name: 'Descargar rectificativa' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('checkbox', { name: '1 · Pérez, Juan' }));
    fireEvent.click(screen.getByRole('button', { name: 'Descargar rectificativa' }));
    expect(pedidos[0]).toEqual({ anio: '2026', mes: '12', empleados: 'e1' });
  });
});
