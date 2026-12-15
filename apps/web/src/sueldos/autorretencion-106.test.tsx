import { MantineProvider } from '@mantine/core';
import { fireEvent, render, screen } from '@testing-library/react';
import { EditorAutorretenciones, HojaGananciasVista } from './GananciasPages';

const envolver = (n: React.ReactNode) => render(<MantineProvider>{n}</MantineProvider>);

describe('autorretención (E106)', () => {
  it('agrega, edita y quita autorretenciones', () => {
    const v: { mes: number; importe: string }[][] = [];
    envolver(<EditorAutorretenciones autorretenciones={[{ mes: 3, importe: '100' }]} onChange={(x) => v.push(x)} />);
    fireEvent.change(screen.getByLabelText('Importe autorretenido'), { target: { value: '250' } });
    fireEvent.click(screen.getByRole('button', { name: 'Agregar autorretención' }));
    fireEvent.click(screen.getByLabelText('Quitar autorretención'));
    expect(v).toEqual([[{ mes: 3, importe: '250' }], [{ mes: 3, importe: '100' }, { mes: 1, importe: '0' }], []]);
  });

  it('la hoja muestra el renglón cuando no es cero', () => {
    envolver(<HojaGananciasVista hoja={{
      mes: 1, bruta: '0.00', aportes: '0.00', gananciaNeta: '0.00', deducciones: [], personales: { gni: '0.00', especial: '0.00', cargas: '0.00' },
      sujeta: '0.00', tramo: { desde: '0.00', fijo: '0.00', porcentaje: '5.00' }, impuesto: '0.00', retenidoAnterior: '0.00', autorretenido: '777.00', calculado: '0.00', topeMes: '0.00', importe: '0.00', noRetenido: '0.00', avisos: [],
    }} />);
    expect(screen.getByText('Impuesto autorretenido (RG 5683/25)')).toBeTruthy();
  });
});
