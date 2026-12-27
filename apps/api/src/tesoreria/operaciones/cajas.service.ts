import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Caja, Prisma } from '@prisma/client';
import { ClsService } from 'nestjs-cls';
import { AuditoriaService } from '../../auditoria/auditoria.service';
import { bloquear } from '../../compras/comun';
import { ConfigComprasService } from '../../compras/config/config-compras.service';
import { paginacion } from '../../comun/paginado';
import { AsientosService } from '../../contabilidad/asientos/asientos.service';
import { PlanCuentasService } from '../../contabilidad/plan-cuentas/plan-cuentas.service';
import { CLAVE_CONTEXTO, ContextoRequest } from '../../contexto/contexto';
import { NumeracionService } from '../../numeracion/numeracion.service';
import { TenantPrisma, TxEmpresa } from '../../prisma/tenant-prisma.service';
import { AlcanceSucursalService } from '../sucursales/alcance.service';
import { DatosArqueo, DatosMovimientoCaja } from './dto';
import { fechaAR } from '../../compras/comun';
import { DESCRIPCIONES } from './consultas.service';
import { aPesos, D, Dec, registrarMovimiento, SALDO_INSUFICIENTE, saldoCaja, disponibleCaja, ultimoCierre } from './tesoreria-comun';

const iso = (d: Date) => d.toISOString().slice(0, 10);
const firmado = (m: { tipo: string; importe: Dec }) => (m.tipo === 'INGRESO' ? m.importe : m.importe.neg());

@Injectable()
export class CajasService {
  constructor(
    private readonly tenant: TenantPrisma,
    private readonly alcance: AlcanceSucursalService,
    private readonly asientos: AsientosService,
    private readonly numeracion: NumeracionService,
    private readonly cuentas: ConfigComprasService,
    private readonly plan: PlanCuentasService,
    private readonly auditoria: AuditoriaService,
    private readonly cls: ClsService,
  ) {}

  private usuario() {
    return this.cls.get<ContextoRequest>(CLAVE_CONTEXTO).usuarioId;
  }

  private async filtro(cajaId?: string): Promise<{ cajaId?: string | { in: string[] } }> {
    const cajas = await this.alcance.cajasVisibles(this.tenant.db);
    if (cajaId) return { cajaId: cajas && !cajas.includes(cajaId) ? { in: [] } : cajaId };
    return cajas ? { cajaId: { in: cajas } } : {};
  }

  async listarMovimientos(q: { pagina?: string; porPagina?: string; cajaId?: string }) {
    const db = this.tenant.db;
    const where: Prisma.MovimientoCajaWhereInput = await this.filtro(q.cajaId);
    const [items, total] = await Promise.all([
      db.movimientoCaja.findMany({ where, orderBy: [{ fecha: 'desc' }, { numero: 'desc' }], ...paginacion(q) }),
      db.movimientoCaja.count({ where }),
    ]);
    return { items, total };
  }

  async listarArqueos(q: { pagina?: string; porPagina?: string; cajaId?: string }) {
    const db = this.tenant.db;
    const where: Prisma.ArqueoWhereInput = await this.filtro(q.cajaId);
    const [items, total] = await Promise.all([
      db.arqueo.findMany({ where, orderBy: [{ fecha: 'desc' }, { numero: 'desc' }], ...paginacion(q) }),
      db.arqueo.count({ where }),
    ]);
    return { items, total };
  }

