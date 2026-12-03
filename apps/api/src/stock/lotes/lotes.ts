import { BadRequestException } from '@nestjs/common';
import type { Articulo } from '@prisma/client';
import type { TxEmpresa } from '../../prisma/tenant-prisma.service';
import { D, Dec } from '../../contabilidad/consultas/saldos';
import type { Movimiento } from '../motor';

/** E61: lotes y números de serie (spec §2–§4). */

export interface LoteEntrada { codigo: string; vencimiento?: Date | null; cantidad: number }
export interface LoteSalida { loteId: string; cantidad: number }

/** E64: "El lote" o "El número de serie" según el control del artículo (con mayúscula inicial si `inicial`). */
export const nombreLote = (art: { controlLote: string }, inicial = false) => {
  const n = art.controlLote === 'SERIE' ? 'el número de serie' : 'el lote';
  return inicial ? n[0].toUpperCase() + n.slice(1) : n;
};
export interface RenglonConLotes { lotes?: (LoteEntrada | LoteSalida)[] | null; series?: string[] | null }

export const fechaAR = (d: Date) => d.toISOString().slice(0, 10).split('-').reverse().join('/');
const cero = new D(0);

export const conControl = (a: Pick<Articulo, 'controlLote'>) => a.controlLote !== 'NINGUNO';

/** Series repetidas entre los renglones de un mismo comprobante (spec §4). */
export function verificarSeriesUnicas(renglones: { series?: string[] | null }[]) {
  const vistas = new Set<string>();
  for (const s of renglones.flatMap((r) => (r.series ?? []).map((x) => x.trim()).filter(Boolean))) {
    if (vistas.has(s)) throw new BadRequestException(`El número de serie ${s} está repetido`);
    vistas.add(s);
  }
}

/** Alta o reuso de un lote en una entrada (spec §2). */
export async function resolverEntrada(tx: TxEmpresa, empresaId: string, art: Articulo, l: { codigo: string; vencimiento?: Date | null }) {
  const codigo = l.codigo.trim();
  if (!codigo) throw new BadRequestException(`Indique el lote de ${art.codigo}`);
  const vto = art.controlLote === 'LOTE' ? l.vencimiento ?? null : null;
  const existente = await tx.lote.findUnique({ where: { empresaId_articuloId_codigo: { empresaId, articuloId: art.id, codigo } } });
  if (existente) {
    if (existente.vencimiento && vto && existente.vencimiento.getTime() !== vto.getTime())
      throw new BadRequestException(`El lote ${codigo} de ${art.codigo} ya existe con vencimiento ${fechaAR(existente.vencimiento)}`);
    if (!existente.vencimiento && vto) return tx.lote.update({ where: { id: existente.id }, data: { vencimiento: vto } });
    if (!existente.vencimiento && art.exigeVencimiento && art.controlLote === 'LOTE') throw new BadRequestException(`Indique el vencimiento del lote ${codigo} de ${art.codigo}`);
    return existente;
  }
  if (art.exigeVencimiento && art.controlLote === 'LOTE' && !vto) throw new BadRequestException(`Indique el vencimiento del lote ${codigo} de ${art.codigo}`);
  return tx.lote.create({ data: { empresaId, articuloId: art.id, codigo, vencimiento: vto } });
}

export interface LotePropuesto { loteId: string; codigo: string; vencimiento: Date | null; cantidad: string }
export interface LoteDisponible extends LotePropuesto { vencido: boolean }

