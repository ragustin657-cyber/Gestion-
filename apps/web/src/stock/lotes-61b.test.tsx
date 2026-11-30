import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { cuerpoInventarioLotes, ModalLotesSalida } from './lotes';

const envolver = (n: React.ReactNode) => render(<MantineProvider><QueryClientProvider client={new QueryClient()}><MemoryRouter>{n}</MemoryRouter></QueryClientProvider></MantineProvider>);

describe('lotes 61b (web)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('arma los lotes contados del inventario: existentes por id, nuevos por código, series', () => {
    expect(cuerpoInventarioLotes('LOTE', { existentes: { l1: '7', l2: '' }, nuevos: [{ codigo: 'NUE', vencimiento: '2027-08-01', cantidad: '2' }, { codigo: '', vencimiento: '', cantidad: '1' }] })).toEqual({
      cantidadContada: 9, lotes: [{ loteId: 'l1', cantidadContada: 7 }, { loteId: 'l2', cantidadContada: 0 }, { codigo: 'NUE', vencimiento: '2027-08-01', cantidadContada: 2 }],
    });
    expect(cuerpoInventarioLotes('SERIE', { series: ['S1', 'S9'] })).toEqual({ cantidadContada: 2, series: ['S1', 'S9'] });
  });

  it('en una devolución, el modal lista lo devolvible del origen (no la propuesta)', async () => {
    const fetch = vi.fn(async (_url: string) => new Response(JSON.stringify([{ loteId: 'l1', codigo: 'ENE', vencimiento: '2027-01-15', cantidad: '4' }]), { status: 200 }));
    vi.stubGlobal('fetch', fetch);
    const onChange = vi.fn();
    envolver(<ModalLotesSalida opened control="LOTE" articuloId="a" depositoId={null} fecha="2026-11-06" codigo="ART-1" cantidad={2} valor={{}} fuente="/ventas/remitos/devolvibles-lotes?remitoRenglonId=r1" onChange={onChange} onClose={() => {}} />);
    expect(await screen.findByText('ENE')).toBeInTheDocument();
    expect(String(fetch.mock.calls[0][0])).toContain('/ventas/remitos/devolvibles-lotes?remitoRenglonId=r1');
    fireEvent.change(screen.getByLabelText('Sacar de ENE'), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Aceptar' }));
    expect(onChange).toHaveBeenCalledWith({ lotes: [{ loteId: 'l1', codigo: 'ENE', cantidad: 2 }] });
  });
});
