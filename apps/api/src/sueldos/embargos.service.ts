import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Embargo, Prisma } from '@prisma/client';
import { TenantPrisma, TxEmpresa } from '../prisma/tenant-prisma.service';
import { EmbargoCalc } from './embargos';

const D = Prisma.Decimal;
const aFecha = (s: string) => new Date(`${s}T00:00:00Z`);
export interface DatosEmbargo { tipo: 'COMUN' | 'ALIMENTOS'; juzgado: string; expediente: string; fechaOficio: string; desde: string; montoTotal?: number | null; porcentaje?: number | null; importeMensual?: number | null }

/** Embargos judiciales sobre el sueldo (spec E88). */
@Injectable()
export class EmbargosService {
  constructor(private readonly tenant: TenantPrisma) {}

  /** Retenido por embargo en recibos de liquidaciones distintas de `excluirLiquidacionId`. */
  private async retenidos(tx: TxEmpresa, ids: string[], excluirLiquidacionId?: string) {
    if (!ids.length) return new Map<string, Prisma.Decimal>();
    const rs = await tx.reciboSueldoRenglon.groupBy({
      by: ['embargoId'], _sum: { importe: true },
      where: { embargoId: { in: ids }, ...(excluirLiquidacionId ? { recibo: { liquidacionId: { not: excluirLiquidacionId } } } : {}) },
    });
    return new Map(rs.map((r) => [r.embargoId!, new D(r._sum.importe ?? 0)]));
  }

  private salida(e: Embargo, retenido: Prisma.Decimal) {
    const saldo = e.tipo === 'COMUN' && e.montoTotal ? new D(e.montoTotal).minus(retenido) : null;
    const estado = e.fechaLevantamiento ? 'LEVANTADO' : saldo && saldo.lte(0) ? 'CANCELADO' : 'VIGENTE';
    return {
      ...e, fechaOficio: e.fechaOficio.toISOString().slice(0, 10), fechaLevantamiento: e.fechaLevantamiento?.toISOString().slice(0, 10) ?? null,
      desde: `${e.desdeAnio}-${String(e.desdeMes).padStart(2, '0')}`, montoTotal: e.montoTotal?.toFixed(2) ?? null, porcentaje: e.porcentaje ? new D(e.porcentaje).toString() : null,
      importeMensual: e.importeMensual?.toFixed(2) ?? null, retenido: retenido.toFixed(2), saldo: saldo ? D.max(0, saldo).toFixed(2) : null, estado,
    };
  }

  async listar(empleadoId: string) {
    const es = await this.tenant.db.embargo.findMany({ where: { empleadoId }, orderBy: [{ fechaOficio: 'asc' }, { creadoEn: 'asc' }] });
    const ret = await this.retenidos(this.tenant.db, es.map((e) => e.id));
    return es.map((e) => this.salida(e, ret.get(e.id) ?? new D(0)));
  }

  async crear(empleadoId: string, d: DatosEmbargo) {
    if (d.tipo === 'COMUN' && !(d.montoTotal && d.montoTotal > 0)) throw new BadRequestException('Indique el monto total del embargo');
    if (d.tipo === 'ALIMENTOS' && (d.porcentaje != null) === (d.importeMensual != null)) throw new BadRequestException('Indique el porcentaje o el importe mensual');
    const empleado = await this.tenant.db.empleado.findUnique({ where: { id: empleadoId } });
    if (!empleado) throw new NotFoundException('Empleado inexistente');
    const e = await this.tenant.db.embargo.create({ data: {
      empresaId: this.tenant.empresaId, empleadoId, tipo: d.tipo, juzgado: d.juzgado.trim(), expediente: d.expediente.trim(), fechaOficio: aFecha(d.fechaOficio),
      desdeAnio: Number(d.desde.slice(0, 4)), desdeMes: Number(d.desde.slice(5, 7)),
      montoTotal: d.tipo === 'COMUN' ? d.montoTotal : null, porcentaje: d.tipo === 'ALIMENTOS' ? d.porcentaje ?? null : null, importeMensual: d.tipo === 'ALIMENTOS' ? d.importeMensual ?? null : null,
    } });
    return this.salida(e, new D(0));
  }

  private async buscar(id: string) {
    const e = await this.tenant.db.embargo.findUnique({ where: { id } });
    if (!e) throw new NotFoundException('Embargo inexistente');
    return e;
  }

  async levantar(id: string, fecha: string) {
    const e = await this.buscar(id);
    if (e.fechaLevantamiento) throw new BadRequestException('El embargo ya está levantado');
    const r = await this.tenant.db.embargo.update({ where: { id }, data: { fechaLevantamiento: aFecha(fecha) } });
    return this.salida(r, (await this.retenidos(this.tenant.db, [id])).get(id) ?? new D(0));
  }

  async eliminar(id: string) {
    await this.buscar(id);
    // Las retenciones de borradores desaparecen al recalcular; solo bloquean las de liquidaciones cerradas
    if (await this.tenant.db.reciboSueldoRenglon.count({ where: { embargoId: id, recibo: { liquidacion: { estado: 'CERRADA' } } } })) throw new BadRequestException('El embargo tiene retenciones: levántelo en lugar de eliminarlo');
    await this.tenant.db.embargo.delete({ where: { id } });
    return { ok: true };
  }

  /** Embargos que retienen en una liquidación: desde ≤ período, sin levantar a la fecha de pago y (comunes) con saldo. */
  async vigentes(tx: TxEmpresa, empleadoId: string, l: { id: string; anio: number; mes: number; fechaPago: Date }): Promise<(EmbargoCalc & { expediente: string })[]> {
    // Bloqueo de los embargos del empleado: dos liquidaciones que se calculan a la vez no consumen el mismo saldo
    await tx.$queryRawUnsafe(`SELECT id FROM "Embargo" WHERE "empleadoId" = $1::uuid AND "empresaId" = $2::uuid ORDER BY id FOR UPDATE`, empleadoId, this.tenant.empresaId);
    const es = (await tx.embargo.findMany({ where: { empleadoId, OR: [{ fechaLevantamiento: null }, { fechaLevantamiento: { gt: l.fechaPago } }] } }))
      .filter((e) => e.desdeAnio * 12 + e.desdeMes <= l.anio * 12 + l.mes);
    const ret = await this.retenidos(tx, es.map((e) => e.id), l.id);
    // La cuota alimentaria fija es mensual: lo retenido en otra liquidación del mismo mes (SAC, final) se descuenta
    const fijos = es.filter((e) => e.importeMensual).map((e) => e.id);
    const delMes = fijos.length ? new Map((await tx.reciboSueldoRenglon.groupBy({
      by: ['embargoId'], _sum: { importe: true },
      where: { embargoId: { in: fijos }, recibo: { liquidacionId: { not: l.id }, liquidacion: { anio: l.anio, mes: l.mes } } },
    })).map((r) => [r.embargoId!, new D(r._sum.importe ?? 0)])) : new Map<string, Prisma.Decimal>();
    return es.map((e) => ({
      id: e.id, tipo: e.tipo, fechaOficio: e.fechaOficio, expediente: e.expediente,
      saldo: e.tipo === 'COMUN' ? new D(e.montoTotal ?? 0).minus(ret.get(e.id) ?? 0) : null,
      porcentaje: e.porcentaje ? new D(e.porcentaje) : null, importeMensual: e.importeMensual ? D.max(0, new D(e.importeMensual).minus(delMes.get(e.id) ?? 0)) : null,
    })).filter((e) => (e.tipo === 'ALIMENTOS' && !e.importeMensual?.isZero()) || e.saldo?.gt(0));
  }
}
