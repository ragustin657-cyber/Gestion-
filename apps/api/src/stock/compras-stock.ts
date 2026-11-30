import { BadRequestException, Injectable } from '@nestjs/common';
import type { Articulo } from '@prisma/client';
import { bloquear } from '../compras/comun';
import { ConfigComprasService } from '../compras/config/config-compras.service';
import { AsientosService } from '../contabilidad/asientos/asientos.service';
import { D, Dec } from '../contabilidad/consultas/saldos';
import { TenantPrisma, TxEmpresa } from '../prisma/tenant-prisma.service';
import { contabilizarRegularizacion, Partida, revertirOrigen } from './documentos/documentos.service';
import { Movimiento, MotorStock, Resultado } from './motor';
import { conControl, movimientosEntrada, movimientosSalida, propuesta, type RenglonConLotes } from './lotes/lotes';

export const ORIGEN_RECEPCION = 'RECEPCION';
export const ORIGEN_COMPRA = 'COMPRA';
export const ORIGEN_STOCK_COMPRA = 'STOCK_COMPRA';
export const SIN_DEPOSITO = 'Indique el depósito: hay artículos que controlan stock';
const cero = new D(0);

/** E60: valor de salida de las primeras q unidades de un renglón de devolución al proveedor (la última parte toma el resto exacto). */
export function valorSalida(r: { cantidad: Dec; costoUnitario: Dec | null; importe: Dec | null }, q: Dec): Dec {
  if (q.gte(r.cantidad)) return new D(r.importe ?? 0);
  return q.times(r.costoUnitario ?? 0).toDecimalPlaces(2);
}

type LotesRenglon = Pick<RenglonConLotes, 'lotes' | 'series'>;
interface RenglonIr extends LotesRenglon { id: string; cantidad: Dec; ordenCompraRenglon: { articuloId: string | null; precioUnitario: Dec; bonificacionPct: Dec; ordenCompra: { cotizacion: Dec } } }
interface RenglonFactura { id: string; orden: number; origen: string; articuloId: string | null; cantidad: Dec; importe: Dec; informeRecepcionRenglonId: string | null; remitoRenglonId?: string | null; lotes?: LotesRenglon['lotes']; series?: LotesRenglon['series'] }

/** Stock de recepciones y facturas de compra (spec §4). */
@Injectable()
export class ComprasStock {
  constructor(
    private readonly tenant: TenantPrisma,
    private readonly motor: MotorStock,
    private readonly asientos: AsientosService,
    private readonly conceptos: ConfigComprasService,
  ) {}

  /** Bloquea los artículos que controlan stock antes de generar asientos (orden de bloqueo: artículos, luego período y numeración). */
  async bloquearArticulos(tx: TxEmpresa, ids: (string | null | undefined)[]) {
    const stock = await this.conStock(tx, ids);
    if (stock.size) await bloquear(tx, 'Articulo', this.tenant.empresaId, [...stock.keys()]);
  }

  /** ¿La recepción de este renglón movió stock? (no, si se recibió antes de que el artículo controlara stock) */
  async recepcionConStock(tx: TxEmpresa, informeRecepcionRenglonId: string): Promise<boolean> {
    return !!(await tx.movimientoStock.count({ where: { origenTipo: ORIGEN_RECEPCION, origenRenglonId: informeRecepcionRenglonId, anulaAId: null } }));
  }

  /** Artículos que controlan stock, por id. */
  async conStock(tx: TxEmpresa, ids: (string | null | undefined)[]): Promise<Map<string, Articulo>> {
    const lista = ids.filter((x): x is string => !!x);
    if (!lista.length) return new Map();
    return new Map((await tx.articulo.findMany({ where: { id: { in: lista }, controlaStock: true } })).map((a) => [a.id, a]));
  }

