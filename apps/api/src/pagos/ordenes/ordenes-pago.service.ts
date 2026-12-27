import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { EstadoOP, Prisma } from '@prisma/client';
import { ClsService } from 'nestjs-cls';
import { baseSujeta } from '@gestion/shared';
import { AuditoriaService } from '../../auditoria/auditoria.service';
import { paginacion } from '../../comun/paginado';
import { bloquear, errorTransicion, MODIFICADO, ORIGENES_CLIENTE } from '../../compras/comun';
import { libreDisponible, superaDisponible } from './disponible';
import { CLAVE_CONTEXTO, ContextoRequest } from '../../contexto/contexto';
import { MonedasService } from '../../monedas/monedas.service';
import { NumeracionService } from '../../numeracion/numeracion.service';
import { TenantPrisma, TxEmpresa } from '../../prisma/tenant-prisma.service';
import { AprobacionesService } from '../../aprobaciones/aprobaciones.service';
import { circuitoPara, nivelActual } from '../../aprobaciones/motor';
import { Circuito } from '../../aprobaciones/tipos';
import { ConfigPagosService } from '../config/config-pagos.service';
import { ImputacionComprobante, RetencionCalculada, RetencionesService } from '../retenciones/retenciones.service';
import { comprobantesDe, describirMovimientos } from './describir';
import { DatosOP } from './dto';
import { exigirMoneda } from '../../monedas/habilitadas';

export const UNA_EXTRANJERA = 'Una orden de pago admite una sola moneda extranjera';

const D = Prisma.Decimal;
type Dec = Prisma.Decimal;
export const ESTADOS_ABIERTOS: EstadoOP[] = ['BORRADOR', 'PENDIENTE_APROBACION', 'APROBADA', 'ENVIADA_BANCO'];
const fmt = (d: Dec) => {
  const [e, c] = d.abs().toFixed(2).split('.');
  return `${d.isNegative() ? '-' : ''}${e.replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${c}`;
};

@Injectable()
export class OrdenesPagoService {
  constructor(
    private readonly tenant: TenantPrisma,
    private readonly auditoria: AuditoriaService,
    private readonly numeracion: NumeracionService,
    private readonly monedas: MonedasService,
    private readonly config: ConfigPagosService,
    private readonly retenciones: RetencionesService,
    private readonly cls: ClsService,
    private readonly aprobaciones: AprobacionesService,
  ) {}

  private get ctx() {
    return this.cls.get<ContextoRequest>(CLAVE_CONTEXTO);
  }

  /** Importe de un movimiento comprometido en OP abiertas (sin contar la indicada). */
  async comprometido(tx: TxEmpresa, movimientoId: string, excluirOpId?: string): Promise<Dec> {
    const r = await tx.ordenPagoImputacion.aggregate({
      where: { movimientoId, ordenPago: { estado: { in: ESTADOS_ABIERTOS }, id: excluirOpId ? { not: excluirOpId } : undefined } },
      _sum: { importe: true },
    });
    return r._sum.importe ?? new D(0);
  }

  async pendientes(terceroId: string) {
    const movs = await this.tenant.db.movimientoCuentaCorriente.findMany({
      where: { terceroId, anulado: false, origenTipo: { notIn: ORIGENES_CLIENTE }, NOT: { saldo: 0 } },
      orderBy: [{ fechaVencimiento: 'asc' }, { fecha: 'asc' }],
    });
    const desc = await describirMovimientos(this.tenant.db, movs);
    const filas = [];
    for (const m of movs) {
      const comp = await this.comprometido(this.tenant.db, m.id);
      const disponible = m.saldo.minus(comp);
      // Revisión E129: sin nada libre (lo comprometido iguala o supera el saldo) no se ofrece
      if (libreDisponible(m.saldo, comp).isZero()) continue; // E132: la misma regla que el control al imputar
      filas.push({
        movimientoId: m.id, comprobante: desc.get(m.id), origenTipo: m.origenTipo, fecha: m.fecha, fechaVencimiento: m.fechaVencimiento,
        monedaCodigo: m.monedaCodigo, saldo: m.saldo, comprometido: comp, disponible,
      });
    }
    return filas;
  }

