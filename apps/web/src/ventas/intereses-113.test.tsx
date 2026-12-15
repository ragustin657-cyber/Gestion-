import { MantineProvider } from '@mantine/core';
import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { cuerpoTercero } from '../paginas/TercerosPage';
import { cuerpoConfigIntereses, EditorTramos, TablaIntereses, type TramoEditable } from './InteresesPages';

describe('intereses E113 (web)', () => {
  it('la tabla muestra la tasa aplicada y los cheques rechazados', () => {
    render(<MantineProvider><TablaIntereses excluidos={[]} onCambiar={() => {}} grupos={[{ terceroId: 't', cliente: 'Norte', monedaCodigo: 'ARS', total: '32.27', renglones: [
      { comprobanteId: 'c', origenTipo: 'CHEQUE_RECHAZADO_CLIENTE', comprobante: 'Cheque rechazado N° 88001 Galicia', vencimiento: '2026-10-15', saldo: '1210.00', dias: 16, tasa: '8.00', interes: '32.27', alicuota: '21' },
    ] }]} /></MantineProvider>);
    expect(screen.getByText('8,00 %')).toBeTruthy();
    expect(screen.getByLabelText('Cheque rechazado N° 88001 Galicia')).toBeTruthy();
  });

  it('cuerpo de la configuración: descarta tramos vacíos', () => {
    expect(cuerpoConfigIntereses({ tasa: 5, descripcion: 'X', tramos: [{ desdeDias: 30, tasaMensual: 8 }, { desdeDias: '', tasaMensual: '' }], compuesto: true, chequesRechazados: false }))
      .toEqual({ tasaMensual: 5, descripcion: 'X', tramos: [{ desdeDias: 30, tasaMensual: 8 }], compuesto: true, chequesRechazados: false });
  });

  it('editor de tramos', () => {
    function Envoltura() {
      const [t, setT] = useState<TramoEditable[]>([]);
      return <MantineProvider><EditorTramos tramos={t} onChange={setT} /><span data-testid="n">{t.length}</span></MantineProvider>;
    }
    render(<Envoltura />);
    fireEvent.click(screen.getByRole('button', { name: 'Agregar tramo' }));
    expect(screen.getByTestId('n').textContent).toBe('1');
    fireEvent.click(screen.getByRole('button', { name: 'Quitar tramo 1' }));
    expect(screen.getByTestId('n').textContent).toBe('0');
  });

  it('tasa propia del cliente vacía va como null', () => {
    expect(cuerpoTercero({ tasaInteresMensual: '' }).tasaInteresMensual).toBeNull();
  });
});