  /** Recepción: entrada al precio de la OC y asiento Mercaderías / Mercadería recibida a facturar. Devuelve el asiento. */
  async alRecibir(tx: TxEmpresa, ir: { id: string; numero: number; fecha: Date; depositoId: string | null; proveedor: string; renglones: RenglonIr[] }): Promise<string | null> {
    const stock = await this.conStock(tx, ir.renglones.map((r) => r.ordenCompraRenglon.articuloId));
    const renglones = ir.renglones.filter((r) => r.ordenCompraRenglon.articuloId && stock.has(r.ordenCompraRenglon.articuloId));
    if (!renglones.length) return null;
    if (!ir.depositoId) throw new BadRequestException(SIN_DEPOSITO);
    // E61: un movimiento por lote o serie
    const res = await this.motor.moverVarios(tx, renglones.flatMap((r) => {
      const oc = r.ordenCompraRenglon;
      const costo = new D(oc.precioUnitario).times(new D(1).minus(new D(oc.bonificacionPct).div(100))).times(oc.ordenCompra.cotizacion).toDecimalPlaces(6);
      const base: Movimiento = { fecha: ir.fecha, articuloId: oc.articuloId!, depositoId: ir.depositoId, cantidad: new D(r.cantidad), costoUnitario: costo, tipo: 'RECEPCION', origenTipo: ORIGEN_RECEPCION, origenId: ir.id, origenRenglonId: r.id };
      return movimientosEntrada(stock.get(oc.articuloId!)!, base, r);
    }));
    const p = new Partida();
    const [merc, aFacturar] = await Promise.all([this.conceptos.cuenta(tx, 'MERCADERIAS'), this.conceptos.cuenta(tx, 'MERCADERIA_A_FACTURAR')]);
    for (const r of res) {
      p.agregar(merc, r.importe);
      p.agregar(aFacturar, r.importe.neg());
    }
    await this.regularizar(tx, p, res, merc);
    return (await this.asientos.generar(tx, { fecha: ir.fecha, descripcion: `Recepción N° ${ir.numero} - ${ir.proveedor}`, origenTipo: ORIGEN_RECEPCION, origenId: ir.id, renglones: p.renglones() })).id;
  }

  /** Anulación de la recepción: salida al costo de entrada y contraasiento. */
  async alAnularRecepcion(tx: TxEmpresa, ir: { id: string; asientoId: string | null }, fecha: Date, motivo: string): Promise<string | null> {
    const res = await revertirOrigen(tx, this.motor, ORIGEN_RECEPCION, ir.id, fecha);
    const contra = ir.asientoId ? (await this.asientos.contraasiento(tx, ir.asientoId, fecha, `Anulación: ${motivo}`)).id : null;
    await contabilizarRegularizacion(tx, this.asientos, this.conceptos, res, { fecha, descripcion: 'Regularización de stock - anulación de recepción', origenTipo: ORIGEN_RECEPCION, origenId: ir.id });
    return contra;
  }

  /** Cuenta del renglón de factura para un artículo que controla stock. */
  async cuentaRenglon(tx: TxEmpresa, origen: string): Promise<string> {
    return this.conceptos.cuenta(tx, origen === 'RECEPCION' ? 'MERCADERIA_A_FACTURAR' : 'MERCADERIAS');
  }

  /** Reparte una diferencia de costo entre el stock que queda y el costo de lo vendido. */
  async repartir(tx: TxEmpresa, articuloId: string, cantidad: Dec, diferencia: Dec): Promise<{ aStock: Dec; aCosto: Dec }> {
    await bloquear(tx, 'Articulo', this.tenant.empresaId, [articuloId]);
    const a = await tx.articulo.findUniqueOrThrow({ where: { id: articuloId } });
    const stock = D.max(new D(a.stockCantidad), cero);
    let aStock = diferencia.times(D.min(stock, cantidad)).div(cantidad).toDecimalPlaces(2);
    // Una baja de costo no puede dejar el valor negativo: lo que exceda va al costo de lo vendido
    const valor = new D(a.stockValor);
    if (aStock.lt(0) && valor.plus(aStock).lt(0)) aStock = D.min(valor, cero).eq(0) ? valor.neg() : cero;
    return { aStock, aCosto: diferencia.minus(aStock) };
  }

