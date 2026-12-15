import { Prisma } from '@prisma/client';
import type { TxEmpresa } from '../../prisma/tenant-prisma.service';

type Dec = Prisma.Decimal;
const D = Prisma.Decimal;

export type BaseComision = 'NETO' | 'MARGEN';
export interface RenglonParaComision {
  /** Neto del renglón en la moneda del comprobante. */
  neto: Dec;
  cantidad: Dec;
  pctArticulo: Dec | null;
  pctRubro: Dec | null;
  /** Costo promedio unitario del artículo, en pesos (null = sin artículo). */
  costoUnitario: Dec | null;
}

/**
 * Comisión de un comprobante al autorizarlo (E107), en su moneda: por renglón, porcentaje del artículo, si no del rubro, si no del
 * vendedor, sobre el neto (llevado al neto del comprobante, por el descuento general) o sobre el margen (neto − cantidad × costo).
 */
export function comisionComprobante(o: { renglones: RenglonParaComision[]; netoComprobante: Dec; cotizacion: Dec; pctVendedor: Dec; base: BaseComision }): Dec {
  const suma = o.renglones.reduce((s, x) => s.plus(x.neto), new D(0));
  if (suma.isZero()) return new D(0);
  const factor = o.netoComprobante.div(suma);
  let total = new D(0);
  for (const x of o.renglones) {
    let base = x.neto.times(factor);
    if (o.base === 'MARGEN' && x.costoUnitario) base = D.max(base.minus(x.cantidad.times(x.costoUnitario).div(o.cotizacion)), 0);
    total = total.plus(base.times(x.pctArticulo ?? x.pctRubro ?? o.pctVendedor).div(100));
  }
  return total.toDecimalPlaces(2, D.ROUND_HALF_UP);
}

/** Comisión de un comprobante con vendedor al autorizarlo (E107): lee renglones, artículos, rubros y la base del vendedor. */
export async function comisionAlAutorizar(
  tx: TxEmpresa, c: { id: string; tipo: string; vendedorId: string | null; netoGravado: Dec; noGravado: Dec; exento: Dec; cotizacion: Dec }, pctVendedor: Dec | null, avisos: string[] = [],
): Promise<Dec | null> {
  // Las NC no comisionan (E24): no se calcula
  if (!c.vendedorId || pctVendedor === null || c.tipo === 'NOTA_CREDITO') return null;
  const vendedor = await tx.vendedor.findUnique({ where: { id: c.vendedorId } });
  const renglones = await tx.comprobanteVentaRenglon.findMany({ where: { comprobanteId: c.id } });
  const ids = [...new Set(renglones.flatMap((r) => (r.articuloId ? [r.articuloId] : [])))];
  const articulos = new Map((ids.length ? await tx.articulo.findMany({ where: { id: { in: ids } } }) : []).map((a) => [a.id, a]));
  const rubroIds = [...new Set([...articulos.values()].flatMap((a) => (a.rubroId ? [a.rubroId] : [])))];
  const rubros = new Map((rubroIds.length ? await tx.rubroArticulo.findMany({ where: { id: { in: rubroIds } } }) : []).map((r) => [r.id, r]));
  // El costo promedio lo mantiene el motor de stock: sin costo, el margen es el neto (revisión E107)
  if (vendedor?.baseComision === 'MARGEN') {
    const sinCosto = [...new Set(renglones.flatMap((r) => { const a = r.articuloId ? articulos.get(r.articuloId) : undefined; return a && !a.esServicio && a.costoPromedio.isZero() ? [a.codigo] : []; }))];
    if (sinCosto.length) avisos.push(`Comisión sobre el margen: ${sinCosto.join(', ')} no tiene${sinCosto.length > 1 ? 'n' : ''} costo, comisiona sobre el neto`);
  }
  return comisionComprobante({
    renglones: renglones.map((r) => {
      const a = r.articuloId ? articulos.get(r.articuloId) : undefined;
      return { neto: r.neto, cantidad: r.cantidad, pctArticulo: a?.comisionPct ?? null, pctRubro: a?.rubroId ? rubros.get(a.rubroId)?.comisionPct ?? null : null, costoUnitario: a ? a.costoPromedio : null };
    }),
    netoComprobante: c.netoGravado.plus(c.noGravado).plus(c.exento), cotizacion: c.cotizacion, pctVendedor, base: vendedor?.baseComision ?? 'NETO',
  });
}
