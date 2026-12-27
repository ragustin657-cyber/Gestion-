import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ClsService } from 'nestjs-cls';
import { AsientosService, RenglonAsiento } from '../../contabilidad/asientos/asientos.service';
import { bloquear } from '../../compras/comun';
import { ConfigComprasService } from '../../compras/config/config-compras.service';
import { CLAVE_CONTEXTO, ContextoRequest } from '../../contexto/contexto';
import { TenantPrisma, TxEmpresa } from '../../prisma/tenant-prisma.service';
import { AlcanceSucursalService } from '../sucursales/alcance.service';
import { anularMovimientos, hoy, registrarMovimiento } from './tesoreria-comun';

export const ORIGEN_RESUMEN_TARJETA_CORPORATIVA = 'RESUMEN_TARJETA_CORPORATIVA';
const D = Prisma.Decimal;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const fechaDe = (s: string) => new Date(`${s}T00:00:00Z`);

export interface DatosTarjetaCorporativa { nombre: string; ultimosDigitos?: string | null; cuentaBancariaId: string; cuentaContableId?: string | null; activa?: boolean }
export interface DatosResumen { tarjetaId: string; fechaCierre: string; fechaPago: string; consumoIds: string[]; cargos: number; ivaCargos: number; cuentaBancariaId?: string | null }

/** Consumo que genera un medio de pago con tarjeta corporativa (E116). */
export async function registrarConsumo(tx: TxEmpresa, empresaId: string, c: { tarjetaId: string; fecha: Date; importe: Prisma.Decimal; descripcion: string; origenTipo: string; origenId: string }) {
  await tx.consumoTarjetaCorporativa.create({ data: { empresaId, ...c } });
}

/** Anula los consumos de un origen; si alguno ya está en un resumen vigente, no se puede (E116). */
export async function anularConsumos(tx: TxEmpresa, empresaId: string, origenTipo: string, origenId: string) {
  const ids = (await tx.consumoTarjetaCorporativa.findMany({ where: { origenTipo, origenId, anulado: false }, select: { id: true } })).map((c) => c.id);
  await bloquear(tx, 'ConsumoTarjetaCorporativa', empresaId, ids);
  if (await tx.consumoTarjetaCorporativa.count({ where: { id: { in: ids }, resumenId: { not: null } } }))
    throw new BadRequestException('El consumo con tarjeta corporativa de esta orden ya está en un resumen pagado');
  await tx.consumoTarjetaCorporativa.updateMany({ where: { id: { in: ids } }, data: { anulado: true } });
}

/** Tarjetas corporativas, sus consumos y el pago de los resúmenes (spec E116). */
@Injectable()
export class TarjetasCorporativasService {
  constructor(private readonly tenant: TenantPrisma, private readonly cuentas: ConfigComprasService, private readonly asientos: AsientosService, private readonly cls: ClsService,
    private readonly alcance: AlcanceSucursalService) {}

  /** Como las cuentas bancarias, las tarjetas corporativas son de la administración central. */
  private central() {
    if (this.alcance.sucursalUsuario()) throw new ForbiddenException('Los usuarios de sucursal no operan tarjetas corporativas');
  }

  listar() {
    return this.tenant.db.tarjetaCorporativa.findMany({ orderBy: { nombre: 'asc' } });
  }

  private async validar(tx: TxEmpresa, d: DatosTarjetaCorporativa, id?: string, cuentaActual?: string) {
    this.central();
    const cb = await tx.cuentaBancaria.findUnique({ where: { id: d.cuentaBancariaId } });
    if (!cb) throw new BadRequestException('Cuenta bancaria inexistente');
    if (cb.monedaCodigo !== 'ARS') throw new BadRequestException('La cuenta bancaria debe ser en pesos');
    if (await tx.tarjetaCorporativa.findFirst({ where: { nombre: d.nombre, id: id ? { not: id } : undefined } })) throw new BadRequestException(`Ya existe la tarjeta corporativa ${d.nombre}`);
    const cuentaContableId = d.cuentaContableId ?? cuentaActual ?? (await this.cuentas.cuenta(tx, 'TARJETAS_CORPORATIVAS_A_PAGAR'));
    const c = await tx.cuentaContable.findUnique({ where: { id: cuentaContableId } });
    if (!c || !c.imputable || !c.activa) throw new BadRequestException('Cuenta contable inválida: debe ser imputable y activa');
    // El pasivo de los consumos pendientes quedó en la cuenta actual: el resumen debe cancelarlo ahí
    if (id && cuentaActual && cuentaContableId !== cuentaActual && (await tx.consumoTarjetaCorporativa.count({ where: { tarjetaId: id, anulado: false, resumenId: null } })))
      throw new BadRequestException('La tarjeta tiene consumos pendientes: pague su resumen antes de cambiar la cuenta contable');
    return cuentaContableId;
  }