  /**
   * Factura, NC o ND de compra ya registrada: mueve stock y genera el asiento STOCK_COMPRA si hace falta. Devuelve los avisos
   * de stock insuficiente (E60: la casilla Devuelve mercadería no bloquea).
   */
  async alFacturar(tx: TxEmpresa, c: { id: string; tipo: string; fecha: Date; depositoId: string | null; cotizacion: Dec; descripcion: string; renglones: RenglonFactura[]; pesos?: Map<number, Dec>; devuelveMercaderia?: boolean }): Promise<string[]> {
    const stock = await this.conStock(tx, c.renglones.map((r) => r.articuloId));
    // E60: los renglones de devolución al proveedor siempre cancelan la cuenta de tránsito (aunque el artículo ya no controle stock)
    const renglones = c.renglones.filter((r) => r.origen === 'DEVOLUCION' || (r.articuloId && stock.has(r.articuloId))).sort((a, b) => (a.articuloId ?? '').localeCompare(b.articuloId ?? ''));
    if (!renglones.length) return [];
    const [merc, aFacturar, cmv] = await Promise.all(['MERCADERIAS', 'MERCADERIA_A_FACTURAR', 'COSTO_MERCADERIAS_VENDIDAS'].map((x) => this.conceptos.cuenta(tx, x as 'MERCADERIAS')));
    const p = new Partida();
    const avisos: string[] = [];
    const tomados = new Map<string, Dec>();
    const esNotaCD = c.tipo === 'NOTA_CREDITO' || c.tipo === 'NOTA_DEBITO';
    const base = { fecha: c.fecha, origenTipo: ORIGEN_COMPRA, origenId: c.id };
    // Devoluciones: lo acreditado antes de esta nota (la nota ya sumó sus cantidades)
    const devoluciones = await tx.remitoRenglon.findMany({ where: { id: { in: renglones.map((r) => r.remitoRenglonId).filter((x): x is string => !!x) } } });
    const acreditadoAntes = new Map(devoluciones.map((x) => [x.id, renglones.filter((r) => r.remitoRenglonId === x.id).reduce((s, r) => s.minus(r.cantidad), new D(x.cantidadAcreditada))]));
    for (const r of renglones) {
      // El importe en pesos es el del asiento de la factura (el redondeo en moneda extranjera ya repartido)
      const pesos = c.pesos?.get(r.orden) ?? new D(r.importe).times(c.cotizacion).toDecimalPlaces(2);
      const cantidad = new D(r.cantidad);
      if (r.origen === 'DEVOLUCION') {
        // La nota acreditó `pesos` contra la cuenta de tránsito, que tenía el costo de salida: se deja en cero y la diferencia se reparte
        const dev = devoluciones.find((x) => x.id === r.remitoRenglonId)!;
        const antes = acreditadoAntes.get(dev.id)!;
        acreditadoAntes.set(dev.id, antes.plus(cantidad));
        const salida = valorSalida(dev, antes.plus(cantidad)).minus(valorSalida(dev, antes));
        const d = salida.minus(pesos);
        if (d.isZero()) continue;
        const transito = await this.conceptos.cuenta(tx, 'MERCADERIA_A_ACREDITAR');
        const { aStock, aCosto } = r.articuloId && stock.has(r.articuloId) ? await this.repartir(tx, r.articuloId, cantidad, d) : { aStock: cero, aCosto: d };
        if (!aStock.isZero()) await this.regularizar(tx, p, [await this.motor.mover(tx, { ...base, articuloId: r.articuloId!, depositoId: null, cantidad: cero, importe: aStock, tipo: 'AJUSTE_COSTO', origenRenglonId: r.id })], merc);
        p.agregar(transito, d.neg());
        p.agregar(merc, aStock);
        p.agregar(cmv, aCosto);
        continue;
      }
      if (c.devuelveMercaderia && c.tipo === 'NOTA_CREDITO') {
        // E60: sale al costo promedio; el renglón ya acreditó `pesos` a Mercaderías: la diferencia con el costo de salida se reparte
        // E61b: con lote o serie, un movimiento por lote (nunca bloquea: con forzar el lote puede quedar negativo)
        const resultados = await this.motor.moverVarios(tx, await this.salidasCasilla(tx, stock.get(r.articuloId!)!, { ...base, articuloId: r.articuloId!, depositoId: c.depositoId, cantidad: cantidad.neg(), tipo: 'DEVOLUCION_COMPRA', origenRenglonId: r.id, forzar: true }, r, tomados));
        for (const x of resultados) if (x.advertencia) avisos.push(x.advertencia);
        await this.regularizar(tx, p, resultados, merc);
        const salida = resultados.reduce((s, x) => s.plus(x.importe), cero).neg();
        const d = salida.minus(pesos);
        const { aStock, aCosto } = d.isZero() ? { aStock: cero, aCosto: cero } : await this.repartir(tx, r.articuloId!, cantidad, d);
        if (!aStock.isZero()) await this.regularizar(tx, p, [await this.motor.mover(tx, { ...base, articuloId: r.articuloId!, depositoId: null, cantidad: cero, importe: aStock, tipo: 'AJUSTE_COSTO', origenRenglonId: r.id })], merc);
        p.agregar(merc, pesos.minus(salida).plus(aStock));
        p.agregar(cmv, aCosto);
        continue;
      }
      // E61: lo recibido en el renglón suma todos sus movimientos (uno por lote)
      const recibidos = r.origen === 'RECEPCION'
        ? await tx.movimientoStock.findMany({ where: { origenTipo: ORIGEN_RECEPCION, origenRenglonId: r.informeRecepcionRenglonId, anulaAId: null } })
        : [];
      const recibido = recibidos.length
        ? { cantidad: recibidos.reduce((s, m) => s.plus(m.cantidad), cero), importe: recibidos.reduce((s, m) => s.plus(m.importe), cero), costoUnitario: recibidos[0].costoUnitario }
        : null;
      if (r.origen === 'RECEPCION' && recibido) {
        // Valor recibido de esta parte: diferencia entre lo facturado acumulado y lo anterior; la última parte toma el resto exacto
        const ir = await tx.informeRecepcionRenglon.findUniqueOrThrow({ where: { id: r.informeRecepcionRenglonId! } });
        const despues = new D(ir.cantidadFacturada);
        const antes = despues.minus(cantidad);
        const cu = new D(recibido.costoUnitario);
        // Valor acumulado de q unidades facturadas: hasta lo recibido, el importe exacto de la recepción; lo facturado de más, a su costo
        const rec = new D(recibido.cantidad);
        const acumulado = (q: Dec) => (q.gte(rec) ? new D(recibido.importe).plus(q.minus(rec).times(cu).toDecimalPlaces(2)) : q.times(cu).toDecimalPlaces(2));
        const valorRecibido = acumulado(despues).minus(acumulado(antes));
        const d = pesos.minus(valorRecibido);
        if (d.isZero()) continue;
        const { aStock, aCosto } = await this.repartir(tx, r.articuloId!, cantidad, d);
        if (!aStock.isZero()) await this.regularizar(tx, p, [await this.motor.mover(tx, { ...base, articuloId: r.articuloId!, depositoId: null, cantidad: cero, importe: aStock, tipo: 'AJUSTE_COSTO', origenRenglonId: r.id })], merc);
        p.agregar(merc, aStock);
        p.agregar(cmv, aCosto);
        p.agregar(aFacturar, d.neg());
      } else if (esNotaCD) {
        const d = c.tipo === 'NOTA_CREDITO' ? pesos.neg() : pesos;
        const { aStock, aCosto } = await this.repartir(tx, r.articuloId!, cantidad, d);
        if (!aStock.isZero()) await this.regularizar(tx, p, [await this.motor.mover(tx, { ...base, articuloId: r.articuloId!, depositoId: null, cantidad: cero, importe: aStock, tipo: 'AJUSTE_COSTO', origenRenglonId: r.id })], merc);
        // El renglón de la NC/ND ya va a Mercaderías: la parte que corresponde a lo vendido pasa al costo
        p.agregar(cmv, aCosto);
        p.agregar(merc, aCosto.neg());
      } else {
        // Compra directa, o recepción hecha antes de que el artículo controlara stock: entra al depósito de la recepción o de la factura
        const ir = r.origen === 'RECEPCION' && r.informeRecepcionRenglonId
          ? await tx.informeRecepcionRenglon.findUnique({ where: { id: r.informeRecepcionRenglonId }, include: { informeRecepcion: true } })
          : null;
        const depositoId = ir?.informeRecepcion.depositoId ?? c.depositoId;
        if (!depositoId) throw new BadRequestException(SIN_DEPOSITO);
        const mov: Movimiento = { ...base, articuloId: r.articuloId!, depositoId, cantidad, costoUnitario: pesos.div(cantidad).toDecimalPlaces(6), importe: pesos, tipo: 'COMPRA', origenRenglonId: r.id };
        const res = await this.motor.moverVarios(tx, movimientosEntrada(stock.get(r.articuloId!)!, mov, r));
        await this.regularizar(tx, p, res, merc);
      }
    }
    const rs = p.renglones();
    if (rs.length) await this.asientos.generar(tx, { fecha: c.fecha, descripcion: `Costo de mercaderías - ${c.descripcion}`, origenTipo: ORIGEN_STOCK_COMPRA, origenId: c.id, renglones: rs });
    return avisos;
  }