  async listar(f: { terceroId?: string; estado?: string; desde?: string; hasta?: string; pagina?: string; porPagina?: string; paraMi?: string }) {
    const where: Prisma.OrdenPagoWhereInput = {
      terceroId: f.terceroId || undefined,
      estado: f.estado && f.estado in EstadoOP ? (f.estado as EstadoOP) : undefined,
      fecha: { gte: f.desde ? new Date(`${f.desde}T00:00:00Z`) : undefined, lte: f.hasta ? new Date(`${f.hasta}T00:00:00Z`) : undefined },
    };
    if (f.paraMi === 'true') return this.paraMi(f, where);
    const [items, total] = await Promise.all([
      this.tenant.db.ordenPago.findMany({ where, include: { tercero: { select: { razonSocial: true } } }, orderBy: [{ fecha: 'desc' }, { creadoEn: 'desc' }], ...paginacion(f) }),
      this.tenant.db.ordenPago.count({ where }),
    ]);
    return { items, total };
  }

  async obtener(id: string, tx: TxEmpresa = this.tenant.db) {
    const op = await tx.ordenPago.findUnique({
      where: { id },
      include: {
        tercero: { select: { id: true, razonSocial: true, cuit: true } }, imputaciones: true, anticipo: true,
        retenciones: { orderBy: [{ impuesto: 'asc' }, { jurisdiccion: 'asc' }] }, medios: true,
      },
    });
    if (!op) throw new NotFoundException('Orden de pago no encontrada');
    const movs = await tx.movimientoCuentaCorriente.findMany({ where: { id: { in: op.imputaciones.map((i) => i.movimientoId) } } });
    const desc = await describirMovimientos(tx, movs);
    // E65: último lote de pago no anulado que la incluye (salvo que el banco la haya rechazado)
    const enLote = await tx.lotePagoOrden.findFirst({
      where: { ordenPagoId: id, OR: [{ resultado: null }, { resultado: 'PAGADA' }], lote: { estado: { not: 'ANULADO' } } },
      include: { lote: { select: { id: true, numero: true, estado: true } } }, orderBy: { lote: { numero: 'desc' } },
    });
    return {
      ...op,
      lote: enLote?.lote ?? null,
      imputaciones: op.imputaciones.map((i) => {
        const m = movs.find((x) => x.id === i.movimientoId);
        return { ...i, comprobante: desc.get(i.movimientoId), monedaCodigo: m?.monedaCodigo, fechaVencimiento: m?.fechaVencimiento };
      }),
    };
  }