/** Propuesta FEFO de salida (spec §3). */
/** `incluirVencidos`: true = al final; 'en-orden' = por vencimiento como los demás (E61b: transferencia). */
export async function propuesta(tx: TxEmpresa, q: { articuloId: string; depositoId: string; cantidad: Dec | number; fecha: Date; incluirVencidos: boolean | 'en-orden'; tomados?: Map<string, Dec> }) {
  const art = await tx.articulo.findUniqueOrThrow({ where: { id: q.articuloId } });
  const saldos = (await tx.saldoLote.findMany({ where: { articuloId: q.articuloId, depositoId: q.depositoId } })).filter((s) => new D(s.cantidad).gt(0));
  const lotes = new Map((await tx.lote.findMany({ where: { id: { in: saldos.map((s) => s.loteId) } } })).map((l) => [l.id, l]));
  const filas = saldos.map((s) => {
    const l = lotes.get(s.loteId)!;
    // Revisión E61: lo que ya tomaron los renglones anteriores del mismo documento
    return { loteId: l.id, codigo: l.codigo, vencimiento: l.vencimiento, creadoEn: l.creadoEn, saldo: new D(s.cantidad).minus(q.tomados?.get(l.id) ?? 0), vencido: !!l.vencimiento && l.vencimiento < q.fecha };
  }).filter((f) => f.saldo.gt(0));
  const porVto = (a: (typeof filas)[number], b: (typeof filas)[number]) =>
    art.controlLote === 'SERIE'
      ? a.creadoEn.getTime() - b.creadoEn.getTime() || a.codigo.localeCompare(b.codigo)
      : (a.vencimiento?.getTime() ?? Infinity) - (b.vencimiento?.getTime() ?? Infinity) || a.creadoEn.getTime() - b.creadoEn.getTime() || a.codigo.localeCompare(b.codigo);
  const disponibles = [...filas].sort(porVto);
  const orden = q.incluirVencidos === 'en-orden' ? disponibles : [...disponibles.filter((f) => !f.vencido), ...(q.incluirVencidos ? disponibles.filter((f) => f.vencido) : [])];
  let resta = new D(q.cantidad);
  const elegidos: LotePropuesto[] = [];
  for (const f of orden) {
    if (resta.lte(0)) break;
    const toma = D.min(resta, f.saldo);
    elegidos.push({ loteId: f.loteId, codigo: f.codigo, vencimiento: f.vencimiento, cantidad: toma.toString() });
    resta = resta.minus(toma);
  }
  return {
    lotes: elegidos, faltante: D.max(resta, cero).toString(),
    disponibles: disponibles.map((f): LoteDisponible => ({ loteId: f.loteId, codigo: f.codigo, vencimiento: f.vencimiento, cantidad: f.saldo.toString(), vencido: f.vencido })),
    hay: filas.reduce((s, f) => s.plus(f.vencido && !q.incluirVencidos ? 0 : f.saldo), cero),
  };
}

const sumaDistinta = (art: Articulo, suma: Dec, cantidad: Dec) => new BadRequestException(`Los lotes de ${art.codigo} suman ${suma.toString()} y el renglón ${cantidad.toString()}`);

/** Series de un renglón: obligatorias, sin repetir y una por unidad. */
function seriesDe(art: Articulo, r: RenglonConLotes, cant: Dec): string[] {
  const series = (r.series ?? []).map((s) => s.trim()).filter(Boolean);
  if (!series.length) throw new BadRequestException(`Indique los números de serie de ${art.codigo}`);
  const vistas = new Set<string>();
  for (const s of series) {
    if (vistas.has(s)) throw new BadRequestException(`El número de serie ${s} está repetido`);
    vistas.add(s);
  }
  const cantidad = cant.abs();
  if (!cantidad.isInteger()) throw new BadRequestException('Cada número de serie es una unidad');
  if (!cantidad.eq(series.length)) throw sumaDistinta(art, new D(series.length), cantidad);
  return series;
}

/**
 * Movimientos de entrada de un renglón: uno por lote o serie, con el importe repartido (la última parte toma el resto).
 * `base` trae la cantidad total y el costo o importe del renglón.
 */
export function movimientosEntrada(art: Articulo, base: Movimiento, r: RenglonConLotes): Movimiento[] {
  if (!conControl(art)) return [base];
  const cantidad = new D(base.cantidad);
  let partes: { cantidad: Dec; lote: { codigo: string; vencimiento?: Date | null } }[];
  if (art.controlLote === 'SERIE') partes = seriesDe(art, r, new D(base.cantidad)).map((codigo) => ({ cantidad: new D(1), lote: { codigo } }));
  else {
    const ls = (r.lotes ?? []) as LoteEntrada[];
    if (!ls.length) throw new BadRequestException(`Indique el lote de ${art.codigo}`);
    const suma = ls.reduce((s, l) => s.plus(l.cantidad), cero);
    if (!suma.eq(cantidad)) throw sumaDistinta(art, suma, cantidad);
    if (ls.some((l) => !l.codigo)) throw new BadRequestException(`Indique el lote de ${art.codigo}`);
    partes = ls.map((l) => ({ cantidad: new D(l.cantidad), lote: { codigo: l.codigo, vencimiento: l.vencimiento ?? null } }));
  }
  const total = base.importe ?? (base.costoUnitario ? cantidad.times(base.costoUnitario).toDecimalPlaces(2) : undefined);
  let acumulado = cero;
  return partes.map((p, i) => {
    let importe: Dec | undefined;
    if (total !== undefined) {
      importe = i === partes.length - 1 ? total.minus(acumulado) : total.times(p.cantidad).div(cantidad).toDecimalPlaces(2);
      acumulado = acumulado.plus(importe);
    }
    return { ...base, cantidad: p.cantidad, lote: p.lote, ...(importe !== undefined ? { importe } : {}) };
  });
}

