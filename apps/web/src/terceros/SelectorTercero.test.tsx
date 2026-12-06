import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import type { CondicionIva } from '@gestion/shared';
import { SelectorTercero, SelectorTerceros, tercerosPorId, type TerceroElegido } from './SelectorTercero';

const ter = (i: number, o: Partial<TerceroElegido> = {}): TerceroElegido => ({
  id: `c${i}`, razonSocial: `Cliente ${String(i).padStart(2, '0')}`, cuit: '20111111112', condicionIva: 'RESPONSABLE_INSCRIPTO' as CondicionIva, tipoDocumento: 'CUIT', diasPago: 30, activo: true, ...o,
});
const TODOS = Array.from({ length: 25 }, (_, i) => ter(i));
const VIEJO = ter(99, { id: 'z', razonSocial: 'Proveedor Viejo', activo: false });
let urls: string[] = [];

beforeEach(() => {
  urls = [];
  vi.stubGlobal('fetch', vi.fn(async (u: string) => {
    urls.push(String(u));
    const p = new URL(String(u), 'http://x').searchParams;
    const ids = p.get('ids');
    const json = (items: TerceroElegido[], total = items.length) => new Response(JSON.stringify({ items, total }), { status: 200 });
    if (ids) return json([...TODOS, VIEJO].filter((t) => ids.split(',').includes(t.id)));
    const q = (p.get('q') ?? '').toLowerCase();
    const f = TODOS.filter((t) => !q || t.razonSocial.toLowerCase().includes(q));
    return json(f.slice(0, Number(p.get('porPagina') ?? 50)), f.length);
  }));
});
afterEach(() => vi.unstubAllGlobals());

const envolver = (n: React.ReactNode) => render(<MantineProvider><QueryClientProvider client={new QueryClient()}>{n}</QueryClientProvider></MantineProvider>);

function Uno({ inicial = null, onElegir, ...rest }: { inicial?: string | null; onElegir?: (t: TerceroElegido | null) => void; soloActivos?: boolean; tipo?: 'cliente' | 'proveedor' }) {
  const [v, setV] = useState<string | null>(inicial);
  return <SelectorTercero tipo="cliente" label="Cliente" value={v} onChange={(t) => { setV(t?.id ?? null); onElegir?.(t); }} {...rest} />;
}

describe('SelectorTercero (E67)', () => {
  it('sin escribir muestra los primeros 20 del tipo pedido', async () => {
    envolver(<Uno />);
    fireEvent.click(screen.getByRole('textbox', { name: 'Cliente' }));
    expect(await screen.findByRole('option', { name: 'Cliente 00' })).toBeTruthy();
    const u = urls.find((x) => x.includes('porPagina=20'))!;
    expect(u).toContain('tipo=cliente');
    expect(u).not.toContain('activo=');
  });

  it('soloActivos manda activo=true', async () => {
    envolver(<Uno tipo="proveedor" soloActivos />);
    fireEvent.click(screen.getByRole('textbox', { name: 'Cliente' }));
    await screen.findByRole('option', { name: 'Cliente 00' });
    const u = urls.find((x) => x.includes('porPagina=20'))!;
    expect(u).toContain('tipo=proveedor');
    expect(u).toContain('activo=true');
  });

  it('el elegido inactivo que no vino en la búsqueda se muestra por id', async () => {
    envolver(<Uno inicial="z" soloActivos />);
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Cliente' })).toHaveValue('Proveedor Viejo'));
  });

  it('al elegir devuelve el tercero completo', async () => {
    const onElegir = vi.fn();
    envolver(<Uno onElegir={onElegir} />);
    fireEvent.click(screen.getByRole('textbox', { name: 'Cliente' }));
    fireEvent.click(await screen.findByRole('option', { name: 'Cliente 03' }));
    expect(onElegir).toHaveBeenCalledWith(expect.objectContaining({ id: 'c3', condicionIva: 'RESPONSABLE_INSCRIPTO', diasPago: 30 }));
  });

  it('tercerosPorId parte en tandas de 200', async () => {
    const r = await tercerosPorId(new QueryClient(), Array.from({ length: 201 }, (_, i) => `c${i}`));
    const pedidos = urls.filter((x) => x.includes('ids='));
    expect(pedidos).toHaveLength(2);
    expect(r.c3.razonSocial).toBe('Cliente 03');
  });

  it('SelectorTerceros elige varios y quitar todos deja la lista vacía', async () => {
    const onChange = vi.fn();
    function Varios() {
      const [v, setV] = useState<string[]>([]);
      return <SelectorTerceros tipo="cliente" label="Clientes" placeholder={v.length ? undefined : 'Todos'} clearable value={v} onChange={(ids) => { setV(ids); onChange(ids); }} />;
    }
    envolver(<Varios />);
    expect(screen.getByPlaceholderText('Todos')).toBeTruthy();
    const caja = screen.getByRole('textbox', { name: 'Clientes' });
    fireEvent.click(caja);
    fireEvent.click(await screen.findByRole('option', { name: 'Cliente 01' }));
    fireEvent.click(caja);
    fireEvent.click(await screen.findByRole('option', { name: 'Cliente 02' }));
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith(['c1', 'c2']));
    // Quitar los dos elegidos (la cruz de cada uno)
    for (let i = 0; i < 2; i++) fireEvent.click(document.querySelector('.mantine-Pill-remove')!);
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith([]));
    expect(screen.getByPlaceholderText('Todos')).toBeTruthy();
  });
  it('E67c: SelectorTerceros saca de la lista un elegido que ya no existe (y vuelve a "Todos")', async () => {
    const onChange = vi.fn();
    function Varios() {
      const [v, setV] = useState<string[]>(['borrado']);
      return <SelectorTerceros tipo="cliente" label="Clientes" placeholder={v.length ? undefined : 'Todos'} value={v} onChange={(ids) => { setV(ids); onChange(ids); }} />;
    }
    envolver(<Varios />);
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith([]));
    expect(screen.getByPlaceholderText('Todos')).toBeTruthy();
  });
});
