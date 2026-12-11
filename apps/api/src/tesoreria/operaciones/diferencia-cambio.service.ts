import { randomUUID } from 'node:crypto';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ClsService } from 'nestjs-cls';
import { AuditoriaService } from '../../auditoria/auditoria.service';
import { bloquear, fechaAR } from '../../compras/comun';
import { ConfigComprasService } from '../../compras/config/config-compras.service';
import { paginacion } from '../../comun/paginado';
import { AsientosService, type RenglonAsiento } from '../../contabilidad/asientos/asientos.service';
import { ejercicioDe } from '../../contabilidad/consultas/saldos';
import { CLAVE_CONTEXTO, ContextoRequest } from '../../contexto/contexto';
import { NumeracionService } from '../../numeracion/numeracion.service';
import { TenantPrisma, TxEmpresa } from '../../prisma/tenant-prisma.service';
import { cotizacion, D, Dec, saldoBanco, saldoCaja } from './tesoreria-comun';

export const ORIGEN_AJUSTE_CAMBIO = 'AJUSTE_CAMBIO_TESORERIA';
export const MONEDAS_MEZCLADAS = 'La cuenta contable la usan cuentas de distinta moneda';
export const SIN_DIFERENCIAS = 'No hay diferencias de cambio para registrar';

export interface GrupoCambio {
  cuentaContableId: string; cuenta: string; monedaCodigo: string | null; saldoMoneda: string | null; cotizacion: string | null;
  valorPesos: string | null; saldoContable: string; ajuste: string | null; aviso: string | null;
}

@Injectable()
export class DiferenciaCambioService {
  constructor(
    private readonly tenant: TenantPrisma,
    private readonly asientos: AsientosService,
    private readonly numeracion: NumeracionService,
    private readonly cuentas: ConfigComprasService,
    private readonly auditoria: AuditoriaService,
    private readonly cls: ClsService,
  ) {}

  private usuario() {
    return this.cls.get<ContextoRequest>(CLAVE_CONTEXTO).usuarioId;
  }

  /** Cuentas contables de bancos y cajas con alguna cuenta o caja en moneda extranjera, valuadas a la fecha. */
  async calcular(tx: TxEmpresa, fecha: Date): Promise<GrupoCambio[]> {
    await ejercicioDe(tx, fecha);
    const tenencias: { cuentaContableId: string; monedaCodigo: string; saldo: Dec }[] = [];
    for (const b of await tx.cuentaBancaria.findMany()) tenencias.push({ cuentaContableId: b.cuentaContableId, monedaCodigo: b.monedaCodigo, saldo: await saldoBanco(tx, b.id, fecha) });
    for (const c of await tx.caja.findMany()) tenencias.push({ cuentaContableId: c.cuentaContableId, monedaCodigo: c.monedaCodigo, saldo: await saldoCaja(tx, c.id, fecha) });
    const ids = [...new Set(tenencias.filter((t) => t.monedaCodigo !== 'ARS').map((t) => t.cuentaContableId))];
    if (!ids.length) return [];
    const cotizaciones = new Map<string, Dec>();
    for (const m of [...new Set(tenencias.filter((t) => t.monedaCodigo !== 'ARS').map((t) => t.monedaCodigo))].sort()) cotizaciones.set(m, await cotizacion(tx, m, fecha));
    const saldos = await this.saldosContables(tx, ids, fecha);
    const cuentas = await tx.cuentaContable.findMany({ where: { id: { in: ids } }, orderBy: { codigo: 'asc' } });
    return cuentas.map((cc) => {
      const propias = tenencias.filter((t) => t.cuentaContableId === cc.id);
      const monedas = [...new Set(propias.map((t) => t.monedaCodigo))];
      const s = saldos.get(cc.id);
      const saldoContable = s ? s.debe.minus(s.haber) : new D(0);
      const base = { cuentaContableId: cc.id, cuenta: `${cc.codigo} ${cc.nombre}`, saldoContable: saldoContable.toString() };
      if (monedas.length > 1) return { ...base, monedaCodigo: null, saldoMoneda: null, cotizacion: null, valorPesos: null, ajuste: null, aviso: MONEDAS_MEZCLADAS };
      const saldoMoneda = propias.reduce((t, p) => t.plus(p.saldo), new D(0));
      const cot = cotizaciones.get(monedas[0])!;
      const valorPesos = saldoMoneda.mul(cot).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
      return {
        ...base, monedaCodigo: monedas[0], saldoMoneda: saldoMoneda.toString(), cotizacion: cot.toString(), valorPesos: valorPesos.toString(),
        ajuste: valorPesos.minus(saldoContable).toString(), aviso: null,
      };
    });
  }