  /** Valida imputaciones y calcula totales en pesos con la cotización de la OP. */
  private async preparar(tx: TxEmpresa, d: DatosOP, opId?: string) {
    const t = await tx.tercero.findUnique({ where: { id: d.terceroId } });
    if (!t || !t.esProveedor) throw new BadRequestException('El tercero no es un proveedor activo');
    if (new Set(d.imputaciones.map((i) => i.movimientoId)).size !== d.imputaciones.length)
      throw new BadRequestException('El comprobante figura más de una vez en la orden de pago');
    // E146: dos órdenes guardadas a la vez sobre el mismo comprobante se serializan (la segunda ve lo comprometido por la primera).
    // Orden de bloqueo como el pago: OrdenPago → Tercero → MovimientoCuentaCorriente
    await bloquear(tx, 'Tercero', this.tenant.empresaId, [d.terceroId]);
    await bloquear(tx, 'MovimientoCuentaCorriente', this.tenant.empresaId, d.imputaciones.map((i) => i.movimientoId));
    const movs = await tx.movimientoCuentaCorriente.findMany({ where: { id: { in: d.imputaciones.map((i) => i.movimientoId) } } });
    if (movs.some((m) => ORIGENES_CLIENTE.includes(m.origenTipo))) throw new BadRequestException('Solo se imputan comprobantes de proveedores');
    // E118: una sola moneda extranjera por orden (tiene una única cotización)
    if (d.anticipo) await exigirMoneda(tx, d.anticipo.monedaCodigo);
    if (d.monedaCotizacion) await exigirMoneda(tx, d.monedaCotizacion);
    const extranjeras = [...new Set([...movs.map((m) => m.monedaCodigo), d.anticipo?.monedaCodigo, d.monedaCotizacion].filter((c): c is string => !!c && c !== 'ARS'))];
    if (extranjeras.length > 1) throw new BadRequestException(UNA_EXTRANJERA);
    const extranjera = extranjeras[0] ?? null;
    const usaExtranjera = movs.some((m) => m.monedaCodigo !== 'ARS') || (!!d.anticipo && d.anticipo.monedaCodigo !== 'ARS');
    const cotizacion = d.cotizacion ? new D(d.cotizacion) : usaExtranjera ? await this.monedas.cotizacion(extranjera!, d.fecha) : new D(1);
    if (usaExtranjera && (cotizacion.lte(0) || (extranjera === 'USD' && cotizacion.lte(1)))) throw new BadRequestException(extranjera === 'USD' ? 'La cotización del dólar no es válida' : `La cotización de ${extranjera} no es válida`);
    const monedaCotizacion = extranjera ?? (d.cotizacion ? 'USD' : null);
    const aPesos = (importe: Dec, moneda: string) => (moneda !== 'ARS' ? importe.mul(cotizacion) : importe).toDecimalPlaces(2);
    const imputaciones = [];
    for (const [i, imp] of d.imputaciones.entries()) {
      const m = movs.find((x) => x.id === imp.movimientoId);
      if (!m || m.anulado) throw new NotFoundException('Comprobante no encontrado');
      if (m.terceroId !== d.terceroId) throw new BadRequestException('El comprobante no pertenece al proveedor');
      const importe = new D(imp.importe);
      if (m.saldo.isZero() || importe.isNegative() !== m.saldo.isNegative())
        throw new BadRequestException({ statusCode: 400, message: 'El importe debe tener el mismo signo que el saldo', campos: { [`imputaciones.${i}.importe`]: 'El importe debe tener el mismo signo que el saldo' } });
      const comp = await this.comprometido(tx, m.id, opId);
      if (superaDisponible(importe, m.saldo, comp))
        throw new BadRequestException({ statusCode: 400, message: `El importe a cancelar supera el saldo disponible del comprobante (${libreDisponible(m.saldo, comp).toFixed(2)})`, campos: { [`imputaciones.${i}.importe`]: 'Supera el saldo disponible' } });
      imputaciones.push({ movimientoId: m.id, importe, importePesos: aPesos(importe, m.monedaCodigo) });
    }
    const anticipoPesos = d.anticipo ? aPesos(new D(d.anticipo.importe), d.anticipo.monedaCodigo) : new D(0);
    const total = imputaciones.reduce((s, x) => s.plus(x.importePesos), new D(0)).plus(anticipoPesos);
    if (total.lte(0)) throw new BadRequestException('La orden de pago no tiene importe a pagar');
    return { cotizacion, monedaCotizacion, imputaciones, total };
  }

  crear(d: DatosOP) {
    return this.tenant.transaccion(async (tx) => {
      const p = await this.preparar(tx, d);
      const op = await tx.ordenPago.create({
        data: {
          empresaId: this.tenant.empresaId, terceroId: d.terceroId, fecha: d.fecha, cotizacion: p.cotizacion, monedaCotizacion: p.monedaCotizacion, observaciones: d.observaciones ?? null,
          totalCancelarPesos: p.total, netoPagar: p.total, creadoPor: this.ctx.usuarioId,
          imputaciones: { create: p.imputaciones.map((x) => ({ ...x, empresaId: this.tenant.empresaId })) },
          anticipo: d.anticipo ? { create: { ...d.anticipo, empresaId: this.tenant.empresaId } } : undefined,
        },
      });
      await this.auditoria.registrar(tx, { entidad: 'OrdenPago', entidadId: op.id, accion: 'CREAR' });
      return this.obtener(op.id, tx);
    });
  }