  private unico<T>(nombre: string, p: Promise<T>) {
    return p.catch((e) => {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw new BadRequestException(`Ya existe la tarjeta corporativa ${nombre}`);
      throw e;
    });
  }

  crear(d: DatosTarjetaCorporativa) {
    return this.unico(d.nombre, this.tenant.transaccion(async (tx) => {
      const cuentaContableId = await this.validar(tx, d);
      return tx.tarjetaCorporativa.create({
        data: { empresaId: this.tenant.empresaId, nombre: d.nombre, ultimosDigitos: d.ultimosDigitos || null, cuentaBancariaId: d.cuentaBancariaId, cuentaContableId, activa: d.activa ?? true },
      });
    }));
  }

  modificar(id: string, d: DatosTarjetaCorporativa) {
    return this.unico(d.nombre, this.tenant.transaccion(async (tx) => {
      const actual = await tx.tarjetaCorporativa.findUnique({ where: { id } });
      if (!actual) throw new NotFoundException('Tarjeta corporativa inexistente');
      const cuentaContableId = await this.validar(tx, d, id, actual.cuentaContableId);
      return tx.tarjetaCorporativa.update({
        where: { id }, data: { nombre: d.nombre, ultimosDigitos: d.ultimosDigitos || null, cuentaBancariaId: d.cuentaBancariaId, cuentaContableId, activa: d.activa },
      });
    }));
  }

  async consumos(tarjetaId: string, pendientes: boolean) {
    const cs = await this.tenant.db.consumoTarjetaCorporativa.findMany({
      where: { tarjetaId, anulado: false, ...(pendientes ? { resumenId: null } : {}) }, orderBy: [{ fecha: 'asc' }, { creadoEn: 'asc' }],
    });
    return cs.map((c) => ({ id: c.id, fecha: iso(c.fecha), importe: c.importe.toFixed(2), descripcion: c.descripcion, origenTipo: c.origenTipo, origenId: c.origenId, resumenId: c.resumenId }));
  }

  async resumenes() {
    const db = this.tenant.db;
    const rs = await db.resumenTarjetaCorporativa.findMany({ orderBy: [{ fechaPago: 'desc' }, { creadoEn: 'desc' }] });
    const tarjetas = new Map((await db.tarjetaCorporativa.findMany()).map((t) => [t.id, t.nombre]));
    return rs.map((r) => this.vista(r, tarjetas.get(r.tarjetaId) ?? ''));
  }

  private vista(r: Prisma.ResumenTarjetaCorporativaGetPayload<object>, tarjeta: string) {
    return {
      id: r.id, tarjetaId: r.tarjetaId, tarjeta, fechaCierre: iso(r.fechaCierre), fechaPago: iso(r.fechaPago), cuentaBancariaId: r.cuentaBancariaId,
      totalConsumos: r.totalConsumos.toFixed(2), cargos: r.cargos.toFixed(2), ivaCargos: r.ivaCargos.toFixed(2), total: r.total.toFixed(2),
      estado: r.estado, asientoId: r.asientoId, motivoAnulacion: r.motivoAnulacion,
    };
  }

