import { MantineProvider } from '@mantine/core';
import { render, screen } from '@testing-library/react';
import { DatosVep, TablaCargasSociales } from './CargasSocialesPage';

const detalle = { aportesSS: '163655.10', aportesOS: '35068.95', contribucionesSS: '209153.03', contribucionesOS: '70137.90', art: '30724.13', scvo: '1000.00', asignaciones: '500000.00', saldoAFavor: '127191.87' };

describe('asignaciones familiares (E89)', () => {
  it('el detalle de cargas sociales muestra las asignaciones compensadas y el saldo a favor', () => {
    render(<MantineProvider><TablaCargasSociales filas={[{ cuentaContableId: 'c', codigo: '2.1.03.002', nombre: 'Cargas sociales a pagar', devengado: '136930.98', pagado: '0.00', pendiente: '136930.98', detalle }]} /></MantineProvider>);
    expect(screen.getByText('Asignaciones familiares compensadas').closest('tr')).toHaveTextContent('-$ 500.000,00');
    expect(screen.getByText('Saldo a favor (se reclama a ANSES)').closest('tr')).toHaveTextContent('$ 127.191,87');
  });

  it('sin asignaciones no agrega filas', () => {
    render(<MantineProvider><TablaCargasSociales filas={[{ cuentaContableId: 'c', codigo: '2.1.03.002', nombre: 'Cargas sociales a pagar', devengado: '1', pagado: '0', pendiente: '1', detalle: { ...detalle, asignaciones: '0.00', saldoAFavor: '0.00' } }]} /></MantineProvider>);
    expect(screen.queryByText('Asignaciones familiares compensadas')).toBeNull();
    expect(screen.queryByText('Saldo a favor (se reclama a ANSES)')).toBeNull();
  });

  it('el VEP avisa el saldo a favor', () => {
    render(<MantineProvider><DatosVep vep={{ periodo: '2026-11', cuit: '30712345678', total: '1.00', pagado: '0.00', pendiente: '1.00', saldoAFavor: '127191.87', lineas: [] }} /></MantineProvider>);
    expect(screen.getByText('Las asignaciones superan la seguridad social: el saldo a favor de $ 127.191,87 se reclama a ANSES')).toBeInTheDocument();
  });
});
