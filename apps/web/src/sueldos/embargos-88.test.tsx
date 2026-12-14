import { MantineProvider } from '@mantine/core';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { FormEmbargo, TablaEmbargos } from './EmpleadosPage';
import { TIPOS_CONCEPTO } from './comun';

const fila = (d: Record<string, unknown>) => ({ id: 'a', tipo: 'COMUN', juzgado: 'Juzgado Civil 5', expediente: '100/2026', fechaOficio: '2026-09-01', desde: '2026-10', montoTotal: '50000.00', porcentaje: null, importeMensual: null, fechaLevantamiento: null, retenido: '0.00', saldo: '50000.00', estado: 'VIGENTE', ...d });

describe('embargos (E88)', () => {
  it('tabla con estado y acciones', () => {
    const acciones: string[] = [];
    render(<MantineProvider><TablaEmbargos filas={[
      fila({}), fila({ id: 'b', expediente: '200/2026', retenido: '50000.00', saldo: '0.00', estado: 'CANCELADO' }),
      fila({ id: 'c', tipo: 'ALIMENTOS', expediente: '9/2026', montoTotal: null, porcentaje: '20', saldo: null, retenido: '1000.00' }),
    ] as never} onLevantar={(f) => acciones.push(`L${f.id}`)} onEliminar={(f) => acciones.push(`E${f.id}`)} /></MantineProvider>);
    const a = screen.getByText('100/2026').closest('tr')!;
    expect(within(a).getByText('Común')).toBeInTheDocument();
    expect(within(a).getAllByText('$ 50.000,00')).toHaveLength(2);
    fireEvent.click(within(a).getByRole('button', { name: 'Eliminar' }));
    fireEvent.click(within(a).getByRole('button', { name: 'Levantar' }));
    const b = screen.getByText('200/2026').closest('tr')!;
    expect(within(b).getByText('Cancelado')).toBeInTheDocument();
    expect(within(b).queryByRole('button')).toBeNull();
    const c = screen.getByText('9/2026').closest('tr')!;
    expect(within(c).getByText('Alimentos · 20 %')).toBeInTheDocument();
    expect(within(c).queryByRole('button', { name: 'Eliminar' })).toBeNull();
    fireEvent.click(within(c).getByRole('button', { name: 'Levantar' }));
    expect(acciones).toEqual(['Ea', 'La', 'Lc']);
  });

  it('formulario: común pide monto; alimentos porcentaje o importe', () => {
    const enviados: unknown[] = [];
    render(<MantineProvider><FormEmbargo onGuardar={(d) => enviados.push(d)} /></MantineProvider>);
    fireEvent.change(screen.getByLabelText('Juzgado'), { target: { value: 'Juzgado Civil 5' } });
    fireEvent.change(screen.getByLabelText('Expediente'), { target: { value: '100/2026' } });
    fireEvent.change(screen.getByLabelText('Fecha del oficio'), { target: { value: '2026-09-01' } });
    fireEvent.change(screen.getByLabelText('Retener desde'), { target: { value: '2026-10' } });
    fireEvent.change(screen.getByLabelText('Monto total'), { target: { value: '50000' } });
    expect(screen.queryByLabelText('Porcentaje')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Guardar embargo' }));
    expect(enviados[0]).toEqual({ tipo: 'COMUN', juzgado: 'Juzgado Civil 5', expediente: '100/2026', fechaOficio: '2026-09-01', desde: '2026-10', montoTotal: 50000, porcentaje: null, importeMensual: null });
    fireEvent.click(screen.getByLabelText('Cuota alimentaria'));
    expect(screen.queryByLabelText('Monto total')).toBeNull();
    fireEvent.change(screen.getByLabelText('Porcentaje'), { target: { value: '20' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar embargo' }));
    expect(enviados[1]).toMatchObject({ tipo: 'ALIMENTOS', montoTotal: null, porcentaje: 20, importeMensual: null });
  });

  it('tipo de concepto Embargo', () => {
    expect(TIPOS_CONCEPTO.EMBARGO).toBe('Embargo');
  });
});
