import { hoyEn, ZONA_ARGENTINA } from '@gestion/shared';
import { asignarParaEmitir, conControl, devolvibles, movimientosDevolucion, movimientosSalida, propuesta, verificarDisponibles, verificarSeriesUnicas, type RenglonConLotes } from './lotes/lotes';
import { avisosDisponible } from './reservas';
import { BadRequestException, Injectable } from '@nestjs/common';
import { bloquear } from '../compras/comun';
import { TenantPrisma } from '../prisma/tenant-prisma.service';
import { ConfigComprasService } from '../compras/config/config-compras.service';
import { AsientosService } from '../contabilidad/asientos/asientos.service';
import { D, Dec } from '../contabilidad/consultas/saldos';
import { TxEmpresa } from '../prisma/tenant-prisma.service';
import { SIN_DEPOSITO } from './compras-stock';
import { ConfigStockService } from './config-stock.service';
import { Partida } from './documentos/documentos.service';
import { Movimiento, MotorStock } from './motor';

export const ORIGEN_VENTA = 'VENTA';
export const ORIGEN_COSTO_VENTA = 'COSTO_VENTA';
const cero = new D(0);

interface DatosStockVenta {
  id?: string;
  tipo: 'FACTURA' | 'NOTA_DEBITO' | 'NOTA_CREDITO';
  depositoId: string | null;
  devuelveMercaderia: boolean;
  comprobanteAsociadoId: string | null;
  renglones: { id?: string; articuloId: string | null; cantidad: Dec | number }[];
  /** E53: renglones de pedido que se facturan (sus pedidos no cuentan como reservas de otros). */
  pedidoRenglonIds?: string[];
}

/** Stock de los comprobantes de venta (spec §5). */
@Injectable()
export class VentasStock {
  constructor(
    private readonly tenant: TenantPrisma,
    private readonly motor: MotorStock,
    private readonly config: ConfigStockService,
    private readonly asientos: AsientosService,
    private readonly conceptos: ConfigComprasService,
  ) {}

  /** ¿Este comprobante mueve stock? */
  private mueve(c: Pick<DatosStockVenta, 'tipo' | 'devuelveMercaderia'>) {
    return c.tipo === 'FACTURA' || (c.tipo === 'NOTA_CREDITO' && c.devuelveMercaderia);
  }

  /** Cantidades por artículo que controla stock. */
  private async porArticulo(tx: TxEmpresa, renglones: DatosStockVenta['renglones']) {
    const ids = [...new Set(renglones.map((r) => r.articuloId).filter((x): x is string => !!x))];
    const arts = ids.length ? await tx.articulo.findMany({ where: { id: { in: ids }, controlaStock: true } }) : [];
    const cant = new Map<string, Dec>();
    for (const r of renglones) if (r.articuloId && arts.some((a) => a.id === r.articuloId)) cant.set(r.articuloId, (cant.get(r.articuloId) ?? cero).plus(r.cantidad));
    return { arts: new Map(arts.map((a) => [a.id, a])), cant };
  }