  modificar(id: string, d: DatosOP) {
    return this.tenant.transaccion(async (tx) => {
      // Revisión E146: la orden primero (OrdenPago → Tercero → MovimientoCuentaCorriente, como el pago)
      await bloquear(tx, 'OrdenPago', this.tenant.empresaId, [id]);
      const actual = await this.obtener(id, tx);
      // E132: una orden en un lote de pago lo dice (antes que «solo borrador»)
      await this.verificarFueraDeLote(tx, id);
      // E131: una orden que ya no es borrador se informa como tal, aunque la versión sea vieja
      if (actual.estado !== 'BORRADOR') throw new BadRequestException('Solo se pueden modificar órdenes en borrador');
      // E129: dos personas editando el mismo borrador no se pisan
      if (d.version !== undefined && actual.version !== d.version) throw new ConflictException(MODIFICADO);
      const p = await this.preparar(tx, d, id);
      const r = await tx.ordenPago.updateMany({
        where: { id, estado: 'BORRADOR', ...(d.version !== undefined ? { version: d.version } : {}) },
        data: { terceroId: d.terceroId, fecha: d.fecha, cotizacion: p.cotizacion, monedaCotizacion: p.monedaCotizacion, observaciones: d.observaciones ?? null, totalCancelarPesos: p.total, netoPagar: p.total, totalRetenciones: 0, version: { increment: 1 } },
      });
      // Un cambio concurrente después de la lectura también es un 409, no «solo borrador»
      if (!r.count) throw d.version !== undefined ? new ConflictException(MODIFICADO) : new BadRequestException('Solo se pueden modificar órdenes en borrador');
      await tx.ordenPagoImputacion.deleteMany({ where: { ordenPagoId: id } });
      await tx.ordenPagoAnticipo.deleteMany({ where: { ordenPagoId: id } });
      await tx.ordenPagoRetencion.deleteMany({ where: { ordenPagoId: id } });
      await tx.ordenPagoImputacion.createMany({ data: p.imputaciones.map((x) => ({ ...x, empresaId: this.tenant.empresaId, ordenPagoId: id })) });
      if (d.anticipo) await tx.ordenPagoAnticipo.create({ data: { ...d.anticipo, empresaId: this.tenant.empresaId, ordenPagoId: id } });
      await this.auditoria.registrar(tx, { entidad: 'OrdenPago', entidadId: id, accion: 'MODIFICAR' });
      return this.obtener(id, tx);
    });
  }

  eliminar(id: string) {
    return this.tenant.transaccion(async (tx) => {
      await this.obtener(id, tx);
      const r = await tx.ordenPago.deleteMany({ where: { id, estado: 'BORRADOR' } });
      if (!r.count) throw new BadRequestException('Solo se pueden eliminar órdenes en borrador');
      await this.auditoria.registrar(tx, { entidad: 'OrdenPago', entidadId: id, accion: 'ELIMINAR' });
      return { ok: true };
    });
  }

  /** Bases sujetas a retención de cada imputación (y anticipo) de la OP, en pesos. */
  async bases(tx: TxEmpresa, op: { imputaciones: { movimientoId: string; importePesos: Dec }[]; anticipo: { monedaCodigo: string; importe: Dec } | null; cotizacion: Dec }) {
    const movs = await tx.movimientoCuentaCorriente.findMany({ where: { id: { in: op.imputaciones.map((i) => i.movimientoId) } } });
    const comps = await comprobantesDe(tx, movs);
    const bases = op.imputaciones.map((i) => {
      const m = movs.find((x) => x.id === i.movimientoId)!;
      const c = m.origenTipo === 'COMPRA' ? comps.find((x) => x.id === m.origenId) : null;
      return baseSujeta(i.importePesos.toString(), c ? { netoGravado: c.netoGravado.toString(), noGravado: c.noGravado.toString(), exento: c.exento.toString(), total: c.total.toString() } : null);
    });
    if (op.anticipo) bases.push((op.anticipo.monedaCodigo !== 'ARS' ? op.anticipo.importe.mul(op.cotizacion) : op.anticipo.importe).toFixed(2));
    return bases;
  }