  /**
   * E61b: salidas de la casilla Devuelve mercadería: los lotes o series indicados, o la propuesta (vencidos incluidos);
   * si la propuesta no alcanza, lo que falta sale del último lote (queda negativo y avisa el motor).
   */
  private async salidasCasilla(tx: TxEmpresa, art: Articulo, base: Movimiento, r: LotesRenglon, tomados: Map<string, Dec>): Promise<Movimiento[]> {
    if (!conControl(art)) return [base];
    if (art.controlLote === 'SERIE' || r.lotes?.length) return movimientosSalida(tx, this.tenant.empresaId, art, base, { lotes: (r.lotes ?? []).map((l) => ({ loteId: (l as { loteId?: string }).loteId!, cantidad: l.cantidad })), series: r.series }, true, tomados);
    const cantidad = new D(base.cantidad).neg();
    const p = await propuesta(tx, { articuloId: art.id, depositoId: base.depositoId!, cantidad, fecha: base.fecha, incluirVencidos: true, tomados });
    const lotes = p.lotes.map((l) => ({ loteId: l.loteId, cantidad: new D(l.cantidad) }));
    const faltante = new D(p.faltante);
    if (faltante.gt(0)) {
      const ultimo = lotes.at(-1)?.loteId ?? p.disponibles.at(-1)?.loteId ?? (await tx.lote.findFirst({ where: { articuloId: art.id }, orderBy: { creadoEn: 'desc' } }))?.id;
      if (!ultimo) throw new BadRequestException(`No hay lotes de ${art.codigo} para registrar la salida`);
      const l = lotes.find((x) => x.loteId === ultimo);
      if (l) l.cantidad = l.cantidad.plus(faltante);
      else lotes.push({ loteId: ultimo, cantidad: faltante });
    }
    for (const l of lotes) tomados.set(l.loteId, (tomados.get(l.loteId) ?? cero).plus(l.cantidad));
    return lotes.map((l) => ({ ...base, cantidad: l.cantidad.neg(), loteId: l.loteId }));
  }

