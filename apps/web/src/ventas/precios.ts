import { notifications } from '@mantine/notifications';
import { api, ErrorApi } from '../api/cliente';

export type Redondeo = '0.01' | '1' | '10' | '100';
export const REDONDEOS: { value: Redondeo; label: string }[] = [
  { value: '0.01', label: 'Centavos' }, { value: '1', label: 'A $ 1' }, { value: '10', label: 'A $ 10' }, { value: '100', label: 'A $ 100' },
];

/** Misma regla que el servidor: al múltiplo más cercano (mitad hacia arriba), nunca menos que un múltiplo. */
export function aumentar(precio: number, porcentaje: number, redondeo: Redondeo): string {
  const paso = Number(redondeo);
  const n = Math.max(Math.round(precio * (1 + porcentaje / 100) / paso + 1e-9), 1);
  return String(Number((n * paso).toFixed(2)));
}

/** Primeros cinco precios antes y después del aumento. */
export function vistaPreviaAumento(precios: { codigo: string; precio: string }[], porcentaje: number, redondeo: Redondeo) {
  return precios.slice(0, 5).map((p) => ({ codigo: p.codigo, antes: String(Number(p.precio)), despues: aumentar(Number(p.precio), porcentaje, redondeo) }));
}

/** E178: una cotización escrita que no es un número (el campo se marca y no se pide precio). */
export function cotizacionInvalida(c?: string): boolean {
  return !!c?.trim() && !Number.isFinite(Number(c));
}

/** Precio sugerido por la lista del cliente, en la moneda del comprobante (null si no hay). */
export async function precioSugerido(q: { terceroId: string | null; articuloId: string; monedaCodigo: string; cotizacion?: string; fecha?: string }): Promise<string | null> {
  if (!q.terceroId) return null;
  if (cotizacionInvalida(q.cotizacion)) return null; // E177: cotización mal escrita: no se pide (la API diría «Valor inválido»)
  try {
    const r = await api<{ precio: string | null }>('/ventas/precio', { query: { terceroId: q.terceroId, articuloId: q.articuloId, monedaCodigo: q.monedaCodigo, cotizacion: q.cotizacion || undefined, fecha: q.fecha || undefined } }); // E175: la cotización que falte, a la fecha del comprobante
    return r.precio;
  } catch (e) {
    // E176: si la API explica por qué no hay precio (p. ej., falta la cotización de la lista a esa fecha), se avisa
    if (e instanceof ErrorApi && e.status === 400) notifications.show({ id: `precio-sugerido:${e.mensaje}`, color: 'yellow', message: `Sin precio sugerido: ${e.mensaje}` }); // E177: un solo aviso por motivo
    return null;
  }
}

/** E56: % de la escala de descuento por cantidad del artículo (null si no hay). */
export async function bonificacionSugerida(articuloId: string, cantidad: string): Promise<string | null> {
  try {
    return (await api<{ bonificacionPct: string | null }>('/ventas/bonificacion', { query: { articuloId, cantidad } })).bonificacionPct;
  } catch {
    return null;
  }
}

/** Precio de un pedido en la moneda de la factura: con la cotización de la factura, o la del pedido si no hay. */
export function convertirPrecio(precio: string, de: string, a: string, cotizacionFactura: string, cotizacionPedido: string): string {
  const p = Number(precio);
  if (de === a) return String(p);
  // E118: entre dos monedas cualesquiera, vía pesos
  const cf = Number(String(cotizacionFactura).replace(',', '.')) || 0;
  const cp = Number(cotizacionPedido) || 0;
  const cotDe = de === 'ARS' ? 1 : (a === 'ARS' ? cf || cp : cp || cf) || 1;
  // Revisión E118: entre dos monedas extranjeras hace falta la cotización de la factura (no se supone 1)
  if (a !== 'ARS' && de !== 'ARS' && !cf) return '';
  const cotA = a === 'ARS' ? 1 : cf || (de === 'ARS' ? cp : 0) || 1;
  const r = (p * cotDe) / cotA;
  return String(Number(r.toFixed(2)));
}

/** Cuerpo del aumento: toda la lista o solo los artículos que muestra el filtro. */
export function cuerpoAumento(porcentaje: number, redondeo: Redondeo, alcance: 'todos' | 'filtrados', filtrados: string[]) {
  return alcance === 'filtrados' ? { porcentaje, redondeo, articuloIds: filtrados } : { porcentaje, redondeo };
}