  /** Vendido menos devuelto por artículo en un comprobante, sin contar la NC `excluir`. */
  private async vendido(tx: TxEmpresa, asociadoId: string, excluir?: string) {
    const ventas = await tx.movimientoStock.findMany({ where: { origenTipo: ORIGEN_VENTA, origenId: asociadoId, tipo: 'VENTA', anulaAId: null } });
    const ncs = await tx.comprobanteVenta.findMany({ where: { comprobanteAsociadoId: asociadoId, tipo: 'NOTA_CREDITO', devuelveMercaderia: true, id: excluir ? { not: excluir } : undefined }, include: { renglones: true } });
    const r = new Map<string, { cantidad: Dec; importe: Dec }>();
    for (const m of ventas) {
      const x = r.get(m.articuloId) ?? { cantidad: cero, importe: cero };
      r.set(m.articuloId, { cantidad: x.cantidad.plus(new D(m.cantidad).neg()), importe: x.importe.plus(new D(m.importe).neg()) });
    }
    // Renglones facturados desde remitos: la mercadería salió con el remito, a su costo
    const desdeRemitos = await tx.comprobanteVentaRenglon.findMany({ where: { comprobanteId: asociadoId, remitoRenglonId: { not: null }, articuloId: { not: null } } });
    if (desdeRemitos.length) {
      const salidas = await tx.movimientoStock.findMany({ where: { origenTipo: 'REMITO', tipo: 'VENTA', anulaAId: null, origenRenglonId: { in: desdeRemitos.map((x) => x.remitoRenglonId!) } } });
      for (const ren of desdeRemitos) {
        // E61: la salida del renglón puede ser varios movimientos (uno por lote): costo promedio de todos
        const ms = salidas.filter((x) => x.origenRenglonId === ren.remitoRenglonId);
        if (!ms.length) continue;
        const qs = ms.reduce((t, x) => t.plus(new D(x.cantidad).neg()), cero);
        const costo = qs.gt(0) ? ms.reduce((t, x) => t.plus(new D(x.importe).neg()), cero).div(qs) : new D(ms[0].costoUnitario);
        const x = r.get(ren.articuloId!) ?? { cantidad: cero, importe: cero };
        r.set(ren.articuloId!, { cantidad: x.cantidad.plus(ren.cantidad), importe: x.importe.plus(new D(ren.cantidad).times(costo)) });
      }
    }
    const devuelto = new Map<string, Dec>();
    for (const nc of ncs) for (const ren of nc.renglones) if (ren.articuloId) devuelto.set(ren.articuloId, (devuelto.get(ren.articuloId) ?? cero).plus(ren.cantidad));
    // E54: lo devuelto con remitos de devolución que corresponde a este comprobante: lo acreditado con NC asociadas a él
    // y lo que queda a acreditar, imputado una sola vez entre las facturas del renglón (de la más reciente a la más antigua)
    const rrIds = [...new Set(desdeRemitos.map((x) => x.remitoRenglonId!))];
    if (rrIds.length) {
      const devs = await tx.remitoRenglon.findMany({ where: { remitoRenglonOrigenId: { in: rrIds }, remito: { estado: 'CONFIRMADO', tipo: 'DEVOLUCION' } } });
      const acreditados = await tx.comprobanteVentaRenglon.findMany({
        where: { devolucionRenglonId: { in: devs.map((x) => x.id) }, comprobante: { tipo: 'NOTA_CREDITO', OR: [{ estado: 'AUTORIZADO' }, { numeroReservado: { not: null } }] } },
        include: { comprobante: { select: { comprobanteAsociadoId: true } } },
      });
      const facturas = await tx.comprobanteVentaRenglon.findMany({
        where: { remitoRenglonId: { in: rrIds }, OR: [{ comprobanteId: asociadoId }, { comprobante: { tipo: 'FACTURA', estado: 'AUTORIZADO' } }] },
        include: { comprobante: { select: { fecha: true, numero: true } } },
      });
      for (const rr of rrIds) {
        const devsR = devs.filter((x) => x.remitoRenglonOrigenId === rr);
        if (!devsR.length) continue;
        const acrR = acreditados.filter((a) => devsR.some((x) => x.id === a.devolucionRenglonId));
        const acreditadoA = (f: string) => acrR.filter((a) => a.comprobante.comprobanteAsociadoId === f).reduce((s, a) => s.plus(a.cantidad), cero);
        let sinAcreditar = D.max(devsR.reduce((s, x) => s.plus(x.cantidadAAcreditar), cero).minus(acrR.reduce((s, a) => s.plus(a.cantidad), cero)), 0);
        const porFactura = new Map<string, { cantidad: Dec; fecha: Date; numero: number }>();
        for (const f of facturas.filter((x) => x.remitoRenglonId === rr)) {
          const y = porFactura.get(f.comprobanteId);
          porFactura.set(f.comprobanteId, { cantidad: (y?.cantidad ?? cero).plus(f.cantidad), fecha: f.comprobante.fecha, numero: f.comprobante.numero ?? 0 });
        }
        const orden = [...porFactura.entries()].sort((a, b) => b[1].fecha.getTime() - a[1].fecha.getTime() || b[1].numero - a[1].numero);
        let propio = cero;
        for (const [f, x] of orden) {
          const acr = acreditadoA(f);
          const toma = D.min(sinAcreditar, D.max(x.cantidad.minus(acr), 0));
          sinAcreditar = sinAcreditar.minus(toma);
          if (f === asociadoId) propio = D.min(acr.plus(toma), x.cantidad);
        }
        const art = desdeRemitos.find((x) => x.remitoRenglonId === rr)!.articuloId!;
        if (propio.gt(0)) devuelto.set(art, (devuelto.get(art) ?? cero).plus(propio));
      }
    }
    return { vendido: r, devuelto };
  }

