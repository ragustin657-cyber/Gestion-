import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ClsService } from 'nestjs-cls';
import { z } from 'zod';
import { fechaQuery } from '../../compras/consultas/consultas.service';
import { esDescendiente, saldosPorCuenta } from '../../contabilidad/consultas/saldos';
import { CLAVE_CONTEXTO, ContextoRequest } from '../../contexto/contexto';
import { TenantPrisma, TxEmpresa } from '../../prisma/tenant-prisma.service';
import { cotizacion } from '../../tesoreria/operaciones/tesoreria-comun';
import { cotizacionesUsd, monedaInforme } from '../dolares';

type Dec = Prisma.Decimal;
const D = Prisma.Decimal;

export const COMPONENTES = ['ventas', 'margen', 'cobranzasVencidas', 'deudaVencida', 'stock', 'presupuesto', 'ventasPorMes', 'topClientes', 'topArticulos', 'disponibilidades', 'saldoCuenta'] as const;
const MAX_TABLEROS = 10;

export const esquemaTablero = z.object({
  nombre: z.string().trim().min(1, 'Indique un nombre').max(60),
  predeterminado: z.boolean().default(false),
  componentes: z.array(z.object({ tipo: z.enum(COMPONENTES, { message: 'Componente inválido' }), cuentaContableId: z.string().uuid().nullish() }))
    .min(1, 'Elija entre 1 y 20 componentes').max(20, 'Elija entre 1 y 20 componentes'),
}).superRefine((d, ctx) => {
  d.componentes.forEach((c, i) => {
    if (c.tipo === 'saldoCuenta' && !c.cuentaContableId) ctx.addIssue({ code: 'custom', path: ['componentes', i, 'cuentaContableId'], message: 'Elija la cuenta contable' });
  });
});
export type DatosTablero = z.infer<typeof esquemaTablero>;

/** Saldo de cajas y cuentas bancarias a la fecha, en pesos (moneda extranjera a la cotización de esa fecha). */
export async function disponibilidades(tx: TxEmpresa, hasta: Date): Promise<Dec> {
  const g = await tx.movimientoTesoreria.groupBy({
    by: ['tipo', 'monedaCodigo'], where: { anulado: false, fecha: { lte: hasta }, OR: [{ cajaId: { not: null } }, { cuentaBancariaId: { not: null } }] }, _sum: { importe: true },
  });
  const porMoneda = new Map<string, Dec>();
  for (const x of g) {
    const v = new D(x._sum.importe ?? 0);
    const signo = x.tipo === 'INGRESO' ? v : x.tipo === 'EGRESO' ? v.neg() : new D(0);
    porMoneda.set(x.monedaCodigo, (porMoneda.get(x.monedaCodigo) ?? new D(0)).plus(signo));
  }
  let total = new D(0);
  for (const [m, v] of porMoneda) if (!v.isZero()) total = total.plus(v.times(await cotizacion(tx, m, hasta)).toDecimalPlaces(2));
  return total;
}

/** E81: tableros configurables por usuario y componentes nuevos (disponibilidades, saldo de cuenta). */
@Injectable()
export class TablerosService {
  constructor(private readonly tenant: TenantPrisma, private readonly cls: ClsService) {}

  private get ctx() {
    return this.cls.get<ContextoRequest>(CLAVE_CONTEXTO);
  }

  private puede(p: string) {
    return this.ctx.superadmin || (this.ctx.permisos as string[]).includes(p);
  }

  listar() {
    return this.tenant.db.tableroPersonal.findMany({ where: { usuarioId: this.ctx.usuarioId }, orderBy: { nombre: 'asc' } });
  }

  private async propio(id: string) {
    const t = await this.tenant.db.tableroPersonal.findFirst({ where: { id, usuarioId: this.ctx.usuarioId } });
    if (!t) throw new NotFoundException('Tablero inexistente');
    return t;
  }

  private async validarCuentas(tx: TxEmpresa, d: DatosTablero) {
    const ids = [...new Set(d.componentes.map((c) => c.cuentaContableId).filter((x): x is string => !!x))];
    if (ids.length && (await tx.cuentaContable.count({ where: { id: { in: ids } } })) !== ids.length) throw new BadRequestException('Cuenta contable inexistente');
  }

  private componentes(d: DatosTablero) {
    return d.componentes.map((c) => (c.tipo === 'saldoCuenta' ? { tipo: c.tipo, cuentaContableId: c.cuentaContableId } : { tipo: c.tipo })) as Prisma.InputJsonValue;
  }

