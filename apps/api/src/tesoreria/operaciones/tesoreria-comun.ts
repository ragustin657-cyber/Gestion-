import { BadRequestException, ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { hoyEn, ZONA_ARGENTINA } from '@gestion/shared';
import { bloquear, fechaAR } from '../../compras/comun';
import type { TxEmpresa } from '../../prisma/tenant-prisma.service';
import { verificarFechaAbierta } from '../../conciliacion/bloqueo';

export const D = Prisma.Decimal;
export type Dec = Prisma.Decimal;

export const MONEDA_DISTINTA = 'La moneda del valor no coincide con la de la cuenta o caja de destino';
export const SALDO_INSUFICIENTE = 'Saldo insuficiente en la caja';

export const hoy = () => new Date(`${hoyEn(ZONA_ARGENTINA)}T00:00:00Z`);

export interface DatosMovimiento {
  fecha: Date;
  tipo: 'INGRESO' | 'EGRESO';
  cuentaBancariaId?: string | null;
  cajaId?: string | null;
  monedaCodigo: string;
  importe: Dec | number;
  origenTipo: string;
  origenId: string;
}

/** Último cierre vigente de la caja (arqueo que cierra y no fue reabierto). */
export const ultimoCierre = (tx: TxEmpresa, cajaId: string) =>
  tx.arqueo.findFirst({ where: { cajaId, cierra: true }, orderBy: [{ fecha: 'desc' }, { numero: 'desc' }] });

/** No se registran ni anulan movimientos de caja con fecha dentro de un período cerrado. Bloquea la caja. */
export async function verificarCajaAbierta(tx: TxEmpresa, empresaId: string, cajaId: string, fecha: Date): Promise<void> {
  await bloquear(tx, 'Caja', empresaId, [cajaId]);
  const c = await ultimoCierre(tx, cajaId);
  if (c && fecha <= c.fecha) throw new BadRequestException(`La caja está cerrada hasta ${fechaAR(c.fecha)}`);
}

/** Antes de anular movimientos: ninguno de caja puede caer en un período cerrado. */
export async function verificarCajasDeMovimientos(tx: TxEmpresa, where: Prisma.MovimientoTesoreriaWhereInput): Promise<void> {
  const movs = await tx.movimientoTesoreria.findMany({ where: { ...where, anulado: false, cajaId: { not: null } }, select: { cajaId: true, fecha: true, empresaId: true } });
  const porCaja = new Map<string, { fecha: Date; empresaId: string }>();
  for (const m of movs) {
    const x = porCaja.get(m.cajaId!);
    if (!x || m.fecha < x.fecha) porCaja.set(m.cajaId!, { fecha: m.fecha, empresaId: m.empresaId });
  }
  for (const [cajaId, x] of [...porCaja].sort(([a], [b]) => a.localeCompare(b))) await verificarCajaAbierta(tx, x.empresaId, cajaId, x.fecha);
}

/** Registra un movimiento de tesorería (banco o caja). */
export async function registrarMovimiento(tx: TxEmpresa, empresaId: string, m: DatosMovimiento): Promise<void> {
  if (m.cuentaBancariaId) await verificarFechaAbierta(tx, m.cuentaBancariaId, m.fecha);
  if (m.cajaId) {
    await verificarCajaAbierta(tx, empresaId, m.cajaId, m.fecha);
    // E146: releída con la caja bloqueada; si cambió de moneda mientras se cargaba la operación, no se registra
    const caja = await tx.caja.findUniqueOrThrow({ where: { id: m.cajaId }, select: { monedaCodigo: true, nombre: true } });
    if (caja.monedaCodigo !== m.monedaCodigo) throw new ConflictException(`La caja ${caja.nombre} cambió de moneda: vuelva a cargar la operación`);
  }
  await tx.movimientoTesoreria.create({
    data: {
      empresaId, fecha: m.fecha, tipo: m.tipo, cuentaBancariaId: m.cuentaBancariaId ?? null, cajaId: m.cajaId ?? null,
      monedaCodigo: m.monedaCodigo, importe: new D(m.importe), origenTipo: m.origenTipo, origenId: m.origenId,
    },
  });
}

/** Anula los movimientos de tesorería de un origen. */
export async function anularMovimientos(tx: TxEmpresa, origenTipo: string, origenId: string): Promise<void> {
  await verificarCajasDeMovimientos(tx, { origenTipo, origenId });
  await tx.movimientoTesoreria.updateMany({ where: { origenTipo, origenId, anulado: false }, data: { anulado: true } });
}

async function saldo(tx: TxEmpresa, where: Prisma.MovimientoTesoreriaWhereInput): Promise<Dec> {
  const g = await tx.movimientoTesoreria.groupBy({ by: ['tipo'], where: { ...where, anulado: false }, _sum: { importe: true } });
  const de = (t: string) => g.find((x) => x.tipo === t)?._sum.importe ?? new D(0);
  return de('INGRESO').minus(de('EGRESO'));
}

/** Efectivo de la caja: Σ INGRESO − Σ EGRESO no anulados (opcionalmente hasta una fecha). */
export const saldoCaja = (tx: TxEmpresa, cajaId: string, hasta?: Date) => saldo(tx, { cajaId, fecha: hasta ? { lte: hasta } : undefined });

/**
 * E147: lo que puede salir de la caja con fecha `fecha` sin dejarla en negativo ese día ni ninguno posterior:
 * el menor de los saldos acumulados desde esa fecha (incluido el de hoy).
 */
export async function disponibleCaja(tx: TxEmpresa, cajaId: string, fecha: Date): Promise<Dec> {
  let saldo = await saldoCaja(tx, cajaId, fecha);
  let minimo = saldo;
  const g = await tx.movimientoTesoreria.groupBy({ by: ['fecha', 'tipo'], where: { cajaId, anulado: false, fecha: { gt: fecha } }, _sum: { importe: true }, orderBy: { fecha: 'asc' } });
  const porDia = new Map<number, Dec>();
  for (const x of g) {
    const k = x.fecha.getTime();
    const v = x._sum.importe ?? new D(0);
    porDia.set(k, (porDia.get(k) ?? new D(0)).plus(x.tipo === 'INGRESO' ? v : v.neg()));
  }
  for (const k of [...porDia.keys()].sort((a, b) => a - b)) {
    saldo = saldo.plus(porDia.get(k)!);
    if (saldo.lt(minimo)) minimo = saldo;
  }
  return minimo;
}
export const saldoBanco = (tx: TxEmpresa, cuentaBancariaId: string, hasta?: Date) =>
  saldo(tx, { cuentaBancariaId, fecha: hasta ? { lte: hasta } : undefined });

/** Cotización de la moneda a la fecha (la del día o la última anterior). ARS = 1. */
export async function cotizacion(tx: TxEmpresa, monedaCodigo: string, fecha: Date): Promise<Dec> {
  if (monedaCodigo === 'ARS') return new D(1);
  const c = await tx.cotizacion.findFirst({ where: { monedaCodigo, fecha: { lte: fecha } }, orderBy: { fecha: 'desc' } });
  if (!c) throw new BadRequestException(`No hay cotización de ${monedaCodigo} para el ${fechaAR(fecha)}`);
  return c.valor;
}

/** Importe en pesos con la cotización del día, redondeado a 2 decimales. */
export async function aPesos(tx: TxEmpresa, monedaCodigo: string, importe: Dec | number, fecha: Date): Promise<Dec> {
  return new D(importe).mul(await cotizacion(tx, monedaCodigo, fecha)).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
}