  /** Control al crear o modificar: devuelve advertencias (con AVISAR) o lanza. */
  async controlar(tx: TxEmpresa, c: DatosStockVenta): Promise<string[]> {
    if (c.devuelveMercaderia && c.tipo !== 'NOTA_CREDITO') throw new BadRequestException('Solo las notas de crédito devuelven mercadería');
    if (!this.mueve(c)) return [];
    const { arts, cant } = await this.porArticulo(tx, c.renglones);
    if (!cant.size) return [];
    if (!c.depositoId) throw new BadRequestException(SIN_DEPOSITO);
    if (!(await tx.deposito.findUnique({ where: { id: c.depositoId } }))) throw new BadRequestException('Depósito inexistente');
    if (c.tipo === 'NOTA_CREDITO') {
      await this.limiteDevolucion(tx, c, arts, cant);
      return [];
    }
    const dep = await tx.deposito.findUnique({ where: { id: c.depositoId } });
    if (!dep) throw new BadRequestException('Depósito inexistente');
    const modo = await this.config.modo(tx);
    const avisos: string[] = [];
    for (const [articuloId, q] of cant) {
      const saldo = new D((await tx.saldoStock.findFirst({ where: { articuloId, depositoId: c.depositoId } }))?.cantidad ?? 0);
      if (saldo.lt(q)) {
        const msj = `Stock insuficiente de ${arts.get(articuloId)!.codigo} en ${dep.nombre}: hay ${saldo.toString()}, se piden ${q.toString()}`;
        if (modo === 'BLOQUEAR') throw new BadRequestException(msj);
        avisos.push(msj);
      }
    }
    // E53: lo reservado por otros pedidos (solo aviso; si el stock solo ya no alcanza, ya avisó el control de stock)
    const excluir = c.pedidoRenglonIds?.length ? [...new Set((await tx.pedidoVentaRenglon.findMany({ where: { id: { in: c.pedidoRenglonIds } }, select: { pedidoId: true } })).map((x) => x.pedidoId))] : [];
    avisos.push(...(await avisosDisponible(tx, { depositoId: c.depositoId, cantidades: cant as Map<string, Dec>, excluirPedidoIds: excluir, cola: (q) => `se entregan ${q.toString()}`, soloSiAlcanzaElStock: true })));
    return avisos;
  }

  private async limiteDevolucion(tx: TxEmpresa, c: DatosStockVenta, arts: Map<string, { codigo: string }>, cant: Map<string, Dec>) {
    if (!c.comprobanteAsociadoId) return;
    const { vendido, devuelto } = await this.vendido(tx, c.comprobanteAsociadoId, c.id);
    for (const [articuloId, q] of cant) {
      const disponible = (vendido.get(articuloId)?.cantidad ?? cero).minus(devuelto.get(articuloId) ?? cero);
      if (q.gt(disponible)) throw new BadRequestException(`No se puede devolver más de lo vendido de ${arts.get(articuloId)!.codigo}`);
    }
  }

