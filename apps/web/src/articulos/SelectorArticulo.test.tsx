import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { articulosPorId, SelectorArticulo, useArticulosPorId, type ArticuloElegido } from './SelectorArticulo';

const art = (i: number, o: Partial<ArticuloElegido> = {}): ArticuloElegido => ({
  id: `id${i}`, codigo: `A${String(i).padStart(3, '0')}`, descripcion: `Art ${i}`, alicuotaIva: '21', controlLote: 'NINGUNO', controlaStock: true, unidad: 'UN', activo: true, ...o,
});
const TODOS = Array.from({ length: 25 }, (_, i) => art(i));
const EXTRA = art(99, { id: 'z', codigo: 'Z99', descripcion: 'Inactivo', activo: false });

let urls: string[] = [];
function servir() {
  urls = [];
  vi.stubGlobal('fetch', vi.fn(async (u: string) => {
    urls.push(String(u));
    const p = new URL(String(u), 'http://x').searchParams;
    const ids = p.get('ids');
    if (ids) {
      const lista = ids.split(',');
      const items = [...TODOS, EXTRA].filter((a) => lista.includes(a.id));
      return new Response(JSON.stringify({ items, total: items.length }), { status: 200 });
    }
    const q = (p.get('q') ?? '').toLowerCase();
    const filtrados = TODOS.filter((a) => !q || a.codigo.toLowerCase().includes(q) || a.descripcion.toLowerCase().includes(q));
    return new Response(JSON.stringify({ items: filtrados.slice(0, Number(p.get('porPagina') ?? 50)), total: filtrados.length }), { status: 200 });
  }));
}

const envolver = (n: React.ReactNode, qc = new QueryClient()) => render(<MantineProvider><QueryClientProvider client={qc}>{n}</QueryClientProvider></MantineProvider>);

function Prueba({ inicial = null, onElegir, ...rest }: { inicial?: string | null; onElegir?: (a: ArticuloElegido | null) => void; soloActivos?: boolean; controlaStock?: boolean }) {
  const [v, setV] = useState<string | null>(inicial);
  return <SelectorArticulo aria-label="Artículo" value={v} onChange={(a) => { setV(a?.id ?? null); onElegir?.(a); }} {...rest} />;
}