/** Movimientos de salida de un renglón (spec §3): los lotes indicados, las series, o la propuesta FEFO. `base.cantidad` es negativa. */
export async function movimientosSalida(tx: TxEmpresa, empresaId: string, art: Articulo, base: Movimiento, r: RenglonConLotes, incluirVencidos: boolean | 'en-orden', tomados: Map<string, Dec> = new Map()): Promise<Movimiento[]> {
  if (!conControl(art)) return [base];
  const movs = await salidasDeRenglon(tx, empresaId, art, base, r, incluirVencidos, tomados);
  for (const m of movs) tomados.set(m.loteId!, (tomados.get(m.loteId!) ?? cero).plus(new D(m.cantidad).neg()));
  return movs;
}

async function salidasDeRenglon(tx: TxEmpresa, empresaId: string, art: Articulo, base: Movimiento, r: RenglonConLotes, incluirVencidos: boolean | 'en-orden', tomados: Map<string, Dec>): Promise<Movimiento[]> {
  const cantidad = new D(base.cantidad).neg();
  if (art.controlLote === 'SERIE') {
    // Revisión E61: series indicadas como lotes de una unidad (el borrador editado las devuelve así)
    if (!r.series?.length && r.lotes?.length) {
      const ls = r.lotes as LoteSalida[];
      if (ls.some((l) => Number(l.cantidad) !== 1)) throw new BadRequestException('Cada número de serie es una unidad');
      const lotes = await tx.lote.findMany({ where: { id: { in: ls.map((l) => l.loteId) }, articuloId: art.id, empresaId } });
      r = { series: ls.map((l) => lotes.find((x) => x.id === l.loteId)?.codigo ?? '') };
      if (r.series!.some((s) => !s)) throw new BadRequestException(`Lote inexistente para ${art.codigo}`);
    }
    const series = seriesDe(art, r, cantidad);
    const lotes = await tx.lote.findMany({ where: { articuloId: art.id, codigo: { in: series } } });
    return series.map((s) => {
      const l = lotes.find((x) => x.codigo === s);
      if (!l) throw new BadRequestException(`El número de serie ${s} de ${art.codigo} no existe`);
      return { ...base, cantidad: new D(-1), loteId: l.id };
    });
  }
  let ls = (r.lotes ?? []) as LoteSalida[];
  if (!ls.length) {
    const p = await propuesta(tx, { articuloId: art.id, depositoId: base.depositoId!, cantidad, fecha: base.fecha, incluirVencidos, tomados });
    if (new D(p.faltante).gt(0)) {
      const dep = await tx.deposito.findUniqueOrThrow({ where: { id: base.depositoId! } });
      throw new BadRequestException(`No hay lotes suficientes de ${art.codigo} en ${dep.nombre}: hay ${p.hay.toString()}, se piden ${cantidad.toString()}`);
    }
    ls = p.lotes.map((l) => ({ loteId: l.loteId, cantidad: Number(l.cantidad) }));
  } else {
    if (ls.some((x) => !x.loteId)) throw new BadRequestException(`Indique el lote de ${art.codigo}`);
    const suma = ls.reduce((s, l) => s.plus(l.cantidad), cero);
    if (!suma.eq(cantidad)) throw sumaDistinta(art, suma, cantidad);
    const validos = await tx.lote.count({ where: { id: { in: ls.map((l) => l.loteId) }, articuloId: art.id, empresaId } });
    if (validos !== new Set(ls.map((l) => l.loteId)).size) throw new BadRequestException(`Lote inexistente para ${art.codigo}`);
  }
  return ls.map((l) => ({ ...base, cantidad: new D(l.cantidad).neg(), loteId: l.loteId }));
}