  /**
   * Antes de pedir el CAE: todo lo que podría impedir registrar el stock después de que ARCA autorice
   * (depósito, conceptos contables, stock con BLOQUEAR, límite de devolución). Lanza si algo falla.
   */
  async prevalidar(tx: TxEmpresa, c: DatosStockVenta): Promise<void> {
    if (!this.mueve(c)) return;
    const { cant } = await this.porArticulo(tx, c.renglones);
    if (!cant.size) return;
    if (c.depositoId && !(await tx.deposito.findUnique({ where: { id: c.depositoId } }))) throw new BadRequestException('Depósito inexistente');
    await Promise.all([this.conceptos.cuenta(tx, 'MERCADERIAS'), this.conceptos.cuenta(tx, 'COSTO_MERCADERIAS_VENDIDAS')]);
    await this.controlar(tx, c);
    // E61b: la NC con devolución revalida sus lotes contra lo que salió en la factura
    if (c.tipo === 'NOTA_CREDITO' && c.devuelveMercaderia && c.comprobanteAsociadoId && c.depositoId && c.id)
      await this.devolucionNc(tx, { id: c.id, comprobanteAsociadoId: c.comprobanteAsociadoId, depositoId: c.depositoId, fecha: new Date() }, c.renglones, true);
    // E61: que haya lotes para todo lo que sale (los guardados, o los que se tomarán en su lugar al emitir)
    if (c.tipo === 'FACTURA' && c.depositoId) {
      const { arts } = await this.porArticulo(tx, c.renglones);
      const vencidos = (await this.config.modoVencidos(tx)) === 'AVISAR';
      const porArt = new Map<string, Dec>();
      for (const r of c.renglones) if (r.articuloId && arts.get(r.articuloId) && conControl(arts.get(r.articuloId)!)) porArt.set(r.articuloId, (porArt.get(r.articuloId) ?? cero).plus(r.cantidad));
      const fecha = new Date(`${hoyEn(ZONA_ARGENTINA)}T00:00:00Z`);
      for (const [articuloId, q] of porArt) {
        const p = await propuesta(tx, { articuloId, depositoId: c.depositoId, cantidad: q, fecha, incluirVencidos: vencidos });
        if (new D(p.faltante).gt(0)) {
          const dep = await tx.deposito.findUniqueOrThrow({ where: { id: c.depositoId } });
          throw new BadRequestException(`No hay lotes suficientes de ${arts.get(articuloId)!.codigo} en ${dep.nombre}: hay ${p.hay.toString()}, se piden ${q.toString()}`);
        }
      }
    }
  }

  /**
   * E61b: movimientos de entrada por lote de una NC con devolución: los lotes indicados en `renglones` (o, sin indicar,
   * los guardados; o lo que salió en la factura). Solo los renglones de artículos con lote o serie.
   */
  private async devolucionNc(tx: TxEmpresa, c: { id: string; comprobanteAsociadoId: string; depositoId: string; fecha: Date }, renglones: { id?: string; articuloId: string | null; cantidad: Dec | number; lotes?: RenglonConLotes['lotes']; series?: RenglonConLotes['series'] }[], usarGuardados = false): Promise<Movimiento[]> {
    const { arts } = await this.porArticulo(tx, renglones);
    const conLote = renglones.filter((r) => r.articuloId && arts.get(r.articuloId) && conControl(arts.get(r.articuloId)!));
    if (!conLote.length) return [];
    const f = await tx.comprobanteVenta.findUniqueOrThrow({ where: { id: c.comprobanteAsociadoId } });
    const origen = `la factura ${f.letra} ${String(f.puntoVenta).padStart(4, '0')}-${String(f.numero ?? 0).padStart(8, '0')}`;
    const fondos = new Map<string, Awaited<ReturnType<typeof devolvibles>>>();
    const tomados = new Map<string, Dec>();
    const movs: Movimiento[] = [];
    for (const r of conLote) {
      const art = arts.get(r.articuloId!)!;
      if (!fondos.has(art.id)) fondos.set(art.id, await devolvibles(tx, { articuloId: art.id, facturaId: f.id, excluirNc: c.id }));
      let datos: RenglonConLotes = { lotes: r.lotes, series: r.series };
      if (usarGuardados && r.id) {
        const gs = await tx.comprobanteVentaRenglonLote.findMany({ where: { renglonId: r.id } });
        if (gs.length) datos = { lotes: gs.map((g) => ({ loteId: g.loteId, cantidad: Number(g.cantidad) })) };
      }
      const base: Movimiento = { fecha: c.fecha, articuloId: art.id, depositoId: c.depositoId, cantidad: new D(r.cantidad), tipo: 'DEVOLUCION_VENTA', origenTipo: ORIGEN_VENTA, origenId: c.id, origenRenglonId: r.id ?? null, forzar: true };
      movs.push(...(await movimientosDevolucion(tx, art, base, datos, fondos.get(art.id)!, origen, tomados)));
    }
    return movs;
  }