  /** Imputaciones de la OP a comprobantes de compra, con los datos que necesitan las retenciones de IVA y SUSS (E35). */
  async imputacionesComprobantes(tx: TxEmpresa, op: { imputaciones: { movimientoId: string; importe: Dec; importePesos: Dec }[] }): Promise<ImputacionComprobante[]> {
    const movs = await tx.movimientoCuentaCorriente.findMany({ where: { id: { in: op.imputaciones.map((i) => i.movimientoId) } } });
    const comps = await comprobantesDe(tx, movs);
    const out: ImputacionComprobante[] = [];
    for (const i of op.imputaciones) {
      const m = movs.find((x) => x.id === i.movimientoId);
      if (m?.origenTipo === 'ANTICIPO' && !i.importe.isZero()) {
        // Anticipo aplicado (revisión E35): reduce lo que se paga ahora, como una nota de crédito sin factura asociada
        out.push({ comprobanteCompraId: m.id, tipo: 'ANTICIPO', letra: '', asociadaId: null, puntoVenta: 0, numero: 0, fecha: m.fecha, ivaPesos: '0', totalPesos: '0', totalFacturaPesos: '0',
          imputadoPesos: i.importePesos.abs().toFixed(2), sinIva: { netoGravado: '0', noGravado: '0', exento: '0', total: '0' } });
        continue;
      }
      const c = m?.origenTipo === 'COMPRA' ? comps.find((x) => x.id === m.origenId) : undefined;
      if (!c || i.importe.isZero()) continue;
      // Pesos a la cotización de la OP: el IVA y el total se llevan con la misma relación que la imputación
      const k = i.importePesos.div(i.importe).abs();
      out.push({
        comprobanteCompraId: c.id, tipo: c.tipo, letra: c.letra, asociadaId: c.comprobanteAsociadoId, puntoVenta: c.puntoVenta, numero: c.numero, fecha: c.fechaEmision,
        ivaPesos: c.iva.mul(k).toFixed(2), totalPesos: c.total.mul(k).toFixed(2), totalFacturaPesos: c.totalPesos.toFixed(2), imputadoPesos: i.importePesos.abs().toFixed(2),
        sinIva: { netoGravado: c.netoGravado.toString(), noGravado: c.noGravado.toString(), exento: c.exento.toString(), total: c.total.toString() },
      });
    }
    return out;
  }

  /** Calcula las retenciones de la OP a una fecha (sin guardar). */
  async calcularRetenciones(tx: TxEmpresa, opId: string, fechaPago: Date): Promise<RetencionCalculada[]> {
    const op = await tx.ordenPago.findUnique({ where: { id: opId }, include: { imputaciones: true, anticipo: true } });
    if (!op) throw new NotFoundException('Orden de pago no encontrada');
    return this.retenciones.calcular(tx, { terceroId: op.terceroId, fechaPago, bases: await this.bases(tx, op), imputaciones: await this.imputacionesComprobantes(tx, op), excluirOrdenPagoId: op.id, tope: op.totalCancelarPesos.toString() });
  }

  /** Vista previa de retenciones a otra fecha de pago, sin guardar. */
  async previsualizarRetenciones(id: string, fechaPago: Date) {
    const op = await this.obtener(id);
    const retenciones = await this.calcularRetenciones(this.tenant.db, id, fechaPago);
    const total = retenciones.filter((r) => (r.detalle as { acrecentamiento?: string }).acrecentamiento !== 'true').reduce((s, r) => s.plus(r.importe), new D(0));
    return { retenciones, totalRetenciones: total.toFixed(2), netoPagar: op.totalCancelarPesos.minus(total).toFixed(2) };
  }

  /** Reemplaza las retenciones guardadas de la OP y actualiza totales. */
  async guardarRetenciones(tx: TxEmpresa, opId: string, rets: RetencionCalculada[], total: Dec) {
    await tx.ordenPagoRetencion.deleteMany({ where: { ordenPagoId: opId } });
    await tx.ordenPagoRetencion.createMany({
      data: rets.map((r) => ({ empresaId: this.tenant.empresaId, ordenPagoId: opId, impuesto: r.impuesto, jurisdiccion: r.jurisdiccion, regimen: r.regimen, base: r.base, alicuota: r.alicuota, importe: r.importe, detalle: r.detalle, comprobanteCompraId: r.comprobanteCompraId ?? null })),
    });
    // E43: con acrecentamiento la empresa asume la retención: no se descuenta de lo que cobra el proveedor
    const totalRet = rets.filter((r) => (r.detalle as { acrecentamiento?: string }).acrecentamiento !== 'true').reduce((s, r) => s.plus(r.importe), new D(0));
    return { totalRetenciones: totalRet, netoPagar: total.minus(totalRet) };
  }