/** Saldos de lotes suficientes y vencidos (con BLOQUEAR) para lo pedido por lote, sin mover (factura al guardar). */
export async function verificarDisponibles(tx: TxEmpresa, depositoId: string, fecha: Date, pedidos: Map<string, Dec>, bloquearVencidos: boolean) {
  for (const [loteId, q] of pedidos) {
    const lote = await tx.lote.findUniqueOrThrow({ where: { id: loteId } });
    const art = await tx.articulo.findUniqueOrThrow({ where: { id: lote.articuloId } });
    const saldo = new D((await tx.saldoLote.findFirst({ where: { loteId, depositoId } }))?.cantidad ?? 0);
    if (saldo.lt(q)) {
      const dep = await tx.deposito.findUniqueOrThrow({ where: { id: depositoId } });
      throw new BadRequestException(`${nombreLote(art, true)} ${lote.codigo} de ${art.codigo} tiene ${saldo.toString()} en ${dep.nombre}`);
    }
    if (bloquearVencidos && lote.vencimiento && lote.vencimiento < fecha) throw new BadRequestException(`El lote ${lote.codigo} de ${art.codigo} está vencido (${fechaAR(lote.vencimiento)})`);
  }
}

/**
 * Lotes para emitir un renglón de factura ya autorizada (spec §2, excepción con forzar): los guardados mientras alcancen;
 * lo que falta, por la propuesta (vencidos incluidos), con aviso; si no hay más lotes, del último (queda negativo y avisa el motor).
 * `saldos` se comparte entre los renglones del comprobante (por artículo).
 */
export async function asignarParaEmitir(tx: TxEmpresa, art: Articulo, depositoId: string, fecha: Date, renglonId: string, cantidad: Dec, saldos: Map<string, Map<string, Dec>>) {
  const guardados = await tx.comprobanteVentaRenglonLote.findMany({ where: { renglonId } });
  if (!saldos.has(art.id)) {
    const p = await propuesta(tx, { articuloId: art.id, depositoId, cantidad: 0, fecha, incluirVencidos: true });
    saldos.set(art.id, new Map(p.disponibles.map((d) => [d.loteId, new D(d.cantidad)])));
  }
  const saldo = saldos.get(art.id)!;
  const orden = [...saldo.keys()];
  const asignados = new Map<string, Dec>();
  const tomar = (loteId: string, q: Dec) => {
    if (q.lte(0)) return;
    asignados.set(loteId, (asignados.get(loteId) ?? cero).plus(q));
    saldo.set(loteId, (saldo.get(loteId) ?? cero).minus(q));
  };
  let resta = cantidad;
  for (const g of guardados) {
    const t = D.min(new D(g.cantidad), D.max(saldo.get(g.loteId) ?? cero, cero), resta);
    tomar(g.loteId, t);
    resta = resta.minus(t);
  }
  for (const loteId of orden) {
    if (resta.lte(0)) break;
    const t = D.min(D.max(saldo.get(loteId) ?? cero, cero), resta);
    tomar(loteId, t);
    resta = resta.minus(t);
  }
  // Revisión E61: una serie es una unidad: lo que falta sale de a uno de las series guardadas (o de otras) que no se tomaron
  if (art.controlLote === 'SERIE') {
    for (const loteId of [...guardados.map((g) => g.loteId), ...orden]) {
      if (resta.lte(0)) break;
      if (asignados.has(loteId)) continue;
      tomar(loteId, new D(1));
      resta = resta.minus(1);
    }
  }
  const ultimo = guardados.at(-1)?.loteId ?? orden.at(-1);
  if (resta.gt(0)) {
    if (!ultimo) throw new BadRequestException(`No hay lotes de ${art.codigo} para registrar la salida`);
    tomar(ultimo, resta);
  }
  const lotes = [...asignados].map(([loteId, q]) => ({ loteId, cantidad: q }));
  // E64: un lote guardado dos veces en el renglón se suma antes de comparar
  const porLote = new Map<string, Dec>();
  for (const g of guardados) porLote.set(g.loteId, (porLote.get(g.loteId) ?? cero).plus(g.cantidad));
  const igual = porLote.size === lotes.length && [...porLote].every(([id, q]) => asignados.get(id)?.eq(q));
  let aviso: string | undefined;
  if (guardados.length && !igual) {
    const codigos = new Map((await tx.lote.findMany({ where: { id: { in: lotes.map((l) => l.loteId) } } })).map((l) => [l.id, l.codigo]));
    aviso = `Se cambió el lote de ${art.codigo}: ${lotes.map((l) => `${codigos.get(l.loteId)} × ${l.cantidad.toString()}`).join(', ')}`;
  }
  return { lotes, aviso };
}