  /** E61: al guardar una factura que mueve stock, guarda los lotes o series de cada renglón (los indicados o la propuesta FEFO). */
  async guardarLotes(tx: TxEmpresa, c: { id: string; tipo: string; depositoId: string | null; fecha: Date; devuelveMercaderia?: boolean; comprobanteAsociadoId?: string | null }, renglones: { id: string; articuloId: string | null; cantidad: Dec; remitoRenglonId: string | null; devolucionRenglonId: string | null; lotes?: RenglonConLotes['lotes']; series?: RenglonConLotes['series'] }[]) {
    // E61b: nota de crédito con devolución: los lotes que vuelven (validados contra lo que salió en la factura)
    if (c.tipo === 'NOTA_CREDITO' && c.devuelveMercaderia && c.comprobanteAsociadoId && c.depositoId) {
      const propios = renglones.filter((r) => r.articuloId && !r.devolucionRenglonId);
      verificarSeriesUnicas(propios);
      for (const m of await this.devolucionNc(tx, { id: c.id, comprobanteAsociadoId: c.comprobanteAsociadoId, depositoId: c.depositoId, fecha: c.fecha }, propios))
        await tx.comprobanteVentaRenglonLote.create({ data: { empresaId: this.tenant.empresaId, renglonId: m.origenRenglonId!, loteId: m.loteId!, cantidad: new D(m.cantidad) } });
      return;
    }
    if (c.tipo !== 'FACTURA' || !c.depositoId) return;
    const propios = renglones.filter((r) => r.articuloId && !r.remitoRenglonId && !r.devolucionRenglonId);
    const { arts } = await this.porArticulo(tx, propios);
    const conLote = propios.filter((r) => arts.get(r.articuloId!) && conControl(arts.get(r.articuloId!)!));
    if (!conLote.length) return;
    verificarSeriesUnicas(conLote);
    const empresaId = this.tenant.empresaId;
    const vencidos = (await this.config.modoVencidos(tx)) === 'AVISAR';
    const pedidos = new Map<string, Dec>();
    const tomados = new Map<string, Dec>();
    for (const r of conLote) {
      const art = arts.get(r.articuloId!)!;
      const base: Movimiento = { fecha: c.fecha, articuloId: art.id, depositoId: c.depositoId, cantidad: new D(r.cantidad).neg(), tipo: 'VENTA', origenTipo: ORIGEN_VENTA, origenId: c.id, origenRenglonId: r.id };
      for (const m of await movimientosSalida(tx, empresaId, art, base, r, vencidos, tomados)) {
        await tx.comprobanteVentaRenglonLote.create({ data: { empresaId, renglonId: r.id, loteId: m.loteId!, cantidad: new D(m.cantidad).neg() } });
        pedidos.set(m.loteId!, (pedidos.get(m.loteId!) ?? cero).plus(new D(m.cantidad).neg()));
      }
    }
    await verificarDisponibles(tx, c.depositoId, c.fecha, pedidos, !vencidos);
  }

  /** Bloquea los artículos con stock del comprobante (antes de generar asientos: mismo orden que compras y documentos). */
  async bloquearArticulos(tx: TxEmpresa, renglones: DatosStockVenta['renglones']) {
    const { arts } = await this.porArticulo(tx, renglones);
    if (arts.size) await bloquear(tx, 'Articulo', this.tenant.empresaId, [...arts.keys()]);
  }