  /** Lote de pago generado (pendiente de confirmar) que contiene la orden (E65). */
  async loteEnCurso(tx: TxEmpresa, opId: string): Promise<{ id: string; numero: number } | null> {
    const r = await tx.lotePagoOrden.findFirst({ where: { ordenPagoId: opId, lote: { estado: 'GENERADO' } }, include: { lote: { select: { id: true, numero: true } } } });
    return r?.lote ?? null;
  }

  /** Una orden en un lote pendiente solo se opera desde el lote. */
  async verificarFueraDeLote(tx: TxEmpresa, opId: string) {
    const lote = await this.loteEnCurso(tx, opId);
    if (lote) throw new BadRequestException(`La orden está en el lote de pago ${lote.numero}`);
  }

  /** Saca la orden del lote: vuelve a aprobada con las retenciones a la fecha de la orden, como al confirmarla (E65). */
  async volverAAprobada(tx: TxEmpresa, opId: string) {
    const op = await tx.ordenPago.findUniqueOrThrow({ where: { id: opId } });
    const rets = await this.calcularRetenciones(tx, opId, op.fecha);
    const { totalRetenciones, netoPagar } = await this.guardarRetenciones(tx, opId, rets, op.totalCancelarPesos);
    await tx.ordenPago.update({ where: { id: opId }, data: { estado: 'APROBADA', fechaPago: null, totalRetenciones, netoPagar, version: { increment: 1 } } });
  }

  private async transicion(tx: TxEmpresa, id: string, version: number, desde: EstadoOP[], data: Prisma.OrdenPagoUpdateManyMutationInput, mensaje: string) {
    const r = await tx.ordenPago.updateMany({ where: { id, version, estado: { in: desde } }, data: { ...data, version: { increment: 1 } } });
    if (!r.count) errorTransicion(await tx.ordenPago.findUnique({ where: { id }, select: { version: true } }), version, mensaje);
  }

  confirmar(id: string, version: number) {
    return this.tenant.transaccion(async (tx) => {
      const op = await this.obtener(id, tx);
      const rets = await this.calcularRetenciones(tx, id, op.fecha);
      const { totalRetenciones, netoPagar } = await this.guardarRetenciones(tx, id, rets, op.totalCancelarPesos);
      // E68: el tramo que le toca define los niveles de firma; sin tramo, se aprueba sola
      const circuito = circuitoPara(await this.aprobaciones.tramos(tx, 'OP'), op.totalCancelarPesos);
      const automatica = !circuito;
      const numero = await this.numeracion.siguiente(tx, 'OP', 1);
      await this.transicion(tx, id, version, ['BORRADOR'], {
        numero, totalRetenciones, netoPagar, estado: automatica ? 'APROBADA' : 'PENDIENTE_APROBACION',
        aprobadoPor: null, aprobadoEn: automatica ? new Date() : null, motivoRechazo: null,
        circuito: circuito ?? Prisma.DbNull,
      }, 'Solo se pueden confirmar órdenes en borrador');
      await this.auditoria.registrar(tx, { entidad: 'OrdenPago', entidadId: id, accion: 'MODIFICAR', datos: { confirmada: true, numero } });
      if (automatica) await this.auditoria.registrar(tx, { entidad: 'OrdenPago', entidadId: id, accion: 'APROBAR', datos: { automatica: true } });
      return this.conFirmas(tx, await this.obtener(id, tx));
    });
  }

  /** E68: firma el nivel actual; al firmar el último, la orden queda aprobada. */
  aprobar(id: string, version: number) {
    return this.tenant.transaccion(async (tx) => {
      const op = await this.pendiente(tx, id, version);
      const f = await this.aprobaciones.firmar(tx, op.circuito, op.creadoPor, 'op.aprobar');
      await this.transicion(tx, id, version, ['PENDIENTE_APROBACION'], {
        circuito: f.circuito,
        ...(f.completo ? { estado: 'APROBADA', aprobadoPor: this.ctx.usuarioId, aprobadoEn: new Date() } : {}),
      }, 'La orden no está pendiente de aprobación');
      await this.auditoria.registrar(tx, { entidad: 'OrdenPago', entidadId: id, accion: 'APROBAR', datos: { nivel: f.nivel, ...(f.autoaprobacion ? { autoaprobacion: true } : {}) } });
      return this.conFirmas(tx, await this.obtener(id, tx));
    });
  }