/** Texto de los lotes o series de cada renglón para los PDF (spec §1): "Lote L1 (vto. 31/01/2027): 6 · Lote L2: 4" o "Serie S1, S2". */
export async function textoLotes(tx: TxEmpresa, filas: { renglonId: string; loteId: string; cantidad: Dec | number | string }[]): Promise<Map<string, string>> {
  const r = new Map<string, string>();
  if (!filas.length) return r;
  const lotes = new Map((await tx.lote.findMany({ where: { id: { in: [...new Set(filas.map((f) => f.loteId))] } } })).map((l) => [l.id, l]));
  const arts = new Map((await tx.articulo.findMany({ where: { id: { in: [...new Set([...lotes.values()].map((l) => l.articuloId))] } } })).map((a) => [a.id, a]));
  const porRenglon = new Map<string, Map<string, Dec>>();
  for (const f of filas) {
    const m = porRenglon.get(f.renglonId) ?? new Map<string, Dec>();
    m.set(f.loteId, (m.get(f.loteId) ?? cero).plus(new D(f.cantidad).abs()));
    porRenglon.set(f.renglonId, m);
  }
  for (const [renglonId, m] of porRenglon) {
    const ls = [...m.keys()].map((id) => lotes.get(id)!).filter(Boolean);
    if (!ls.length) continue;
    const serie = arts.get(ls[0].articuloId)?.controlLote === 'SERIE';
    r.set(renglonId, serie
      ? `Serie ${ls.map((l) => l.codigo).join(', ')}`
      : ls.map((l) => `Lote ${l.codigo}${l.vencimiento ? ` (vto. ${fechaAR(l.vencimiento)})` : ''}: ${m.get(l.id)!.toString()}`).join(' · '));
  }
  return r;
}

/** Revisión E61: lotes o series guardados de cada renglón de un comprobante de venta (para editar el borrador). */
export async function conLotesGuardados<R extends { id: string }>(tx: TxEmpresa, renglones: R[]): Promise<(R & { lotes: { loteId: string; codigo: string; cantidad: string }[] })[]> {
  const guardados = renglones.length ? await tx.comprobanteVentaRenglonLote.findMany({ where: { renglonId: { in: renglones.map((r) => r.id) } } }) : [];
  const codigos = new Map((guardados.length ? await tx.lote.findMany({ where: { id: { in: guardados.map((g) => g.loteId) } } }) : []).map((l) => [l.id, l.codigo]));
  return renglones.map((r) => ({ ...r, lotes: guardados.filter((g) => g.renglonId === r.id).map((g) => ({ loteId: g.loteId, codigo: codigos.get(g.loteId) ?? '', cantidad: new D(g.cantidad).toString() })) }));
}

export interface FondoLote { loteId: string; codigo: string; vencimiento: Date | null; cantidad: Dec; costoUnitario: Dec }

/**
 * E61b: lo devolvible por lote de una venta (spec §3–§4). El fondo es lo que salió (remito o factura) menos lo que ya volvió
 * por remitos de devolución y por notas de crédito con devolución (emitidas o con número reservado). `sinLote`: lo que salió sin lote.
 */
