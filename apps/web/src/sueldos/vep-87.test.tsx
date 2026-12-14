import { MantineProvider } from '@mantine/core';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { vi } from 'vitest';
import { DatosVep } from './CargasSocialesPage';

const vep = {
  periodo: '2026-11', cuit: '30712345678', total: '509739.11', pagado: '9739.11', pendiente: '500000.00',
  lineas: [
    { impuesto: '301', descripcion: 'Aportes de seguridad social', concepto: '019', subconcepto: '019', importe: '163655.10' },
    { impuesto: '028', descripcion: 'Seguro colectivo de vida obligatorio', concepto: '019', subconcepto: '019', importe: '1000.00' },
  ],
};

describe('datos para el VEP del F.931 (E87)', () => {
  it('muestra los códigos, el total y copia los importes', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    render(<MantineProvider><DatosVep vep={vep} /></MantineProvider>);
    expect(screen.getByText('Datos para el VEP')).toBeInTheDocument();
    expect(screen.getByText('CUIT 30712345678 — período 11/2026')).toBeInTheDocument();
    const f = screen.getByText('301').closest('tr')!;
    expect(within(f).getByText('Aportes de seguridad social')).toBeInTheDocument();
    expect(within(f).getAllByText('019')).toHaveLength(2);
    expect(within(f).getByText('$ 163.655,10')).toBeInTheDocument();
    expect(screen.getByText('$ 509.739,11')).toBeInTheDocument();
    expect(screen.getByText('Pagado $ 9.739,11 — pendiente $ 500.000,00')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Copiar importes' }));
    expect(writeText).toHaveBeenCalledWith('301\t019\t019\t163655,10\n028\t019\t019\t1000,00');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Copiado' })).toBeInTheDocument());
  });

  it('descarga Excel y PDF', () => {
    const bajadas: string[] = [];
    render(<MantineProvider><DatosVep vep={vep} onDescargar={(f) => bajadas.push(f)} /></MantineProvider>);
    fireEvent.click(screen.getByRole('button', { name: 'Excel' }));
    fireEvent.click(screen.getByRole('button', { name: 'PDF' }));
    expect(bajadas).toEqual(['xlsx', 'pdf']);
  });

  it('avisa si no se puede copiar', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
    render(<MantineProvider><DatosVep vep={vep} /></MantineProvider>);
    fireEvent.click(screen.getByRole('button', { name: 'Copiar importes' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'No se pudo copiar' })).toBeInTheDocument());
  });
});