  /** Movimiento de caja con su asiento; la caja ya está bloqueada y el saldo validado. */
  private async registrar(tx: TxEmpresa, caja: Caja, d: { fecha: Date; tipo: 'INGRESO' | 'EGRESO'; cuentaContableId: string; concepto: string; importe: Dec; arqueoId?: string }) {
    const empresaId = this.tenant.empresaId;
    const numero = await this.numeracion.siguiente(tx, 'MCA', 0);
    const mov = await tx.movimientoCaja.create({
      data: { empresaId, numero, fecha: d.fecha, cajaId: caja.id, tipo: d.tipo, cuentaContableId: d.cuentaContableId, concepto: d.concepto, importe: d.importe, arqueoId: d.arqueoId ?? null, creadoPor: this.usuario() },
    });
    await registrarMovimiento(tx, empresaId, { fecha: d.fecha, tipo: d.tipo, cajaId: caja.id, monedaCodigo: caja.monedaCodigo, importe: d.importe, origenTipo: 'MOVIMIENTO_CAJA', origenId: mov.id });
    const pesos = (await aPesos(tx, caja.monedaCodigo, d.importe, d.fecha)).toFixed(2);
    const asiento = await this.asientos.generar(tx, {
      fecha: d.fecha, descripcion: `${d.tipo === 'INGRESO' ? 'Ingreso' : 'Egreso'} de caja ${numero} (${caja.nombre}) - ${d.concepto}`, origenTipo: 'MOVIMIENTO_CAJA', origenId: mov.id,
      renglones: d.tipo === 'INGRESO'
        ? [{ cuentaContableId: caja.cuentaContableId, debe: pesos }, { cuentaContableId: d.cuentaContableId, haber: pesos }]
        : [{ cuentaContableId: d.cuentaContableId, debe: pesos }, { cuentaContableId: caja.cuentaContableId, haber: pesos }],
    });
    return tx.movimientoCaja.update({ where: { id: mov.id }, data: { asientoId: asiento.id } });
  }

  movimiento(d: DatosMovimientoCaja) {
    return this.tenant.transaccion(async (tx) => {
      const caja = await this.alcance.verificarCaja(tx, d.cajaId);
      if (!caja.activa) throw new BadRequestException('La caja está inactiva');
      await this.plan.verificarImputable(tx, d.cuentaContableId, 'cuentaContableId');
      await bloquear(tx, 'Caja', this.tenant.empresaId, [caja.id]);
      const importe = new D(d.importe).toDecimalPlaces(2);
      if (d.tipo === 'EGRESO' && importe.gt(await disponibleCaja(tx, caja.id, d.fecha))) throw new BadRequestException(SALDO_INSUFICIENTE);
      const mov = await this.registrar(tx, caja, { ...d, importe });
      await this.auditoria.registrar(tx, { entidad: 'MovimientoCaja', entidadId: mov.id, accion: 'CREAR', datos: { numero: mov.numero, tipo: d.tipo, importe: importe.toString() } });
      return mov;
    });
  }

  arqueo(d: DatosArqueo) {
    return this.tenant.transaccion(async (tx) => {
      const empresaId = this.tenant.empresaId;
      const caja = await this.alcance.verificarCaja(tx, d.cajaId);
      await bloquear(tx, 'Caja', empresaId, [caja.id]);
      // E131: una caja desactivada con efectivo se puede arquear para dejarla en cero (sin reactivarla).
      // Se mira el saldo actual: un arqueo con fecha anterior no puede volver a descontar lo ya arqueado
      if (!caja.activa && (await saldoCaja(tx, caja.id)).isZero()) throw new BadRequestException('La caja está inactiva');
      const contado = new D(d.contado).toDecimalPlaces(2);
      if (d.denominaciones?.length) {
        const suma = d.denominaciones.reduce((t, x) => t.plus(new D(x.valor).mul(x.cantidad)), new D(0));
        if (!suma.eq(contado)) throw new BadRequestException('El contado no coincide con el detalle de billetes y monedas');
      }
      if (d.cierra) {
        const ultimo = await ultimoCierre(tx, caja.id);
        if (ultimo && d.fecha <= ultimo.fecha) throw new BadRequestException(`La caja ya está cerrada hasta ${fechaAR(ultimo.fecha)}`);
      }
      const saldoSistema = await saldoCaja(tx, caja.id, d.fecha);
      const diferencia = contado.minus(saldoSistema);
      if (!diferencia.isZero() && !d.motivo)
        throw new BadRequestException({ statusCode: 400, message: 'Indique el motivo de la diferencia', campos: { motivo: 'Indique el motivo de la diferencia' } });
      const numero = await this.numeracion.siguiente(tx, 'ARQ', 0);
      const arqueo = await tx.arqueo.create({
        data: {
          empresaId, numero, cajaId: caja.id, fecha: d.fecha, saldoSistema, contado, diferencia, motivo: d.motivo ?? null, creadoPor: this.usuario(),
          denominaciones: d.denominaciones?.length ? (d.denominaciones as Prisma.InputJsonValue) : undefined,
        },
      });
      let asientoId: string | null = null;
      if (!diferencia.isZero()) {
        const mov = await this.registrar(tx, caja, {
          fecha: d.fecha, tipo: diferencia.gt(0) ? 'INGRESO' : 'EGRESO', cuentaContableId: await this.cuentas.cuenta(tx, 'DIFERENCIAS_DE_CAJA'),
          concepto: `Arqueo ${numero}: ${d.motivo}`, importe: diferencia.abs(), arqueoId: arqueo.id,
        });
        asientoId = mov.asientoId;
      }
      await this.auditoria.registrar(tx, { entidad: 'Arqueo', entidadId: arqueo.id, accion: 'CREAR', datos: { numero, diferencia: diferencia.toString(), cierra: !!d.cierra } });
      // El cierre se marca después del movimiento de diferencia, que lleva la fecha del arqueo
      return tx.arqueo.update({ where: { id: arqueo.id }, data: { asientoId, cierra: !!d.cierra } });
    });
  }