export async function devolvibles(tx: TxEmpresa, q: { articuloId: string; remitoRenglonIds?: string[]; facturaId?: string; excluirNc?: string }): Promise<{ lotes: FondoLote[]; sinLote: Dec }> {
  const rrIds = q.remitoRenglonIds ?? [];
  const facturaRenglonIds = q.facturaId ? (await tx.comprobanteVentaRenglon.findMany({ where: { comprobanteId: q.facturaId, remitoRenglonId: { not: null } }, select: { remitoRenglonId: true } })).map((x) => x.remitoRenglonId!) : [];
  const remitoRs = [...new Set([...rrIds, ...facturaRenglonIds])];
  const salidas = await tx.movimientoStock.findMany({
    where: { articuloId: q.articuloId, tipo: 'VENTA', OR: [...(remitoRs.length ? [{ origenTipo: 'REMITO', origenRenglonId: { in: remitoRs } }] : []), ...(q.facturaId ? [{ origenTipo: 'VENTA', origenId: q.facturaId }] : [])] },
    orderBy: [{ creadoEn: 'asc' }, { id: 'asc' }],
  });
  const fondo = new Map<string, { cantidad: Dec; importe: Dec }>();
  let sinLote = cero;
  for (const m of salidas) {
    if (!m.loteId) { sinLote = sinLote.plus(new D(m.cantidad).neg()); continue; }
    const f = fondo.get(m.loteId) ?? { cantidad: cero, importe: cero };
    fondo.set(m.loteId, { cantidad: f.cantidad.plus(new D(m.cantidad).neg()), importe: f.importe.plus(new D(m.importe).neg()) });
  }
  const restar = (loteId: string | null, cantidad: Dec) => {
    if (!loteId || !fondo.has(loteId)) return;
    const f = fondo.get(loteId)!;
    fondo.set(loteId, { ...f, cantidad: f.cantidad.minus(cantidad) });
  };
  const costos = new Map([...fondo].map(([id, f]) => [id, f.cantidad.gt(0) ? f.importe.div(f.cantidad).toDecimalPlaces(6) : cero]));
  // Remitos de devolución de los renglones de origen
  if (remitoRs.length) {
    const devRs = await tx.remitoRenglon.findMany({ where: { remitoRenglonOrigenId: { in: remitoRs }, remito: { tipo: 'DEVOLUCION' } }, select: { id: true } });
    const vueltas = devRs.length ? await tx.movimientoStock.findMany({ where: { articuloId: q.articuloId, tipo: 'DEVOLUCION_VENTA', origenTipo: 'REMITO', origenRenglonId: { in: devRs.map((x) => x.id) } } }) : [];
    for (const m of vueltas) restar(m.loteId, new D(m.cantidad));
  }
  // Notas de crédito con devolución de las facturas involucradas
  const facturas = [...new Set([...(q.facturaId ? [q.facturaId] : []), ...(remitoRs.length ? (await tx.comprobanteVentaRenglon.findMany({ where: { remitoRenglonId: { in: remitoRs }, comprobante: { tipo: 'FACTURA' } }, select: { comprobanteId: true } })).map((x) => x.comprobanteId) : [])])];
  if (facturas.length) {
    const ncs = await tx.comprobanteVenta.findMany({ where: { comprobanteAsociadoId: { in: facturas }, tipo: 'NOTA_CREDITO', devuelveMercaderia: true, id: q.excluirNc ? { not: q.excluirNc } : undefined, OR: [{ estado: 'AUTORIZADO' }, { numeroReservado: { not: null } }] }, include: { renglones: { select: { id: true } } } });
    for (const nc of ncs) {
      if (nc.estado === 'AUTORIZADO') {
        const ms = await tx.movimientoStock.findMany({ where: { articuloId: q.articuloId, tipo: 'DEVOLUCION_VENTA', origenTipo: 'VENTA', origenId: nc.id } });
        for (const m of ms) restar(m.loteId, new D(m.cantidad));
      } else {
        const gs = await tx.comprobanteVentaRenglonLote.findMany({ where: { renglonId: { in: nc.renglones.map((r) => r.id) } } });
        for (const g of gs) restar(g.loteId, new D(g.cantidad));
      }
    }
  }
  const lotes = await tx.lote.findMany({ where: { id: { in: [...fondo.keys()] } } });
  return {
    lotes: [...fondo].map(([loteId, f]) => {
      const l = lotes.find((x) => x.id === loteId)!;
      return { loteId, codigo: l.codigo, vencimiento: l.vencimiento, cantidad: D.max(f.cantidad, cero), costoUnitario: costos.get(loteId)! };
    }),
    sinLote,
  };
}

