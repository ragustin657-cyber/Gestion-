import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import type { ArticuloElegido } from '../articulos/SelectorArticulo';
import { GrillaVenta, type RenglonVentaEditable } from './GrillaVenta';
import { restaurarAlicuotas } from './exportacion';

const art = (o: Partial<ArticuloElegido>): ArticuloElegido => ({ id: 'a', codigo: 'AGUA', descripcion: 'Agua', alicuotaIva: '21', controlLote: 'NINGUNO', controlaStock: true, unidad: 'UN', activo: true, ...o });
const r: RenglonVentaEditable = { articuloId: null, descripcion: 'x', cantidad: '1', precioUnitario: '1', alicuota: '21' };

describe('ventas (E66)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('E66: restaurarAlicuotas deja exento al artículo inactivo y restaura al activo', () => {
    const rs = [{ ...r, articuloId: 'a', alicuota: 'EXENTO' }, { ...r, articuloId: 'i', alicuota: 'EXENTO' }, { ...r, alicuota: 'EXENTO' }];
    const out = restaurarAlicuotas(rs, { a: art({ alicuotaIva: '10.5' }), i: art({ id: 'i', activo: false }) });
    expect(out.map((x) => x.alicuota)).toEqual(['10.5', 'EXENTO', '21']);
  });

  it('E66: la grilla de venta elige con el selector y vaciarlo deja texto libre', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ items: [art({ alicuotaIva: '10.5' })], total: 1 }), { status: 200 })));
    const ultimo: { r?: RenglonVentaEditable[] } = {};
    function Prueba() {
      const [rs, setR] = useState<RenglonVentaEditable[]>([{ ...r, descripcion: '' }]);
      ultimo.r = rs;
      return <GrillaVenta renglones={rs} onChange={setR} letra="A" moneda="ARS" />;
    }
    render(<MantineProvider><QueryClientProvider client={new QueryClient()}><Prueba /></QueryClientProvider></MantineProvider>);
    fireEvent.click(screen.getByRole('textbox', { name: 'Artículo' }));
    fireEvent.click(await screen.findByRole('option', { name: 'AGUA - Agua' }));
    await waitFor(() => expect(ultimo.r![0]).toMatchObject({ articuloId: 'a', descripcion: 'Agua', alicuota: '10.5' }));
    fireEvent.click(document.querySelector('.mantine-InputClearButton-root, [data-combobox-clear], .mantine-CloseButton-root')!);
    await waitFor(() => expect(ultimo.r![0]).toMatchObject({ articuloId: null, descripcion: 'Agua' }));
  });
});