  /** Al emitir (ya autorizado por ARCA): salidas (factura) o devoluciones (NC) y asiento de costo. Nunca bloquea: avisa. */
  async alEmitir(tx: TxEmpresa, c: DatosStockVenta & { id: string }, fecha: Date, descripcion: string): Promise<string[]> {
    if (!this.mueve(c)) return [];
    const { arts, cant } = await this.porArticulo(tx, c.renglones);
    if (!cant.size) return [];
    if (!c.depositoId) throw new BadRequestException(SIN_DEPOSITO);
    const base = { fecha, origenTipo: ORIGEN_VENTA, origenId: c.id, forzar: true };
    const renglones = c.renglones.filter((r) => r.articuloId && cant.has(r.articuloId));
    let res;
    let extras: string[] = [];
    if (c.tipo === 'FACTURA') {
      const movs: Movimiento[] = [];
      const avisos: string[] = [];
      const saldos = new Map<string, Map<string, Dec>>();
      for (const r of renglones) {
        const art = arts.get(r.articuloId!)!;
        const m: Movimiento = { ...base, articuloId: r.articuloId!, depositoId: c.depositoId, cantidad: new D(r.cantidad).neg(), tipo: 'VENTA', origenRenglonId: r.id };
        if (!conControl(art)) { movs.push(m); continue; }
        // E61: los lotes guardados; si ya no alcanzan, otros con aviso (la factura ya está autorizada)
        const r2 = await asignarParaEmitir(tx, art, c.depositoId, fecha, r.id!, new D(r.cantidad), saldos);
        if (r2.aviso) avisos.push(r2.aviso);
        movs.push(...r2.lotes.map((l) => ({ ...m, cantidad: l.cantidad.neg(), loteId: l.loteId })));
      }
      res = await this.motor.moverVarios(tx, movs);
      extras = avisos;
    } else {
      void arts; // el límite de devolución se controló antes de pedir el CAE
      const { vendido } = c.comprobanteAsociadoId ? await this.vendido(tx, c.comprobanteAsociadoId, c.id) : { vendido: new Map() };
      // E61b: los renglones con lote o serie entran a sus lotes (los guardados) al costo de salida de cada uno
      const conLote = c.comprobanteAsociadoId ? await this.devolucionNc(tx, { id: c.id, comprobanteAsociadoId: c.comprobanteAsociadoId, depositoId: c.depositoId, fecha }, renglones, true) : [];
      const conLoteIds = new Set(conLote.map((m) => m.origenRenglonId));
      res = await this.motor.moverVarios(tx, [...renglones.filter((r) => !conLoteIds.has(r.id!)).map((r) => {
        const v = vendido.get(r.articuloId!) as { cantidad: Dec; importe: Dec } | undefined;
        const costoUnitario = v && v.cantidad.gt(0) ? v.importe.div(v.cantidad).toDecimalPlaces(6) : undefined;
        return { ...base, articuloId: r.articuloId!, depositoId: c.depositoId, cantidad: new D(r.cantidad), costoUnitario, tipo: 'DEVOLUCION_VENTA' as const, origenRenglonId: r.id };
      }), ...conLote.map((m) => ({ ...m, fecha }))]);
    }
    const [merc, cmv] = await Promise.all([this.conceptos.cuenta(tx, 'MERCADERIAS'), this.conceptos.cuenta(tx, 'COSTO_MERCADERIAS_VENDIDAS')]);
    const p = new Partida();
    for (const r of res) {
      p.agregar(merc, r.importe.plus(r.regularizacion));
      p.agregar(cmv, r.importe.plus(r.regularizacion).neg());
    }
    const rs = p.renglones();
    if (rs.length) await this.asientos.generar(tx, { fecha, descripcion: `Costo de ventas - ${descripcion}`, origenTipo: ORIGEN_COSTO_VENTA, origenId: c.id, renglones: rs });
    return [...extras, ...res.map((r) => r.advertencia).filter((x): x is string => !!x)];
  }
}
