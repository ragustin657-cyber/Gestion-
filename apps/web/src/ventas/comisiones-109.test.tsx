import { MantineProvider } from '@mantine/core';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import { EditorEscalas, TablaComisiones, TablaObjetivos } from './ComisionesPages';

const envolver = (ui: React.ReactNode) => render(<MantineProvider><MemoryRouter>{ui}</MemoryRouter></MantineProvider>);

describe('escalas y objetivos de comisiones (E109)', () => {
  it('el editor de escalas agrega y quita tramos', () => {
    const onChange = vi.fn();
    const { rerender } = envolver(<EditorEscalas value={[{ desde: 500, porcentaje: 1 }]} onChange={onChange} />);
    fireEvent.click(screen.getByText('Agregar tramo'));
    expect(onChange).toHaveBeenLastCalledWith([{ desde: 500, porcentaje: 1 }, { desde: '', porcentaje: '' }]);
    rerender(<MantineProvider><MemoryRouter><EditorEscalas value={[{ desde: 500, porcentaje: 1 }, { desde: 900, porcentaje: 2 }]} onChange={onChange} /></MemoryRouter></MantineProvider>);
    fireEvent.click(screen.getAllByLabelText('Quitar tramo')[0]);
    expect(onChange).toHaveBeenLastCalledWith([{ desde: 900, porcentaje: 2 }]);
  });

  it('la tabla de objetivos muestra el avance y guarda', () => {
    const onGuardar = vi.fn();
    const onBorrar = vi.fn();
    envolver(<TablaObjetivos puedeEditar vendedores={[{ id: 'v1', nombre: 'Pérez', activo: true }, { id: 'v2', nombre: 'Gómez', activo: true }]} onGuardar={onGuardar} onBorrar={onBorrar}
      objetivos={[{ id: 'o1', vendedorId: 'v1', vendedor: 'Pérez', monto: '900.00', premio: '50.00', ventas: '1000.00', alcanzado: true }]} />);
    expect(screen.getByText('Alcanzado')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Borrar objetivo de Pérez'));
    expect(onBorrar).toHaveBeenCalledWith('o1');
    fireEvent.change(screen.getByLabelText('Monto del objetivo'), { target: { value: '2000' } });
    fireEvent.change(screen.getByLabelText('Premio'), { target: { value: '100' } });
    expect((screen.getByText('Guardar objetivo').closest('button') as HTMLButtonElement).disabled).toBe(true);
  });

  it('el detalle nombra escala y objetivo, con las ventas del mes', () => {
    const d = (tipo: 'ESCALA' | 'OBJETIVO', comision: string) => ({ tipo, fecha: '2026-11-30', cliente: '', comprobante: '', cobro: '', cobrado: '0.00', neto: '1000.00', porcentaje: '2.00', comision });
    envolver(<TablaComisiones vendedores={[{ vendedorId: 'v1', nombre: 'Pérez', tipo: 'EXTERNO', renglones: 2, ventas: '1000.00', neto: '0.00', comision: '70.00', liquidable: true, detalle: [d('ESCALA', '20.00'), d('OBJETIVO', '50.00')] }]} puedeLiquidar={false} onConfirmar={() => undefined} />);
    expect(screen.getByText('Ventas del mes')).toBeTruthy();
    fireEvent.click(screen.getByText('Pérez'));
    expect(screen.getByText('Escala')).toBeTruthy();
    expect(screen.getByText('Objetivo')).toBeTruthy();
  });
});
