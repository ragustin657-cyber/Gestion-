import { lotesParaApi, type LotesDeRenglon } from '../stock/lotes';

/** E63: producción (fórmulas y órdenes). */

export type EstadoOrden = 'PENDIENTE' | 'EN_CURSO' | 'TERMINADA' | 'CERRADA' | 'ANULADA';
export const ETIQUETA_ESTADO_ORDEN: Record<EstadoOrden, string> = { PENDIENTE: 'Pendiente', EN_CURSO: 'En curso', TERMINADA: 'Terminada', CERRADA: 'Cerrada', ANULADA: 'Anulada' };

export interface FormulaForm { articuloId: string | null; cantidadBase: string; costoConversion: string; cuentaConversionId: string | null; renglones: { articuloId: string; cantidad: string; mermaPct: string }[] }
const num = (s: string | number | undefined | null) => (s === '' || s == null ? 0 : Number(String(s).replace(',', '.')));

export const cuerpoFormula = (f: FormulaForm) => ({
  articuloId: f.articuloId, cantidadBase: num(f.cantidadBase) || 1, costoConversion: num(f.costoConversion), cuentaConversionId: f.cuentaConversionId,
  renglones: f.renglones.filter((r) => r.articuloId && num(r.cantidad) > 0).map((r) => ({ articuloId: r.articuloId, cantidad: num(r.cantidad), mermaPct: num(r.mermaPct) })),
});

const redondear = (x: number, d: number) => Math.round(x * 10 ** d) / 10 ** d;

/** Insumos por unidad (con merma, 6 decimales) y planificado (4 decimales), como los calcula el servidor. */
export const insumosDeFormula = (f: { cantidadBase: string; renglones: { articuloId: string; cantidad: string; mermaPct: string }[] }, cantidad: number) =>
  f.renglones.map((r) => {
    const porUnidad = redondear((Number(r.cantidad) * (1 + Number(r.mermaPct) / 100)) / Number(f.cantidadBase), 6);
    return { articuloId: r.articuloId, cantidadPorUnidad: porUnidad, planificada: redondear(porUnidad * cantidad, 4) };
  });

/** Consumo teórico de un insumo en una parte: 4 decimales, como lo calcula el servidor (si no, los lotes propuestos no cierran). */
export const consumoTeorico = (cantidadPorUnidad: string, cantidad: number) => redondear(Number(cantidadPorUnidad) * cantidad, 4);

export interface TerminarForm { fecha: string; cantidad: string; insumos: Record<string, { cantidad: string; lotes?: LotesDeRenglon }>; producto?: LotesDeRenglon }

/** Cuerpo de *Terminar*: sin cantidad real, la teórica (la calcula el servidor). */
export const cuerpoTerminar = (t: TerminarForm) => ({
  fecha: t.fecha, cantidad: num(t.cantidad),
  insumos: Object.entries(t.insumos).map(([articuloId, v]) => ({ articuloId, ...(v.cantidad !== '' ? { cantidad: num(v.cantidad) } : {}), ...(v.lotes ? lotesParaApi(v.lotes, 'salida') : {}) })),
  ...(t.producto ? lotesParaApi(t.producto, 'entrada') : {}),
});