  /** Anulación de la factura: movimientos inversos y contraasiento del asiento STOCK_COMPRA. */
  async alAnularFactura(tx: TxEmpresa, comprobanteId: string, fecha: Date, motivo: string) {
    const res = await revertirOrigen(tx, this.motor, ORIGEN_COMPRA, comprobanteId, fecha);
    const a = await tx.asiento.findFirst({ where: { origenTipo: ORIGEN_STOCK_COMPRA, origenId: comprobanteId, anulaAId: null } });
    if (a && !(await tx.asiento.count({ where: { anulaAId: a.id } }))) await this.asientos.contraasiento(tx, a.id, fecha, `Anulación: ${motivo}`);
    await contabilizarRegularizacion(tx, this.asientos, this.conceptos, res, { fecha, descripcion: 'Regularización de stock - anulación de factura de compra', origenTipo: ORIGEN_STOCK_COMPRA, origenId: comprobanteId });
  }

  /** Regularizaciones de stock negativo: van al costo de lo vendido. */
  private async regularizar(tx: TxEmpresa, p: Partida, res: Resultado[], merc: string) {
    const total = res.reduce((s, r) => s.plus(r.regularizacion), cero);
    if (total.isZero()) return;
    p.agregar(merc, total);
    p.agregar(await this.conceptos.cuenta(tx, 'COSTO_MERCADERIAS_VENDIDAS'), total.neg());
  }
}