  private async buscarArqueo(tx: TxEmpresa, id: string) {
    const a = await tx.arqueo.findUnique({ where: { id } });
    if (!a) throw new NotFoundException('Arqueo no encontrado');
    const caja = await this.alcance.verificarCaja(tx, a.cajaId).catch(() => null);
    if (!caja) throw new NotFoundException('Arqueo no encontrado');
    return { a, caja };
  }

  /** Detalle del período que cubre el arqueo: desde el cierre vigente anterior (o el primer movimiento) hasta su fecha. */
  async obtenerArqueo(id: string) {
    const db = this.tenant.db;
    const { a, caja } = await this.buscarArqueo(db, id);
    const anterior = await db.arqueo.findFirst({ where: { cajaId: caja.id, cierra: true, fecha: { lt: a.fecha } }, orderBy: [{ fecha: 'desc' }, { numero: 'desc' }] });
    const desde = anterior ? new Date(anterior.fecha.getTime() + 86_400_000) : null;
    const saldoInicial = anterior ? await saldoCaja(db, caja.id, anterior.fecha) : new D(0);
    const propios = (await db.movimientoCaja.findMany({ where: { arqueoId: a.id }, select: { id: true } })).map((m) => m.id);
    const movs = await db.movimientoTesoreria.findMany({
      where: { cajaId: caja.id, anulado: false, fecha: { gte: desde ?? undefined, lte: a.fecha }, NOT: propios.length ? { origenTipo: 'MOVIMIENTO_CAJA', origenId: { in: propios } } : undefined },
      orderBy: [{ fecha: 'asc' }, { creadoEn: 'asc' }],
    });
    const conceptos = new Map((await db.movimientoCaja.findMany({ where: { id: { in: movs.filter((m) => m.origenTipo === 'MOVIMIENTO_CAJA').map((m) => m.origenId) } } })).map((m) => [m.id, m.concepto]));
    const suma = (tipo: string) => movs.filter((m) => m.tipo === tipo).reduce((t, m) => t.plus(m.importe), new D(0));
    return {
      ...a,
      caja: { id: caja.id, nombre: caja.nombre, monedaCodigo: caja.monedaCodigo },
      desde: desde ? iso(desde) : movs.length ? iso(movs[0].fecha) : iso(a.fecha), hasta: iso(a.fecha),
      saldoInicial: saldoInicial.toString(), ingresos: suma('INGRESO').toString(), egresos: suma('EGRESO').toString(),
      movimientos: movs.map((m) => ({
        id: m.id, fecha: iso(m.fecha), origenTipo: m.origenTipo, origenId: m.origenId,
        descripcion: conceptos.get(m.origenId) ?? DESCRIPCIONES[m.origenTipo] ?? m.origenTipo, importe: firmado(m).toString(),
      })),
    };
  }

  reabrir(id: string, motivo: string) {
    return this.tenant.transaccion(async (tx) => {
      const { a, caja } = await this.buscarArqueo(tx, id);
      await bloquear(tx, 'Caja', this.tenant.empresaId, [caja.id]);
      const ultimo = await ultimoCierre(tx, caja.id);
      if (!a.cierra) throw new BadRequestException('El arqueo no cierra la caja');
      if (ultimo?.id !== a.id) throw new BadRequestException('Solo se puede reabrir el último cierre de la caja');
      const r = await tx.arqueo.update({ where: { id }, data: { cierra: false, reabiertoEn: new Date(), motivoReapertura: motivo } });
      await this.auditoria.registrar(tx, { entidad: 'Arqueo', entidadId: id, accion: 'MODIFICAR', datos: { reapertura: motivo } });
      return r;
    });
  }
}
