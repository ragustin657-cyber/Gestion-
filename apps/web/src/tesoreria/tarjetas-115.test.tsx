import { MantineProvider } from '@mantine/core';
import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { aplicarPropuesta, cuerpoPlanes, EditorPlanesCuotas, FormContracargo, type PlanEditable } from './TarjetasPages';

describe('contracargos y cuotas (E115)', () => {
  it('formulario de contracargo', () => {
    const enviados: unknown[] = [];
    render(<MantineProvider><FormContracargo cupon="1001" importe="100000.00" fechaInicial="2026-11-10" onConfirmar={(d) => enviados.push(d)} /></MantineProvider>);
    expect(screen.getByText(/1001/)).toBeTruthy();
    const boton = screen.getByRole('button', { name: 'Registrar contracargo' }) as HTMLButtonElement;
    expect(boton.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Motivo'), { target: { value: 'Desconocido' } });
    fireEvent.click(boton);
    expect(enviados).toEqual([{ fecha: '2026-11-10', motivo: 'Desconocido' }]);
  });

  it('editor de planes de cuotas', () => {
    function Envoltura() {
      const [p, setP] = useState<PlanEditable[]>([]);
      return <MantineProvider><EditorPlanesCuotas planes={p} onChange={setP} /><span data-testid="n">{p.length}</span></MantineProvider>;
    }
    render(<Envoltura />);
    fireEvent.click(screen.getByRole('button', { name: 'Agregar plan' }));
    expect(screen.getByTestId('n').textContent).toBe('1');
    fireEvent.click(screen.getByRole('button', { name: 'Quitar plan 1' }));
    expect(screen.getByTestId('n').textContent).toBe('0');
    expect(cuerpoPlanes([{ cuotas: 3, tasa: 5 }, { cuotas: '', tasa: '' }])).toEqual([{ cuotas: 3, tasa: 5 }]);
  });

  it('la propuesta de costo financiero no pisa lo que el usuario cambió', () => {
    const v = { costoFinanciero: '', ivaCostoFinanciero: '' };
    const p1 = { costoFinanciero: '6250.00', ivaCostoFinanciero: '656.25' };
    const r1 = aplicarPropuesta(v, null, p1);
    expect(r1).toEqual({ costoFinanciero: '6250.00', ivaCostoFinanciero: '656.25' });
    expect(aplicarPropuesta(r1, p1, { costoFinanciero: '1500.00', ivaCostoFinanciero: '157.50' })).toEqual({ costoFinanciero: '1500.00', ivaCostoFinanciero: '157.50' });
    expect(aplicarPropuesta({ costoFinanciero: '6000', ivaCostoFinanciero: '656.25' }, p1, { costoFinanciero: '1500.00', ivaCostoFinanciero: '157.50' })).toEqual({ costoFinanciero: '6000', ivaCostoFinanciero: '656.25' });
    expect(aplicarPropuesta(r1, p1, { costoFinanciero: '0.00', ivaCostoFinanciero: '0.00' })).toEqual({ costoFinanciero: '', ivaCostoFinanciero: '' });
  });
});