  crear(d: DatosTablero) {
    return this.tenant.transaccion(async (tx) => {
      const usuarioId = this.ctx.usuarioId;
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`tableros:${usuarioId}`}))`;
      if ((await tx.tableroPersonal.count({ where: { usuarioId } })) >= MAX_TABLEROS) throw new BadRequestException('Puede tener hasta 10 tableros');
      await this.validarCuentas(tx, d);
      if (d.predeterminado) await tx.tableroPersonal.updateMany({ where: { usuarioId }, data: { predeterminado: false } });
      return tx.tableroPersonal.create({ data: { empresaId: this.tenant.empresaId, usuarioId, nombre: d.nombre, predeterminado: d.predeterminado, componentes: this.componentes(d) } });
    });
  }

  async modificar(id: string, d: DatosTablero) {
    await this.propio(id);
    return this.tenant.transaccion(async (tx) => {
      // Mismo bloqueo que el alta: un solo predeterminado por usuario
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`tableros:${this.ctx.usuarioId}`}))`;
      await this.validarCuentas(tx, d);
      if (d.predeterminado) await tx.tableroPersonal.updateMany({ where: { usuarioId: this.ctx.usuarioId, id: { not: id } }, data: { predeterminado: false } });
      return tx.tableroPersonal.update({ where: { id }, data: { nombre: d.nombre, predeterminado: d.predeterminado, componentes: this.componentes(d) } });
    });
  }

  async eliminar(id: string) {
    await this.propio(id);
    await this.tenant.db.tableroPersonal.delete({ where: { id } });
    return { ok: true };
  }

  /** Valores de los componentes nuevos a la fecha hasta; null donde falta el permiso o el ejercicio. */
  async indicadores(q: { hasta?: string; moneda?: string; disponibilidades?: string; cuentas?: string }) {
    const moneda = monedaInforme({ moneda: q.moneda });
    const hasta = fechaQuery(q.hasta, true)!;
    const db = this.tenant.db;
    const ids = [...new Set((q.cuentas ?? '').split(',').map((s) => s.trim()).filter(Boolean))].slice(0, 20);
    if (ids.some((id) => !z.string().uuid().safeParse(id).success)) throw new BadRequestException('Cuenta contable inexistente');
    let disp: Dec | null = null;
    if (q.disponibilidades === 'true' && this.puede('tesoreria.ver')) disp = await disponibilidades(db, hasta);
    let cuentas: { id: string; codigo: string; nombre: string; saldo: Dec | null }[] | null = null;
    if (ids.length && this.puede('plancuentas.ver')) {
      const elegidas = await db.cuentaContable.findMany({ where: { id: { in: ids } } });
      if (elegidas.length !== ids.length) throw new BadRequestException('Cuenta contable inexistente');
      const ej = await db.ejercicio.findFirst({ where: { desde: { lte: hasta }, hasta: { gte: hasta } } });
      const saldos = ej ? await saldosPorCuenta(db, { ejercicioId: ej.id, hasta, excluirTipos: ['REFUNDICION', 'CIERRE'] }) : null;
      const todas = saldos ? await db.cuentaContable.findMany({ where: { id: { in: [...saldos.keys()] } }, select: { id: true, codigo: true } }) : [];
      cuentas = ids.map((id) => {
        const c = elegidas.find((x) => x.id === id)!;
        if (!saldos) return { id, codigo: c.codigo, nombre: c.nombre, saldo: null };
        let s = new D(0);
        for (const t of todas) if (esDescendiente(t.codigo, c.codigo)) { const m = saldos.get(t.id)!; s = s.plus(m.debe).minus(m.haber); }
        // Saldo en su sentido natural: las cuentas acreedoras en positivo
        const acreedora = c.tipo === 'PASIVO' || c.tipo === 'PATRIMONIO_NETO' || c.tipo === 'RESULTADO_POSITIVO';
        return { id, codigo: c.codigo, nombre: c.nombre, saldo: acreedora ? s.neg() : s };
      });
    }
    if (moneda === 'USD') {
      const hayAlgo = (disp && !disp.isZero()) || cuentas?.some((c) => c.saldo && !c.saldo.isZero());
      if (hayAlgo) {
        const k = (await cotizacionesUsd(db, hasta))(hasta);
        if (disp) disp = disp.div(k).toDecimalPlaces(2);
        if (cuentas) cuentas = cuentas.map((c) => ({ ...c, saldo: c.saldo === null ? null : c.saldo.div(k).toDecimalPlaces(2) }));
      }
    }
    return {
      moneda, hasta: hasta.toISOString().slice(0, 10),
      disponibilidades: disp === null ? null : disp.toFixed(2),
      cuentas: cuentas === null ? null : cuentas.map((c) => ({ ...c, saldo: c.saldo === null ? null : c.saldo.toFixed(2) })),
    };
  }
}
