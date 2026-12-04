import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { GrillaRenglones, RenglonEditable } from './GrillaRenglones';

const renglones: RenglonEditable[] = [
  { descripcion: 'Tornillos', cantidad: '2', precioUnitario: '1000', bonificacionPct: '0', alicuotaIva: '21' },
  { descripcion: 'Yerba', cantidad: '1', precioUnitario: '500', bonificacionPct: '0', alicuotaIva: '10.5' },
];
const envolver = (ui: React.ReactNode) => render(<MantineProvider><QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider></MantineProvider>);

describe('GrillaRenglones', () => {
  it('muestra el total con IVA', () => {
    envolver(<GrillaRenglones renglones={renglones} onChange={() => {}} discriminaIva centrosCosto={[]} />);
    expect(screen.getByTestId('total-comprobante')).toHaveTextContent('$ 2.972,50');
  });

  it('al editar la cantidad avisa el cambio', () => {
    const onChange = vi.fn();
    envolver(<GrillaRenglones renglones={renglones} onChange={onChange} discriminaIva centrosCosto={[]} />);
    fireEvent.change(screen.getAllByLabelText('Cantidad')[0], { target: { value: '3' } });
    expect(onChange).toHaveBeenCalled();
    expect(onChange.mock.calls.at(-1)![0][0].cantidad).toBe('3');
  });

  it('con valores inválidos muestra guion sin romper', () => {
    envolver(<GrillaRenglones renglones={[{ ...renglones[0], cantidad: 'abc' }]} onChange={() => {}} discriminaIva centrosCosto={[]} />);
    expect(screen.getAllByText('—').length).toBeGreaterThan(0);
  });

  describe('E66', () => {
    const ART = { id: 'a', codigo: 'TOR', descripcion: 'Tornillo', alicuotaIva: '10.5', controlLote: 'NINGUNO', controlaStock: true, unidad: 'UN', activo: true };
    const LOTE = { ...ART, id: 'x', codigo: 'LOT-X', descripcion: 'Con lote', controlLote: 'LOTE' };
    beforeEach(() => vi.stubGlobal('fetch', vi.fn(async (u: string) => {
      const ids = new URL(String(u), 'http://x').searchParams.get('ids');
      const items = ids ? [ART, LOTE].filter((a) => ids.split(',').includes(a.id)) : [ART];
      return new Response(JSON.stringify({ items, total: items.length }), { status: 200 });
    })));
    afterEach(() => vi.unstubAllGlobals());

    it('E66: elegir con el selector completa descripción e IVA', async () => {
      function Prueba() {
        const [r, setR] = useState<RenglonEditable[]>([{ descripcion: '', cantidad: '1', precioUnitario: '10', bonificacionPct: '0', alicuotaIva: '21' }]);
        return <GrillaRenglones renglones={r} onChange={setR} discriminaIva centrosCosto={[]} />;
      }
      envolver(<Prueba />);
      fireEvent.click(screen.getByRole('textbox', { name: 'Artículo' }));
      fireEvent.click(await screen.findByRole('option', { name: 'TOR - Tornillo' }));
      await waitFor(() => expect(screen.getByLabelText('Descripción')).toHaveValue('Tornillo'));
      expect(screen.getByRole('textbox', { name: 'Alícuota IVA' })).toHaveValue('10,5 %');
    });

    it('E66: el botón Lotes aparece para un artículo que no está en la lista (pedido por id)', async () => {
      envolver(<GrillaRenglones lotes={{ fecha: '2026-12-01' }} renglones={[{ articuloId: 'x', descripcion: 'Con lote', cantidad: '1', precioUnitario: '10', bonificacionPct: '0', alicuotaIva: '21' }]} onChange={() => {}} discriminaIva centrosCosto={[]} />);
      expect(await screen.findByRole('button', { name: 'Lotes de LOT-X' })).toBeTruthy();
    });
  });
});