  rechazar(id: string, version: number, motivo: string) {
    return this.tenant.transaccion(async (tx) => {
      await this.verificarFueraDeLote(tx, id);
      const op = await this.pendiente(tx, id, version);
      await this.aprobaciones.exigirFirmante(tx, op.circuito, op.creadoPor, 'op.aprobar');
      await this.transicion(tx, id, version, ['PENDIENTE_APROBACION'], { estado: 'BORRADOR', motivoRechazo: motivo, circuito: Prisma.DbNull }, 'La orden no está pendiente de aprobación');
      await this.auditoria.registrar(tx, { entidad: 'OrdenPago', entidadId: id, accion: 'MODIFICAR', datos: { rechazo: motivo } });
      return this.conFirmas(tx, await this.obtener(id, tx));
    });
  }

  /** Orden pendiente de aprobación en la versión pedida, con su circuito; si no, el error de transición de siempre. */
  private async pendiente(tx: TxEmpresa, id: string, version: number) {
    const op = await this.obtener(id, tx);
    if (op.version !== version || op.estado !== 'PENDIENTE_APROBACION' || !op.circuito) errorTransicion(op, version, 'La orden no está pendiente de aprobación');
    return { ...op, circuito: op.circuito as Circuito };
  }

  /** E68: la orden con sus firmas, el nivel actual y si quien mira puede firmar. */
  async conFirmas<T extends { circuito: Prisma.JsonValue; creadoPor: string }>(tx: TxEmpresa, op: T) {
    return { ...op, ...(await this.aprobaciones.detalle(tx, op.circuito as Circuito | null, op.creadoPor, 'op.aprobar')) };
  }

  /** Detalle para la pantalla: la orden con sus firmas (E68). */
  async detalle(id: string) {
    return this.conFirmas(this.tenant.db, await this.obtener(id));
  }

  /**
   * E68: pendientes cuyo nivel actual puede firmar quien pide (misma regla que la firma), con los filtros de la lista.
   * Se evalúa con lo mínimo (circuito y creador) y se traen completas solo las de la página.
   */
  private async paraMi(f: { pagina?: string; porPagina?: string }, filtros: Prisma.OrdenPagoWhereInput) {
    const db = this.tenant.db;
    const pendientes = await db.ordenPago.findMany({
      where: { ...filtros, estado: 'PENDIENTE_APROBACION', circuito: { not: Prisma.DbNull } },
      select: { id: true, circuito: true, creadoPor: true }, orderBy: [{ fecha: 'desc' }, { creadoEn: 'desc' }],
    });
    const firmantes = await this.aprobaciones.firmantes(db);
    const mias = pendientes.filter((o) => this.aprobaciones.evaluar(firmantes, o.circuito as Circuito, o.creadoPor, 'op.aprobar').puede);
    const { skip, take } = paginacion(f);
    const pagina = mias.slice(skip, skip + take);
    const filas = await db.ordenPago.findMany({ where: { id: { in: pagina.map((o) => o.id) } }, include: { tercero: { select: { razonSocial: true } } } });
    const porId = new Map(filas.map((o) => [o.id, o]));
    const items = pagina.map((o) => ({ ...porId.get(o.id)!, nivelActualNombre: (o.circuito as Circuito)[nivelActual(o.circuito as Circuito)].nombre }));
    return { items, total: mias.length };
  }

  /** Anula una OP no pagada (las pagadas las anula AnulacionPagoService). */
  anularNoPagada(id: string, version: number, motivo: string) {
    return this.tenant.transaccion(async (tx) => {
      await this.verificarFueraDeLote(tx, id);
      await this.transicion(tx, id, version, ['PENDIENTE_APROBACION', 'APROBADA'], { estado: 'ANULADA', motivoAnulacion: motivo }, 'La orden no se puede anular en su estado actual');
      await this.auditoria.registrar(tx, { entidad: 'OrdenPago', entidadId: id, accion: 'ANULAR', datos: { motivo } });
      return this.obtener(id, tx);
    });
  }
}

export { fmt as formatoImporte };
