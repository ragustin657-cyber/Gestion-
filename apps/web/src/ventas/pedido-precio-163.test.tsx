import { MantineProvider } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../auth/AuthContext';
import { PedidoVentaPage } from './PedidoVentaPage';

const CLIENTE = { id: 'c9', razonSocial: 'Zapatería Lejana', cuit: '20111111112', condicionIva: 'RESPONSABLE_INSCRIPTO', tipoDocumento: 'CUIT', diasPago: 30, activo: true };
const ARTICULO = { id: 'a', codigo: 'AGUA', descripcion: 'Agua', alicuotaIva: '21', controlaStock: false, unidad: null, activo: true };
const pedido = (id: string, monedaCodigo: string, cotizacion: string | null) => ({
  id, numero: 1, terceroId: 'c9', estado: 'PRESUPUESTO', fecha: '2026-12-01T00:00:00.000Z', validoHasta: null, monedaCodigo, cotizacion, depositoId: null, observaciones: null, vendedorId: null,
  renglones: [{ id: 'r1', articuloId: null, descripcion: 'Texto libre', cantidad: '1', precioUnitario: '10', alicuota: '21', cantidadEntregada: '0', cantidadFacturada: '0', pendienteEntregar: '1', pendienteFacturar: '1' }],
});
let precios: URLSearchParams[] = [];
let preciosLeidos = 0;
/** E165: cuenta las respuestas de precio cuyo cuerpo ya leyó la página (no solo pedidas). */
const contarLectura = (r: Response) => {
  const texto = r.text.bind(r);
  r.text = async () => { const t = await texto(); preciosLeidos++; return t; };
  return r;
};

function servir(precio: string | null, error?: string) {
  precios = [];
  preciosLeidos = 0;
  vi.stubGlobal('fetch', vi.fn(async (u: string) => {
    const p = new URL(String(u), 'http://x');
    const json = (d: unknown) => new Response(JSON.stringify(d), { status: 200 });
    if (p.pathname === '/api/terceros') return json({ items: [CLIENTE], total: 1 });
    if (p.pathname.startsWith('/api/articulos')) return json({ items: [ARTICULO], total: 1 });
    if (p.pathname === '/api/ventas/precio') { precios.push(p.searchParams); return contarLectura(error ? new Response(JSON.stringify({ statusCode: 400, message: error }), { status: 400 }) : json({ precio })); }
    if (p.pathname === '/api/ventas/bonificacion') return json({ bonificacionPct: null });
    if (p.pathname === '/api/ventas/datos') return json({ condicionIva: 'RESPONSABLE_INSCRIPTO', razonSocial: 'E', puntosVenta: [] });
    if (p.pathname === '/api/ventas/pedidos/p1') return json(pedido('p1', 'ARS', null));
    if (p.pathname === '/api/ventas/pedidos/p2') return json(pedido('p2', 'USD', '1250'));
    return json([]);
  }));
}

const envolver = (ruta: string) => render(<MantineProvider><Notifications /><QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={[ruta]}><AuthProvider><PedidoVentaPage /></AuthProvider></MemoryRouter></QueryClientProvider></MantineProvider>);
const elegirArticulo = async () => {
  fireEvent.click(screen.getByRole('textbox', { name: 'Artículo' }));
  fireEvent.click(await screen.findByRole('option', { name: 'AGUA - Agua' }));
};

describe('precio sugerido en el pedido (web, E163)', () => {
  beforeEach(() => localStorage.setItem('gestion.sesion', JSON.stringify({ token: 't', usuario: { id: 'u', nombre: 'U' }, empresa: { id: 'e', razonSocial: 'E' }, permisos: ['ventas.operar', 'ventas.ver'] })));
  afterEach(() => { vi.unstubAllGlobals(); localStorage.clear(); });

  it('al elegir el artículo pide el precio de la lista del cliente en pesos y lo pone en el renglón', async () => {
    servir('2500');
    envolver('/ventas/pedido?id=p1');
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Cliente' })).toHaveValue('Zapatería Lejana'));
    await elegirArticulo();
    await waitFor(() => expect(screen.getByLabelText('Precio unitario')).toHaveValue('2500'));
    expect(precios.map((q) => [q.get('terceroId'), q.get('articuloId'), q.get('monedaCodigo'), q.get('cotizacion')])).toEqual([['c9', 'a', 'ARS', null]]);
  });

  it('en un pedido en dólares manda la moneda y la cotización del pedido', async () => {
    servir('2');
    envolver('/ventas/pedido?id=p2');
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Cliente' })).toHaveValue('Zapatería Lejana'));
    await elegirArticulo();
    await waitFor(() => expect(screen.getByLabelText('Precio unitario')).toHaveValue('2'));
    expect(precios.map((q) => [q.get('monedaCodigo'), q.get('cotizacion'), q.get('fecha')])).toEqual([['USD', '1250', '2026-12-01']]); // E175: con la fecha del pedido
  });

  it('sin precio en la lista el renglón queda con el precio vacío para cargarlo a mano', async () => {
    servir(null);
    envolver('/ventas/pedido?id=p1');
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Cliente' })).toHaveValue('Zapatería Lejana'));
    await elegirArticulo();
    // E165: verifica después de que la página procesó la respuesta, no apenas la pidió
    await waitFor(() => expect(preciosLeidos).toBe(1));
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.getByLabelText('Precio unitario')).toHaveValue('');
    expect(screen.getByLabelText('Descripción')).toHaveValue('Agua');
  });

  it('E176: sin cotización de la moneda de la lista a la fecha, avisa por qué el precio queda vacío', async () => {
    servir(null, 'No hay cotización de USD para el 01/12/2026');
    envolver('/ventas/pedido?id=p1');
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Cliente' })).toHaveValue('Zapatería Lejana'));
    await elegirArticulo();
    expect(await screen.findByText('Sin precio sugerido: No hay cotización de USD para el 01/12/2026')).toBeInTheDocument();
    expect(screen.getByLabelText('Precio unitario')).toHaveValue('');
  });

  it('E177: con la cotización mal escrita no pide precio (ni avisa «Valor inválido»)', async () => {
    servir('2');
    envolver('/ventas/pedido?id=p2');
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Cliente' })).toHaveValue('Zapatería Lejana'));
    fireEvent.change(screen.getByLabelText('Cotización'), { target: { value: 'abc' } });
    await elegirArticulo();
    await new Promise((r) => setTimeout(r, 50));
    expect(precios).toEqual([]);
    // E178: el campo queda marcado
    expect(screen.getByText('Número inválido')).toBeInTheDocument();
  });

  it('E178 (revisión): una cotización con coma decimal o miles no se marca como inválida', async () => {
    servir('2');
    envolver('/ventas/pedido?id=p2');
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Cliente' })).toHaveValue('Zapatería Lejana'));
    for (const v of ['1250,50', '1.250,50']) {
      fireEvent.change(screen.getByLabelText('Cotización'), { target: { value: v } });
      expect(screen.queryByText('Número inválido')).toBeNull();
    }
  });

  it('sin cliente no pide precio', async () => {
    servir('2500');
    envolver('/ventas/pedido');
    await elegirArticulo();
    await waitFor(() => expect(screen.getByLabelText('Descripción')).toHaveValue('Agua'));
    await new Promise((r) => setTimeout(r, 50));
    expect(precios).toEqual([]);
    expect(screen.getByLabelText('Precio unitario')).toHaveValue('');
  });
});
