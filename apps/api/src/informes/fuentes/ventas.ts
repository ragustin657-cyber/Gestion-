import { Prisma } from '@prisma/client';
import type { TxEmpresa } from '../../prisma/tenant-prisma.service';

type Dec = Prisma.Decimal;
const D = Prisma.Decimal;

export interface RenglonVendido {
  fecha: Date; mes: string; terceroId: string; cliente: string; articuloId: string | null; codigo: string | null; descripcion: string;
  /** Neto en pesos (NC en negativo). */
  ventas: Dec;
  /** Costo en pesos (NC con devolución en negativo); null = sin costo. */
  costo: Dec | null;
}

/** Parte una lista de ids para no superar el límite de parámetros de PostgreSQL. */
export async function porLotes<T>(ids: string[], f: (lote: string[]) => Promise<T[]>, tam = 5000): Promise<T[]> {
  const r: T[] = [];
  for (let i = 0; i < ids.length; i += tam) r.push(...(await f(ids.slice(i, i + tam))));
  return r;
}

/** Renglones de comprobantes de venta autorizados del período, con su costo de stock (spec §2). */
export async function renglonesVendidos(tx: TxEmpresa, desde: Date, hasta: Date): Promise<RenglonVendido[]> {
  const comps = await tx.comprobanteVenta.findMany({
    where: { estado: 'AUTORIZADO', fecha: { gte: desde, lte: hasta } },
    select: { id: true, tipo: true, fecha: true, cotizacion: true, terceroId: true, tercero: { select: { razonSocial: true } }, renglones: { where: { bienUsoId: null }, select: { id: true, articuloId: true, descripcion: true, cantidad: true, neto: true, remitoRenglonId: true, devolucionRenglonId: true } } },
  });
  const renglones = comps.flatMap((c) => c.renglones);
  // Costo de facturas directas y devoluciones: movimientos de stock del renglón
  // (incluye la regularización que la venta o la devolución generan sobre un stock negativo: va al costo de lo vendido)
  const movs = await porLotes(comps.map((c) => c.id), (lote) => tx.movimientoStock.groupBy({
    by: ['origenRenglonId'], where: { origenTipo: 'VENTA', tipo: { in: ['VENTA', 'DEVOLUCION_VENTA', 'REGULARIZACION'] }, origenId: { in: lote } }, _sum: { importe: true },
  }));
  const costoDirecto = new Map(movs.map((m) => [m.origenRenglonId!, new D(m._sum.importe ?? 0).neg()]));
  // Costo de renglones de remito: cantidad facturada × costo unitario de la salida del remito
  // E54: renglones de NC desde devoluciones: al costo de salida del renglón de remito de origen
  const devIds = renglones.map((r) => r.devolucionRenglonId).filter((x): x is string => !!x);
  const origenDev = new Map((await porLotes([...new Set(devIds)], (lote) => tx.remitoRenglon.findMany({ where: { id: { in: lote } }, select: { id: true, remitoRenglonOrigenId: true } }))).map((x) => [x.id, x.remitoRenglonOrigenId]));
  const rrDe = (r: { remitoRenglonId: string | null; devolucionRenglonId: string | null }) => r.remitoRenglonId ?? (r.devolucionRenglonId ? (origenDev.get(r.devolucionRenglonId) ?? null) : null);
  const rrIds = renglones.map(rrDe).filter((x): x is string => !!x);
  const salidasRemito = await porLotes([...new Set(rrIds)], (lote) => tx.movimientoStock.findMany({ where: { origenTipo: 'REMITO', tipo: 'VENTA', anulaAId: null, origenRenglonId: { in: lote } }, select: { origenRenglonId: true, cantidad: true, importe: true } }));
  // E64: un renglón de remito puede salir en varios lotes (varios movimientos): costo ponderado de todas sus salidas
  const salidaRemito = new Map<string, { cantidad: Dec; importe: Dec }>();
  for (const m of salidasRemito) {
    const t = salidaRemito.get(m.origenRenglonId!) ?? { cantidad: new D(0), importe: new D(0) };
    salidaRemito.set(m.origenRenglonId!, { cantidad: t.cantidad.plus(new D(m.cantidad).abs()), importe: t.importe.plus(new D(m.importe).abs()) });
  }
  // E170: las facturas de un mismo renglón de remito toman la diferencia del costo acumulado (la última, el resto exacto)
  const facturadoRemito = await porLotes([...new Set(renglones.map((x) => x.remitoRenglonId).filter((x): x is string => !!x))], (lote) => tx.comprobanteVentaRenglon.findMany({
    where: { remitoRenglonId: { in: lote }, comprobante: { estado: 'AUTORIZADO', tipo: 'FACTURA' } },
    select: { id: true, remitoRenglonId: true, cantidad: true, comprobante: { select: { fecha: true, creadoEn: true, id: true } } },
  }));
  facturadoRemito.sort((a, b) => a.comprobante.fecha.getTime() - b.comprobante.fecha.getTime() || a.comprobante.creadoEn.getTime() - b.comprobante.creadoEn.getTime() || a.comprobante.id.localeCompare(b.comprobante.id) || a.id.localeCompare(b.id));
  const previoRemito = new Map<string, Dec>();
  const acumRemito = new Map<string, Dec>();
  for (const x of facturadoRemito) {
    const antes = acumRemito.get(x.remitoRenglonId!) ?? new D(0);
    previoRemito.set(x.id, antes);
    acumRemito.set(x.remitoRenglonId!, antes.plus(x.cantidad));
  }
  const valorRemito = (sr: { cantidad: Dec; importe: Dec }, q: Dec) => (q.gte(sr.cantidad) ? sr.importe : sr.importe.times(q).div(sr.cantidad).toDecimalPlaces(2));
  const arts = new Map((await tx.articulo.findMany({ where: { id: { in: [...new Set(renglones.map((r) => r.articuloId).filter((x): x is string => !!x))] } }, select: { id: true, codigo: true, descripcion: true, controlaStock: true } })).map((a) => [a.id, a]));
  const r: RenglonVendido[] = [];
  for (const c of comps) {
    const signo = c.tipo === 'NOTA_CREDITO' ? -1 : 1;
    for (const ren of c.renglones) {
      const ventas = new D(ren.neto).times(c.cotizacion).toDecimalPlaces(2).times(signo);
      let costo: Dec | null = null;
      const rr = rrDe(ren);
      const sr = rr ? salidaRemito.get(rr) : undefined;
      const antes = c.tipo === 'FACTURA' && ren.remitoRenglonId ? previoRemito.get(ren.id) : undefined;
      if (sr && sr.cantidad.gt(0) && antes) costo = valorRemito(sr, antes.plus(ren.cantidad)).minus(valorRemito(sr, antes));
      else if (sr && sr.cantidad.gt(0)) costo = sr.importe.times(ren.cantidad).div(sr.cantidad).toDecimalPlaces(2).times(signo);
      else if (costoDirecto.has(ren.id)) costo = costoDirecto.get(ren.id)!;
      // NC/ND sin movimiento de stock sobre un artículo con stock (descuento, ajuste de precio): ajusta las ventas con costo, sin costo propio
      else if (c.tipo !== 'FACTURA' && ren.articuloId && arts.get(ren.articuloId)?.controlaStock) costo = new D(0);
      r.push({
        fecha: c.fecha, mes: c.fecha.toISOString().slice(0, 7), terceroId: c.terceroId, cliente: c.tercero.razonSocial,
        articuloId: ren.articuloId, codigo: ren.articuloId ? (arts.get(ren.articuloId)?.codigo ?? null) : null, descripcion: (ren.articuloId && arts.get(ren.articuloId)?.descripcion) || ren.descripcion, ventas, costo,
      });
    }
  }
  return r;
}