describe('SelectorArticulo (E66)', () => {
  beforeEach(servir);
  afterEach(() => vi.unstubAllGlobals());

  it('sin escribir muestra los primeros 20 y pide porPagina=20 con activo=true', async () => {
    envolver(<Prueba />);
    fireEvent.click(screen.getByRole('textbox', { name: 'Artículo' }));
    expect(await screen.findByRole('option', { name: 'A000 - Art 0' })).toBeTruthy();
    const u = urls.find((x) => x.includes('porPagina=20'))!;
    expect(u).toContain('activo=true');
    expect(u).not.toContain('q=');
  });

  it('al escribir busca en el servidor y avisa si hay más', async () => {
    envolver(<Prueba />);
    const t = screen.getByRole('textbox', { name: 'Artículo' });
    fireEvent.click(t);
    expect(await screen.findByRole('option', { name: 'Hay más resultados: siga escribiendo' })).toBeTruthy();
    fireEvent.change(t, { target: { value: 'a024' } });
    await waitFor(() => expect(urls.some((x) => x.includes('q=a024'))).toBe(true));
    expect(await screen.findByRole('option', { name: 'A024 - Art 24' })).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('option', { name: 'Hay más resultados: siga escribiendo' })).toBeNull());
  });

  it('al elegir devuelve el artículo completo', async () => {
    const onElegir = vi.fn();
    envolver(<Prueba onElegir={onElegir} />);
    fireEvent.click(screen.getByRole('textbox', { name: 'Artículo' }));
    fireEvent.click(await screen.findByRole('option', { name: 'A003 - Art 3' }));
    expect(onElegir).toHaveBeenCalledWith(expect.objectContaining({ id: 'id3', codigo: 'A003', alicuotaIva: '21', controlLote: 'NINGUNO', controlaStock: true }));
  });

  it('el elegido que no vino en la búsqueda se muestra pidiéndolo por id', async () => {
    envolver(<Prueba inicial="z" />);
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Artículo' })).toHaveValue('Z99 - Inactivo'));
    expect(urls.some((x) => x.includes('ids=z'))).toBe(true);
  });

  it('reabrir después de elegir no busca la etiqueta: muestra los primeros', async () => {
    envolver(<Prueba />);
    const t = screen.getByRole('textbox', { name: 'Artículo' });
    fireEvent.click(t);
    fireEvent.click(await screen.findByRole('option', { name: 'A000 - Art 0' }));
    await waitFor(() => expect(t).toHaveValue('A000 - Art 0'));
    fireEvent.click(t);
    await new Promise((r) => setTimeout(r, 400));
    expect(await screen.findByRole('option', { name: 'A001 - Art 1' })).toBeTruthy();
    expect(urls.some((x) => decodeURIComponent(x.replace(/\+/g, ' ')).includes('q=A000 - Art 0'))).toBe(false);
  });

  it('soloActivos={false} no manda activo; controlaStock manda controlaStock=true', async () => {
    envolver(<Prueba soloActivos={false} controlaStock />);
    fireEvent.click(screen.getByRole('textbox', { name: 'Artículo' }));
    await screen.findByRole('option', { name: 'A000 - Art 0' });
    const u = urls.find((x) => x.includes('porPagina=20'))!;
    expect(u).not.toContain('activo=');
    expect(u).toContain('controlaStock=true');
  });

  it('useArticulosPorId no vuelve a pedir lo que el selector ya dejó en caché', async () => {
    function ConDatos() {
      const [v, setV] = useState<string | null>(null);
      const datos = useArticulosPorId([v]);
      return <><SelectorArticulo aria-label="Artículo" value={v} onChange={(a) => setV(a?.id ?? null)} /><span data-testid="iva">{v ? datos[v]?.alicuotaIva : ''}</span></>;
    }
    envolver(<ConDatos />);
    fireEvent.click(screen.getByRole('textbox', { name: 'Artículo' }));
    fireEvent.click(await screen.findByRole('option', { name: 'A002 - Art 2' }));
    await waitFor(() => expect(screen.getByTestId('iva').textContent).toBe('21'));
    await new Promise((r) => setTimeout(r, 50));
    expect(urls.some((x) => x.includes('ids='))).toBe(false);
  });

  it('articulosPorId parte en tandas de 200', async () => {
    const ids = Array.from({ length: 201 }, (_, i) => `id${i}`);
    const r = await articulosPorId(new QueryClient(), ids);
    const pedidos = urls.filter((x) => x.includes('ids='));
    expect(pedidos).toHaveLength(2);
    expect(new URL(pedidos[1], 'http://x').searchParams.get('ids')!.split(',')).toHaveLength(1);
    expect(r.id3.codigo).toBe('A003');
  });

  it('revisión: abrir un comprobante con varios renglones hace un solo pedido por id', async () => {
    function Grilla() {
      const ids = ['id1', 'id2', 'id3'];
      useArticulosPorId(ids);
      return <>{ids.map((id, i) => <SelectorArticulo key={id} aria-label={`Artículo ${i}`} value={id} onChange={() => {}} />)}</>;
    }
    envolver(<Grilla />);
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Artículo 2' })).toHaveValue('A003 - Art 3'));
    expect(urls.filter((x) => x.includes('ids='))).toHaveLength(1);
  });

  it('revisión: después de editar en el ABM (invalidar /articulos) se vuelve a pedir el artículo', async () => {
    const qc = new QueryClient();
    function ConDatos() {
      const datos = useArticulosPorId(['id1']);
      return <span data-testid="lote">{datos.id1?.controlLote ?? ''}</span>;
    }
    envolver(<ConDatos />, qc);
    await waitFor(() => expect(screen.getByTestId('lote').textContent).toBe('NINGUNO'));
    TODOS[1] = art(1, { controlLote: 'LOTE' });
    await qc.invalidateQueries({ queryKey: ['/articulos'] });
    await waitFor(() => expect(screen.getByTestId('lote').textContent).toBe('LOTE'));
    TODOS[1] = art(1);
  });
});
