import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { filtrarMenu, MENU, NodoMenu } from '../layout/menu';
import { RUTAS_PAGINAS } from '../paginas/rutas';
import { lotesCompletos, ModalLotesEntrada, ModalLotesSalida, resumenLotes } from './lotes';

const envolver = (n: React.ReactNode) => render(<MantineProvider><QueryClientProvider client={new QueryClient()}><MemoryRouter>{n}</MemoryRouter></QueryClientProvider></MantineProvider>);

describe('lotes y números de serie (web, E61)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('resume los lotes o series del renglón y sabe si están completos', () => {
    expect(resumenLotes({ lotes: [{ codigo: 'L1', cantidad: 6 }, { codigo: 'L2', cantidad: 4 }] })).toBe('L1 × 6 · L2 × 4');
    expect(resumenLotes({ series: ['S1', 'S2'] })).toBe('S1, S2');
    expect(resumenLotes({})).toBe('');
    expect(lotesCompletos('LOTE', 'entrada', 10, { lotes: [{ codigo: 'L1', cantidad: 6 }, { codigo: 'L2', cantidad: 4 }] })).toBe(true);
    expect(lotesCompletos('LOTE', 'entrada', 10, { lotes: [{ codigo: 'L1', cantidad: 6 }] })).toBe(false);
    // Salida de lote sin elegir: la propuesta del servidor
    expect(lotesCompletos('LOTE', 'salida', 10, {})).toBe(true);
    expect(lotesCompletos('SERIE', 'salida', 2, { series: ['S1'] })).toBe(false);
    expect(lotesCompletos('NINGUNO', 'entrada', 2, {})).toBe(true);
  });

  it('el modal de entrada suma los lotes y avisa si no coincide con la cantidad', () => {
    const onChange = vi.fn();
    envolver(<ModalLotesEntrada opened control="LOTE" codigo="ART-1" cantidad={10} valor={{}} onChange={onChange} onClose={() => {}} />);
    fireEvent.change(screen.getByLabelText('Lote 1'), { target: { value: 'L1' } });
    fireEvent.change(screen.getByLabelText('Cantidad del lote 1'), { target: { value: '6' } });
    expect(screen.getByText('Los lotes suman 6 y el renglón 10')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Aceptar' }));
    expect(onChange).toHaveBeenCalledWith({ lotes: [{ codigo: 'L1', vencimiento: null, cantidad: 6 }] });
  });

  it('el modal de salida carga la propuesta y marca los vencidos', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      lotes: [{ loteId: 'l1', codigo: 'ENE', vencimiento: '2027-01-15', cantidad: '3' }], faltante: '0',
      disponibles: [{ loteId: 'v', codigo: 'VEN', vencimiento: '2026-10-01', cantidad: '2', vencido: true }, { loteId: 'l1', codigo: 'ENE', vencimiento: '2027-01-15', cantidad: '5', vencido: false }],
    }), { status: 200 })));
    const onChange = vi.fn();
    envolver(<ModalLotesSalida opened control="LOTE" articuloId="a" depositoId="d" fecha="2026-11-06" codigo="ART-1" cantidad={3} valor={{}} onChange={onChange} onClose={() => {}} />);
    expect(await screen.findByText('Vencido')).toBeInTheDocument();
    expect((screen.getByLabelText('Sacar de ENE') as HTMLInputElement).value).toBe('3');
    fireEvent.click(screen.getByRole('button', { name: 'Aceptar' }));
    expect(onChange).toHaveBeenCalledWith({ lotes: [{ loteId: 'l1', codigo: 'ENE', cantidad: 3 }] });
  });

  it('menú y rutas de las consultas', () => {
    const rutas = (m: NodoMenu[]): string[] => m.flatMap((n) => [n.ruta ?? '', ...rutas(n.hijos ?? [])]);
    expect(rutas(filtrarMenu(MENU, ['stock.ver']))).toEqual(expect.arrayContaining(['/stock/lotes', '/stock/trazabilidad']));
    expect(RUTAS_PAGINAS.map((r) => r.ruta)).toEqual(expect.arrayContaining(['/stock/lotes', '/stock/trazabilidad']));
  });
});
