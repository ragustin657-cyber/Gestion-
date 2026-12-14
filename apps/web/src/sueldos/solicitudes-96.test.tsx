import { MantineProvider } from '@mantine/core';
import { fireEvent, render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import { filtrarMenu, MENU, NodoMenu } from '../layout/menu';
import { DialogoRechazo, DialogoSolicitud, Solicitud, TablaSolicitudes } from './SolicitudesPage';

const m = (ui: React.ReactNode) => render(<MantineProvider>{ui}</MantineProvider>);
const base: Solicitud = {
  id: 's1', empleadoId: 'e1', legajo: 7, nombre: 'Pérez, Juan', clase: 'VACACIONES', tipoLicencia: null, anio: 2026, desde: '2026-10-05', hasta: '2026-10-18', dias: 14,
  observaciones: 'Viaje', estado: 'PENDIENTE', solicitadoPor: 'u1', solicitadoPorNombre: 'Ana Jefa', propia: false, motivoRechazo: null, resueltoPorNombre: null, vacacionPeriodoId: null, licenciaId: null,
};

describe('solicitudes de vacaciones y licencias (E96)', () => {
  it('lista con clase, estado y quien pidió; aprueba y rechaza ajenas pendientes', () => {
    const onAprobar = vi.fn(), onRechazar = vi.fn(), onCancelar = vi.fn();
    m(<TablaSolicitudes solicitudes={[base, { ...base, id: 's2', clase: 'LICENCIA', tipoLicencia: 'SIN_GOCE', anio: null, estado: 'RECHAZADA', motivoRechazo: 'Cierre', resueltoPorNombre: 'Liquidador' }]}
      puedeResolver onAprobar={onAprobar} onRechazar={onRechazar} onCancelar={onCancelar} />);
    expect(screen.getByText('Vacaciones 2026')).toBeTruthy();
    expect(screen.getByText('Licencia: Sin goce de haberes')).toBeTruthy();
    expect(screen.getByText('Pendiente')).toBeTruthy();
    expect(screen.getByText('Rechazada: Cierre')).toBeTruthy();
    expect(screen.getAllByText('Ana Jefa').length).toBe(2);
    expect(screen.getAllByText('05/10/2026').length).toBe(2);
    expect(screen.getAllByRole('button', { name: 'Aprobar' }).length).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: 'Aprobar' }));
    expect(onAprobar).toHaveBeenCalledWith(base);
    fireEvent.click(screen.getByRole('button', { name: 'Rechazar' }));
    expect(onRechazar).toHaveBeenCalledWith(base);
    expect(screen.queryByRole('button', { name: 'Cancelar' })).toBeNull();
  });

  it('las propias pendientes se cancelan y no se aprueban', () => {
    const onCancelar = vi.fn();
    m(<TablaSolicitudes solicitudes={[{ ...base, propia: true }]} puedeResolver onAprobar={vi.fn()} onRechazar={vi.fn()} onCancelar={onCancelar} />);
    expect(screen.queryByRole('button', { name: 'Aprobar' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(onCancelar).toHaveBeenCalledWith({ ...base, propia: true });
  });

  it('sin permiso de resolver no hay Aprobar ni Rechazar; vacío muestra un texto', () => {
    m(<TablaSolicitudes solicitudes={[base]} onAprobar={vi.fn()} onRechazar={vi.fn()} onCancelar={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Aprobar' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Rechazar' })).toBeNull();
  });

  it('vacío', () => {
    m(<TablaSolicitudes solicitudes={[]} onAprobar={vi.fn()} onRechazar={vi.fn()} onCancelar={vi.fn()} />);
    expect(screen.getByText('No hay solicitudes.')).toBeTruthy();
  });

  it('el diálogo pide vacaciones con año y licencias con tipo', () => {
    const onGuardar = vi.fn();
    m(<DialogoSolicitud empleados={[{ id: 'e1', legajo: 7, apellido: 'Pérez', nombre: 'Juan' }]} inicial={{ empleadoId: 'e1', clase: 'VACACIONES', anio: 2026 }} avisos={['Supera el saldo de 2026 (quedan 3 días)']} onGuardar={onGuardar} />);
    expect(screen.getByText('Supera el saldo de 2026 (quedan 3 días)')).toBeTruthy();
    expect(screen.queryByLabelText('Tipo de licencia')).toBeNull();
    fireEvent.change(screen.getByLabelText('Desde'), { target: { value: '2026-10-05' } });
    fireEvent.change(screen.getByLabelText('Hasta'), { target: { value: '2026-10-18' } });
    expect(screen.getByText('14 días')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Pedir' }));
    expect(onGuardar).toHaveBeenCalledWith({ empleadoId: 'e1', clase: 'VACACIONES', anio: 2026, desde: '2026-10-05', hasta: '2026-10-18', observaciones: undefined });
  });

  it('licencia sin tipo no se puede pedir', () => {
    m(<DialogoSolicitud empleados={[{ id: 'e1', legajo: 7, apellido: 'Pérez', nombre: 'Juan' }]} inicial={{ empleadoId: 'e1', clase: 'LICENCIA', desde: '2026-10-05', hasta: '2026-10-06' }} onGuardar={vi.fn()} />);
    expect(screen.getByRole('textbox', { name: 'Tipo de licencia' })).toBeTruthy();
    expect(screen.queryByLabelText('Año de las vacaciones')).toBeNull();
    expect((screen.getByRole('button', { name: 'Pedir' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('rechazo con motivo obligatorio', () => {
    const onRechazar = vi.fn();
    m(<DialogoRechazo onRechazar={onRechazar} />);
    const b = screen.getByRole('button', { name: 'Rechazar' }) as HTMLButtonElement;
    expect(b.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Motivo'), { target: { value: ' Cierre de año ' } });
    fireEvent.click(b);
    expect(onRechazar).toHaveBeenCalledWith('Cierre de año');
  });

  it('menú: con ver o con solicitar', () => {
    const titulos = (n: NodoMenu[]): string[] => n.flatMap((x) => [x.titulo, ...titulos(x.hijos ?? [])]);
    expect(titulos(filtrarMenu(MENU, ['sueldos.ver']))).toContain('Solicitudes');
    expect(titulos(filtrarMenu(MENU, ['sueldos.solicitar']))).toEqual(['Sueldos', 'Solicitudes']);
  });
});