/** E61b: movimientos de entrada de una devolución de venta: los lotes indicados (validados contra lo devolvible) o lo que salió, en orden. */
export async function movimientosDevolucion(tx: TxEmpresa, art: Articulo, base: Movimiento, r: RenglonConLotes, fondo: { lotes: FondoLote[]; sinLote: Dec }, origen: string, tomados: Map<string, Dec> = new Map()): Promise<Movimiento[]> {
  if (!conControl(art)) return [base];
  const cantidad = new D(base.cantidad);
  if (!fondo.lotes.length && fondo.sinLote.gt(0)) throw new BadRequestException(`La salida de ${art.codigo} es anterior al control de lote: regularice con un inventario`);
  const disponible = (l: FondoLote) => l.cantidad.minus(tomados.get(l.loteId) ?? 0);
  let pedidos: { lote: FondoLote; cantidad: Dec }[];
  if (art.controlLote === 'SERIE') {
    let codigos: string[];
    if (!r.series?.length && (r.lotes ?? []).length) {
      // Revisión 61b: series indicadas como lotes de una unidad: una por unidad del renglón
      const ls = r.lotes as LoteSalida[];
      if (ls.some((l) => Number(l.cantidad) !== 1)) throw new BadRequestException('Cada número de serie es una unidad');
      if (!cantidad.eq(ls.length)) throw sumaDistinta(art, new D(ls.length), cantidad);
      const lotes = await tx.lote.findMany({ where: { id: { in: ls.map((l) => l.loteId) }, articuloId: art.id } });
      codigos = ls.map((l) => {
        const lote = lotes.find((x) => x.id === l.loteId);
        if (!lote) throw new BadRequestException(`Lote inexistente para ${art.codigo}`);
        return lote.codigo;
      });
      verificarSeriesUnicas([{ series: codigos }]);
    } else codigos = seriesDe(art, r, cantidad);
    pedidos = codigos.map((s) => {
      const l = fondo.lotes.find((x) => x.codigo === s);
      if (!l) throw new BadRequestException(`El número de serie ${s} de ${art.codigo} no salió en ${origen}`);
      return { lote: l, cantidad: new D(1) };
    });
  } else if (r.lotes?.length) {
    const ls = r.lotes as LoteSalida[];
    const suma = ls.reduce((s, l) => s.plus(l.cantidad), cero);
    if (!suma.eq(cantidad)) throw sumaDistinta(art, suma, cantidad);
    pedidos = [];
    for (const x of ls) {
      const l = fondo.lotes.find((f) => f.loteId === x.loteId);
      if (!l) {
        const lote = await tx.lote.findFirst({ where: { id: x.loteId, articuloId: art.id } });
        if (!lote) throw new BadRequestException(`Lote inexistente para ${art.codigo}`);
        throw new BadRequestException(`El lote ${lote.codigo} de ${art.codigo} no salió en ${origen}`);
      }
      pedidos.push({ lote: l, cantidad: new D(x.cantidad) });
    }
  } else {
    pedidos = [];
    let resta = cantidad;
    for (const l of fondo.lotes) {
      if (resta.lte(0)) break;
      const t = D.min(D.max(disponible(l), cero), resta);
      if (t.gt(0)) pedidos.push({ lote: l, cantidad: t });
      resta = resta.minus(t);
    }
    if (resta.gt(0)) throw new BadRequestException(`No hay lotes suficientes de ${art.codigo} para devolver: se pueden devolver ${cantidad.minus(resta).toString()}`);
  }
  // Tope por lote (acumulado en el comprobante)
  for (const p of pedidos) {
    const disp = disponible(p.lote);
    if (p.cantidad.gt(disp)) throw new BadRequestException(`Del lote ${p.lote.codigo} de ${art.codigo} se pueden devolver ${D.max(disp, cero).toString()}`);
    tomados.set(p.lote.loteId, (tomados.get(p.lote.loteId) ?? cero).plus(p.cantidad));
  }
  return pedidos.map((p) => ({ ...base, cantidad: p.cantidad, costoUnitario: p.lote.costoUnitario, loteId: p.lote.loteId }));
}
