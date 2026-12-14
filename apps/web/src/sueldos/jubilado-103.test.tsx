import { MantineProvider } from '@mantine/core';
import { fireEvent, render, screen } from '@testing-library/react';
import { ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import { TablaAnualGanancias } from './GananciasAnualPage';
import { CasillaJubilado, FormTablaGanancias, HojaGananciasVista, type TablaGananciasWeb } from './GananciasPages';

const envolver = (n: ReactNode) => render(<MantineProvider><MemoryRouter>{n}</MemoryRouter></MantineProvider>);
const tabla: TablaGananciasWeb = {
  gni: '1200000.00', deduccionEspecial: '4800000.00', conyuge: '1200000.00', hijo: '600000.00', hijoIncapacitado: '1200000.00', deduccionEspecifica: '9000000.00',
  topes: { hipotecario: '120000.00', seguroMuerte: '60000.00', seguroMixto: '60000.00', seguroRetiro: '60000.00', sepelio: '12000.00' },
  tramos: [{ desde: '0.00', hasta: null, fijo: '0.00', porcentaje: '5.0000' }],
};

describe('beneficio de jubilado (E103)', () => {
  it('la tabla guarda la deducción específica (y 0 si una tabla vieja no la trae)', () => {
    const g = vi.fn();
    envolver(<FormTablaGanancias inicial={tabla} onGuardar={g} />);
    expect(screen.getByLabelText('Deducción específica (jubilados)')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(g.mock.calls[0][0].deduccionEspecifica).toBe(9000000);
  });

  it('tabla vieja sin el campo', () => {
    const g = vi.fn();
    const { deduccionEspecifica: _, ...vieja } = tabla;
    envolver(<FormTablaGanancias inicial={vieja as TablaGananciasWeb} onGuardar={g} />);
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(g.mock.calls[0][0].deduccionEspecifica).toBe(0);
  });

  it('casilla del F.572 y renglón de la hoja', () => {
    const v: boolean[] = [];
    envolver(<><CasillaJubilado valor={false} onChange={(x) => v.push(x)} /><HojaGananciasVista hoja={{
      mes: 1, bruta: '0.00', aportes: '0.00', gananciaNeta: '0.00', deducciones: [], personales: { gni: '0.00', especial: '0.00', cargas: '0.00', especifica: '666666.67' },
      sujeta: '0.00', tramo: { desde: '0.00', fijo: '0.00', porcentaje: '5.00' }, impuesto: '0.00', retenidoAnterior: '0.00', calculado: '0.00', topeMes: '0.00', importe: '0.00', noRetenido: '0.00', avisos: [],
    }} /></>);
    fireEvent.click(screen.getByLabelText('Jubilado, pensionado o retirado: deducción específica (sección 5)'));
    expect(v).toEqual([true]);
    expect(screen.getByText('Deducción específica')).toBeTruthy();
  });

  it('revisión: el total de deducciones de la anual suma la específica', () => {
    const h = { mes: 12, bruta: '10000000.00', aportes: '1000000.00', gananciaNeta: '9000000.00', deducciones: [], personales: { gni: '0.00', especial: '0.00', cargas: '0.00', especifica: '9000000.00' },
      sujeta: '0.00', tramo: { desde: '0.00', fijo: '0.00', porcentaje: '5.00' }, impuesto: '0.00', retenidoAnterior: '0.00', calculado: '0.00', topeMes: '0.00', importe: '0.00', noRetenido: '0.00', avisos: [] };
    envolver(<TablaAnualGanancias filas={[{ empleadoId: 'e', legajo: 1, apellido: 'Pérez', nombre: 'Juan', distracto: false, hoja: h, impuesto: '0.00', retenido: '0.00', pagosACuenta: '0.00', saldo: '0.00' }]} />);
    expect(screen.getAllByText('$ 10.000.000,00').length).toBeGreaterThanOrEqual(4);
  });
});