  /** Pago del resumen: débito del banco contra el pasivo de la tarjeta, cargos a gastos bancarios con su IVA. */
  pagarResumen(d: DatosResumen) {
    this.central();
    return this.tenant.transaccion(async (tx) => {
      const empresaId = this.tenant.empresaId;
      const tarjeta = await tx.tarjetaCorporativa.findUnique({ where: { id: d.tarjetaId } });
      if (!tarjeta) throw new NotFoundException('Tarjeta corporativa inexistente');
      if (!d.consumoIds.length) throw new BadRequestException('Indique los consumos del resumen');
      if (new Set(d.consumoIds).size !== d.consumoIds.length) throw new BadRequestException('Hay consumos repetidos');
      const cierre = fechaDe(d.fechaCierre);
      const pago = fechaDe(d.fechaPago);
      if (pago < cierre) throw new BadRequestException('La fecha de pago no puede ser anterior al cierre');
      await bloquear(tx, 'ConsumoTarjetaCorporativa', empresaId, d.consumoIds);
      const cs = await tx.consumoTarjetaCorporativa.findMany({ where: { id: { in: d.consumoIds } } });
      if (cs.length !== d.consumoIds.length || cs.some((c) => c.tarjetaId !== tarjeta.id)) throw new BadRequestException('Hay consumos que no son de esta tarjeta');
      if (cs.some((c) => c.resumenId || c.anulado)) throw new BadRequestException('Un consumo ya está en otro resumen o fue anulado');
      if (cs.some((c) => c.fecha > cierre)) throw new BadRequestException('Hay consumos posteriores a la fecha de cierre');
      const cb = await tx.cuentaBancaria.findUnique({ where: { id: d.cuentaBancariaId ?? tarjeta.cuentaBancariaId } });
      if (!cb) throw new BadRequestException('Cuenta bancaria inexistente');
      if (cb.monedaCodigo !== 'ARS') throw new BadRequestException('La cuenta bancaria debe ser en pesos');
      if (!cb.activa) throw new BadRequestException('La cuenta bancaria está inactiva');
      const consumos = cs.reduce((s, c) => s.plus(c.importe), new D(0));
      const cargos = new D(d.cargos).toDecimalPlaces(2);
      const iva = new D(d.ivaCargos).toDecimalPlaces(2);
      const total = consumos.plus(cargos).plus(iva);
      const r = await tx.resumenTarjetaCorporativa.create({
        data: {
          empresaId, tarjetaId: tarjeta.id, fechaCierre: cierre, fechaPago: pago, cuentaBancariaId: cb.id, totalConsumos: consumos, cargos, ivaCargos: iva, total,
          creadoPor: this.cls.get<ContextoRequest>(CLAVE_CONTEXTO).usuarioId,
        },
      });
      await registrarMovimiento(tx, empresaId, { fecha: pago, tipo: 'EGRESO', cuentaBancariaId: cb.id, monedaCodigo: 'ARS', importe: total, origenTipo: ORIGEN_RESUMEN_TARJETA_CORPORATIVA, origenId: r.id });
      const renglones: RenglonAsiento[] = [{ cuentaContableId: tarjeta.cuentaContableId, debe: consumos.toFixed(2) }];
      if (cargos.gt(0)) renglones.push({ cuentaContableId: await this.cuentas.cuenta(tx, 'GASTOS_BANCARIOS'), debe: cargos.toFixed(2) });
      if (iva.gt(0)) renglones.push({ cuentaContableId: await this.cuentas.cuenta(tx, 'IVA_CREDITO_FISCAL'), debe: iva.toFixed(2) });
      renglones.push({ cuentaContableId: cb.cuentaContableId, haber: total.toFixed(2) });
      const a = await this.asientos.generar(tx, {
        fecha: pago, descripcion: `Resumen ${tarjeta.nombre} al ${d.fechaCierre.split('-').reverse().join('/')}`, origenTipo: ORIGEN_RESUMEN_TARJETA_CORPORATIVA, origenId: r.id, renglones,
      });
      await tx.consumoTarjetaCorporativa.updateMany({ where: { id: { in: d.consumoIds } }, data: { resumenId: r.id } });
      return this.vista(await tx.resumenTarjetaCorporativa.update({ where: { id: r.id }, data: { asientoId: a.id } }), tarjeta.nombre);
    });
  }

  anularResumen(id: string, motivo: string) {
    this.central();
    return this.tenant.transaccion(async (tx) => {
      const empresaId = this.tenant.empresaId;
      await bloquear(tx, 'ResumenTarjetaCorporativa', empresaId, [id]);
      const r = await tx.resumenTarjetaCorporativa.findUnique({ where: { id } });
      if (!r) throw new NotFoundException('Resumen inexistente');
      if (r.estado === 'ANULADO') throw new BadRequestException('El resumen ya está anulado');
      // Bloquea los movimientos antes de mirar el vínculo: una conciliación en curso termina antes (E145)
      await bloquear(tx, 'MovimientoTesoreria', empresaId, (await tx.movimientoTesoreria.findMany({ where: { origenTipo: ORIGEN_RESUMEN_TARJETA_CORPORATIVA, origenId: id }, select: { id: true } })).map((m) => m.id));
      if (await tx.movimientoTesoreria.count({ where: { origenTipo: ORIGEN_RESUMEN_TARJETA_CORPORATIVA, origenId: id, vinculoId: { not: null } } }))
        throw new BadRequestException('El movimiento bancario está conciliado: deshaga la conciliación antes de anular');
      const f = hoy();
      const fecha = f < r.fechaPago ? r.fechaPago : f;
      const tarjeta = await tx.tarjetaCorporativa.findUniqueOrThrow({ where: { id: r.tarjetaId } });
      const contra = r.asientoId ? await this.asientos.contraasiento(tx, r.asientoId, fecha, `Anulación del resumen ${tarjeta.nombre} - ${motivo}`) : null;
      await anularMovimientos(tx, ORIGEN_RESUMEN_TARJETA_CORPORATIVA, id);
      await tx.consumoTarjetaCorporativa.updateMany({ where: { resumenId: id }, data: { resumenId: null } });
      return this.vista(await tx.resumenTarjetaCorporativa.update({ where: { id }, data: { estado: 'ANULADO', asientoAnulacionId: contra?.id ?? null, motivoAnulacion: motivo } }), tarjeta.nombre);
    });
  }
}
