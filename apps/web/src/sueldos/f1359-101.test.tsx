import { MantineProvider } from '@mantine/core';
import { fireEvent, render, screen } from '@testing-library/react';
import { FormF1359Mensual } from './GananciasAnualPage';

const m = (ui: React.ReactNode) => render(<MantineProvider>{ui}</MantineProvider>);
const EMPS = [{ value: 'e1', label: '1 · Pérez, Juan' }, { value: 'e2', label: '2 · Gómez, Ana' }];

describe('F.1359 mensual: final e informativa (E101)', () => {
  it('final con secuencia: sin empleados', () => {
    const d: unknown[] = [];
    m(<FormF1359Mensual mesInicial="2026-11" empleados={EMPS} onDescargar={(x) => d.push(x)} onCertificados={() => undefined} />);
    expect(screen.queryByText('1 · Pérez, Juan')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Certificados (PDF)' })).toBeNull();
    fireEvent.change(screen.getByLabelText('Secuencia (0 = original)'), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Descargar F.1359' }));
    expect(d).toEqual([{ tipo: 'FINAL', anio: '2026', mes: '11', secuencia: '2', empleados: '' }]);
  });

  it('informativa: pide empleados y ofrece certificados', () => {
    const d: unknown[] = [];
    const c: unknown[] = [];
    m(<FormF1359Mensual mesInicial="2026-11" empleados={EMPS} onDescargar={(x) => d.push(x)} onCertificados={(x) => c.push(x)} />);
    fireEvent.click(screen.getByLabelText('Informativa'));
    const bajar = screen.getByRole('button', { name: 'Descargar F.1359' }) as HTMLButtonElement;
    expect(bajar.disabled).toBe(true);
    fireEvent.click(screen.getByLabelText('2 · Gómez, Ana'));
    fireEvent.click(bajar);
    fireEvent.click(screen.getByRole('button', { name: 'Certificados (PDF)' }));
    const esperado = { tipo: 'INFORMATIVA', anio: '2026', mes: '11', secuencia: '0', empleados: 'e2' };
    expect([d, c]).toEqual([[esperado], [esperado]]);
  });

  it('secuencia inválida deshabilita la descarga', () => {
    m(<FormF1359Mensual mesInicial="2026-11" empleados={EMPS} onDescargar={() => undefined} onCertificados={() => undefined} />);
    fireEvent.change(screen.getByLabelText('Secuencia (0 = original)'), { target: { value: '100' } });
    expect((screen.getByRole('button', { name: 'Descargar F.1359' }) as HTMLButtonElement).disabled).toBe(true);
  });
});