  /**
   * Saldo contable a la fecha, acumulado desde el último ejercicio con asiento de apertura (o desde el principio),
   * sin asientos de cierre ni refundición: así un ejercicio nuevo todavía sin apertura arrastra el saldo anterior.
   */
  private async saldosContables(tx: TxEmpresa, cuentaIds: string[], fecha: Date): Promise<Map<string, { debe: Dec; haber: Dec }>> {
    const apertura = await tx.asiento.findFirst({ where: { tipo: 'APERTURA', fecha: { lte: fecha }, ejercicioId: { not: null } }, orderBy: { fecha: 'desc' }, select: { ejercicioId: true } });
    const desde = apertura?.ejercicioId ? (await tx.ejercicio.findUniqueOrThrow({ where: { id: apertura.ejercicioId } })).desde : undefined;
    const g = await tx.asientoRenglon.groupBy({
      by: ['cuentaContableId'],
      where: { cuentaContableId: { in: cuentaIds }, asiento: { fecha: { gte: desde, lte: fecha }, tipo: { notIn: ['CIERRE', 'REFUNDICION'] } } },
      _sum: { debe: true, haber: true },
    });
    return new Map(g.map((x) => [x.cuentaContableId, { debe: x._sum.debe ?? new D(0), haber: x._sum.haber ?? new D(0) }]));
  }

  async vistaPrevia(fecha: Date) {
    return { fecha: fecha.toISOString().slice(0, 10), grupos: await this.calcular(this.tenant.db, fecha) };
  }

  generar(fecha: Date) {
    return this.tenant.transaccion(async (tx) => {
      const empresaId = this.tenant.empresaId;
      const ej = await ejercicioDe(tx, fecha);
      // Serializa dos generaciones simultáneas del mismo ejercicio
      await bloquear(tx, 'Ejercicio', empresaId, [ej.id]);
      const grupos = (await this.calcular(tx, fecha)).filter((g) => g.ajuste !== null && !new D(g.ajuste).isZero());
      if (!grupos.length) throw new BadRequestException(SIN_DIFERENCIAS);
      const positiva = await this.cuentas.cuenta(tx, 'DIFERENCIA_CAMBIO_POSITIVA');
      const negativa = await this.cuentas.cuenta(tx, 'DIFERENCIA_CAMBIO_NEGATIVA');
      const renglones: RenglonAsiento[] = [];
      for (const g of grupos) {
        const a = new D(g.ajuste!);
        const imp = a.abs().toFixed(2);
        if (a.gt(0)) renglones.push({ cuentaContableId: g.cuentaContableId, debe: imp }, { cuentaContableId: positiva, haber: imp });
        else renglones.push({ cuentaContableId: negativa, debe: imp }, { cuentaContableId: g.cuentaContableId, haber: imp });
      }
      const id = randomUUID();
      const numero = await this.numeracion.siguiente(tx, 'ACT', 0);
      const asiento = await this.asientos.generar(tx, {
        fecha, descripcion: `Diferencia de cambio de tesorería ${numero} al ${fechaAR(fecha)}`, origenTipo: ORIGEN_AJUSTE_CAMBIO, origenId: id, renglones,
      });
      const ajuste = await tx.ajusteCambioTesoreria.create({
        data: { id, empresaId, numero, fecha, detalle: grupos as unknown as Prisma.InputJsonValue, asientoId: asiento.id, creadoPor: this.usuario() },
      });
      await this.auditoria.registrar(tx, { entidad: 'AjusteCambioTesoreria', entidadId: id, accion: 'CREAR', datos: { numero, fecha: fechaAR(fecha), grupos: grupos.length } });
      return ajuste;
    });
  }

  async listar(q: { pagina?: string; porPagina?: string }) {
    const db = this.tenant.db;
    const [items, total] = await Promise.all([
      db.ajusteCambioTesoreria.findMany({ orderBy: [{ fecha: 'desc' }, { numero: 'desc' }], ...paginacion(q) }),
      db.ajusteCambioTesoreria.count(),
    ]);
    return { items, total };
  }

  anular(id: string) {
    return this.tenant.transaccion(async (tx) => {
      const a = await tx.ajusteCambioTesoreria.findUnique({ where: { id } });
      if (!a) throw new NotFoundException('Ajuste no encontrado');
      const ej = await ejercicioDe(tx, a.fecha);
      await bloquear(tx, 'Ejercicio', this.tenant.empresaId, [ej.id]);
      const actual = await tx.ajusteCambioTesoreria.findUniqueOrThrow({ where: { id } });
      if (actual.anuladoEn) throw new BadRequestException('El ajuste ya está anulado');
      await this.asientos.contraasiento(tx, a.asientoId, a.fecha, `Anulación de la diferencia de cambio de tesorería ${a.numero}`);
      const r = await tx.ajusteCambioTesoreria.update({ where: { id }, data: { anuladoEn: new Date() } });
      await this.auditoria.registrar(tx, { entidad: 'AjusteCambioTesoreria', entidadId: id, accion: 'ANULAR', datos: { numero: a.numero } });
      return r;
    });
  }
}
