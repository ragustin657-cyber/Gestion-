import { MantineProvider } from '@mantine/core';
import { fireEvent, render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import { filtrarMenu, MENU, NodoMenu } from '../layout/menu';
import { DialogoLicencia, TablaLicencias } from './LicenciasPage';

const m = (ui: React.ReactNode) => render(<MantineProvider>{ui}</MantineProvider>);
const lic = { id: 'l1', empleadoId: 'e1', legajo: 7, nombre: 'Pérez, Juan', tipo: 'SIN_GOCE' as const, desde: '2026-03-27', hasta: '2026-04-05', dias: 10, observaciones: 'Viaje' };

describe('licencias especiales (E95)', () => {
  it('lista las licencias con el tipo legible y permite editar y eliminar', () => {
    const onEditar = vi.fn(), onEliminar = vi.fn();
    m(<TablaLicencias licencias={[lic]} onEditar={onEditar} onEliminar={onEliminar} />);
    expect(screen.getByText('Sin goce de haberes')).toBeTruthy();
    expect(screen.getByText('27/03/2026')).toBeTruthy();
    expect(screen.getByText('10')).toBeTruthy();
    expect(screen.getByText('Viaje')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Editar' }));
    expect(onEditar).toHaveBeenCalledWith(lic);
    fireEvent.click(screen.getByRole('button', { name: 'Eliminar' }));
    expect(onEliminar).toHaveBeenCalledWith(lic);
  });

  it('sin licencias muestra un texto', () => {
    m(<TablaLicencias licencias={[]} />);
    expect(screen.getByText('No hay licencias cargadas en el año.')).toBeTruthy();
  });

  it('el diálogo guarda empleado, tipo, fechas y observaciones, y muestra los avisos', () => {
    const onGuardar = vi.fn();
    m(<DialogoLicencia empleados={[{ id: 'e1', legajo: 7, apellido: 'Pérez', nombre: 'Juan' }]} inicial={{ empleadoId: 'e1', tipo: 'MATRIMONIO' }} avisos={['Supera los 10 días de la licencia por matrimonio (art. 158 LCT)']} onGuardar={onGuardar} />);
    expect(screen.getByText('Supera los 10 días de la licencia por matrimonio (art. 158 LCT)')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Desde'), { target: { value: '2026-03-02' } });
    fireEvent.change(screen.getByLabelText('Hasta'), { target: { value: '2026-03-11' } });
    expect(screen.getByText('10 días')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Observaciones'), { target: { value: ' Casamiento ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(onGuardar).toHaveBeenCalledWith({ empleadoId: 'e1', tipo: 'MATRIMONIO', desde: '2026-03-02', hasta: '2026-03-11', observaciones: 'Casamiento' });
  });

  it('menú', () => {
    const titulos = (n: NodoMenu[]): string[] => n.flatMap((x) => [x.titulo, ...titulos(x.hijos ?? [])]);
    expect(titulos(filtrarMenu(MENU, ['sueldos.ver']))).toContain('Licencias');
  });
});
