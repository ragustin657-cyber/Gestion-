import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, type EstadoRendicionFondo, type RendicionFondo } from '@prisma/client';
import { ClsService } from 'nestjs-cls';
import { AuditoriaService } from '../../auditoria/auditoria.service';
import { bloquear } from '../../compras/comun';
import { paginacion } from '../../comun/paginado';
import { AsientosService, type RenglonAsiento } from '../../contabilidad/asientos/asientos.service';
import { PlanCuentasService } from '../../contabilidad/plan-cuentas/plan-cuentas.service';
import { CLAVE_CONTEXTO, ContextoRequest } from '../../contexto/contexto';
import { NumeracionService } from '../../numeracion/numeracion.service';
import { TenantPrisma, TxEmpresa } from '../../prisma/tenant-prisma.service';
import { AlcanceSucursalService } from '../sucursales/alcance.service';
import { BancosService } from './bancos.service';
import { DatosRendicion, DatosReposicion } from './dto';
import {
  anularMovimientos, aPesos, D, Dec, hoy, registrarMovimiento, SALDO_INSUFICIENTE, saldoCaja, disponibleCaja, verificarCajaAbierta,
} from './tesoreria-comun';

export const ORIGEN_RENDICION = 'RENDICION_FONDO';
const ESTADOS: EstadoRendicionFondo[] = ['BORRADOR', 'PRESENTADA', 'APROBADA', 'ANULADA'];

@Injectable()
export class FondosFijosService {
  constructor(
    private readonly tenant: TenantPrisma,
    private readonly alcance: AlcanceSucursalService,
    private readonly asientos: AsientosService,
    private readonly numeracion: NumeracionService,
    private readonly plan: PlanCuentasService,
    private readonly bancos: BancosService,
    private readonly auditoria: AuditoriaService,
    private readonly cls: ClsService,
  ) {}

  private usuario() {
    return this.cls.get<ContextoRequest>(CLAVE_CONTEXTO).usuarioId;
  }

  /** Caja del alcance del usuario que es fondo fijo. */
  private async fondo(tx: TxEmpresa, cajaId: string) {
    const caja = await this.alcance.verificarCaja(tx, cajaId);
    if (!caja.fondoFijo) throw new BadRequestException('La caja no es un fondo fijo');
    if (!caja.activa) throw new BadRequestException('La caja está inactiva');
    return caja;
  }

  /** Rendición del alcance, bloqueada para el resto de la transacción. */
  private async bloqueada(tx: TxEmpresa, id: string): Promise<RendicionFondo> {
    const r = await tx.rendicionFondo.findUnique({ where: { id } });
    if (!r) throw new NotFoundException('Rendición no encontrada');
    await this.alcance.verificarCaja(tx, r.cajaId).catch(() => { throw new NotFoundException('Rendición no encontrada'); });
    await bloquear(tx, 'RendicionFondo', this.tenant.empresaId, [id]);
    return tx.rendicionFondo.findUniqueOrThrow({ where: { id } });
  }

  private async renglones(tx: TxEmpresa, d: DatosRendicion) {
    for (const r of d.renglones) await this.plan.verificarImputable(tx, r.cuentaContableId, 'cuentaContableId');
    const total = d.renglones.reduce((t, r) => t.plus(new D(r.importe).toDecimalPlaces(2)), new D(0));
    const datos = d.renglones.map((r, orden) => ({
      empresaId: this.tenant.empresaId, orden, fecha: r.fecha, cuentaContableId: r.cuentaContableId, concepto: r.concepto,
      proveedor: r.proveedor || null, comprobante: r.comprobante || null, importe: new D(r.importe).toDecimalPlaces(2),
    }));
    return { total, datos };
  }

  crear(d: DatosRendicion) {
    return this.tenant.transaccion(async (tx) => {
      await this.fondo(tx, d.cajaId);
      const { total, datos } = await this.renglones(tx, d);
      const numero = await this.numeracion.siguiente(tx, 'RFF', 0);
      const r = await tx.rendicionFondo.create({
        data: { empresaId: this.tenant.empresaId, numero, cajaId: d.cajaId, fecha: d.fecha, total, creadoPor: this.usuario(), renglones: { create: datos } },
      });
      await this.auditoria.registrar(tx, { entidad: 'RendicionFondo', entidadId: r.id, accion: 'CREAR', datos: { numero, total: total.toString() } });
      return r;
    });
  }

  editar(id: string, d: DatosRendicion) {
    return this.tenant.transaccion(async (tx) => {
      const r = await this.bloqueada(tx, id);
      if (r.estado !== 'BORRADOR') throw new BadRequestException('Solo se modifica una rendición en borrador');
      await this.fondo(tx, d.cajaId);
      const { total, datos } = await this.renglones(tx, d);
      await tx.rendicionFondoRenglon.deleteMany({ where: { rendicionId: id } });
      await tx.rendicionFondoRenglon.createMany({ data: datos.map((x) => ({ ...x, rendicionId: id })) });
      const nueva = await tx.rendicionFondo.update({ where: { id }, data: { cajaId: d.cajaId, fecha: d.fecha, total, modificadoPor: this.usuario() } });
      await this.auditoria.registrar(tx, { entidad: 'RendicionFondo', entidadId: id, accion: 'MODIFICAR', datos: { total: total.toString() } });
      return nueva;
    });
  }

  private cambiar(id: string, desde: EstadoRendicionFondo, data: Prisma.RendicionFondoUpdateInput, mensaje: string, datos: Record<string, unknown>) {
    return this.tenant.transaccion(async (tx) => {
      const r = await this.bloqueada(tx, id);
      if (r.estado !== desde) throw new BadRequestException(mensaje);
      const nueva = await tx.rendicionFondo.update({ where: { id }, data });
      await this.auditoria.registrar(tx, { entidad: 'RendicionFondo', entidadId: id, accion: 'MODIFICAR', datos });
      return nueva;
    });
  }

  presentar(id: string) {
    return this.cambiar(id, 'BORRADOR', { estado: 'PRESENTADA', motivoRechazo: null, presentadoPor: this.usuario() }, 'La rendición no está en borrador', { presentada: true });
  }

  rechazar(id: string, motivo: string) {
    return this.cambiar(id, 'PRESENTADA', { estado: 'BORRADOR', motivoRechazo: motivo }, 'La rendición no está presentada', { rechazo: motivo });
  }

  /** Aprueba: asiento de gastos contra la caja y egreso de la caja por el total. */
  aprobar(id: string) {
    return this.tenant.transaccion(async (tx) => {
      const empresaId = this.tenant.empresaId;
      const r = await this.bloqueada(tx, id);
      if (r.estado !== 'PRESENTADA') throw new BadRequestException('La rendición no está presentada');
      const u = this.usuario();
      if ([r.creadoPor, r.modificadoPor, r.presentadoPor].includes(u)) throw new BadRequestException('No puede aprobar una rendición que cargó, modificó o presentó');
      const caja = await this.fondo(tx, r.cajaId);
      await verificarCajaAbierta(tx, empresaId, caja.id, r.fecha);
      if (r.total.gt(await disponibleCaja(tx, caja.id, r.fecha))) throw new BadRequestException(SALDO_INSUFICIENTE);
      const items = await tx.rendicionFondoRenglon.findMany({ where: { rendicionId: id }, orderBy: { orden: 'asc' } });
      const porCuenta = new Map<string, Dec>();
      for (const i of items) porCuenta.set(i.cuentaContableId, (porCuenta.get(i.cuentaContableId) ?? new D(0)).plus(i.importe));
      const renglones: RenglonAsiento[] = [];
      let totalPesos = new D(0);
      for (const [cuentaContableId, importe] of porCuenta) {
        const pesos = await aPesos(tx, caja.monedaCodigo, importe, r.fecha);
        totalPesos = totalPesos.plus(pesos);
        renglones.push({ cuentaContableId, debe: pesos.toFixed(2) });
      }
      renglones.push({ cuentaContableId: caja.cuentaContableId, haber: totalPesos.toFixed(2) });
      await registrarMovimiento(tx, empresaId, { fecha: r.fecha, tipo: 'EGRESO', cajaId: caja.id, monedaCodigo: caja.monedaCodigo, importe: r.total, origenTipo: ORIGEN_RENDICION, origenId: id });
      const asiento = await this.asientos.generar(tx, { fecha: r.fecha, descripcion: `Rendición de fondo fijo ${r.numero} (${caja.nombre})`, origenTipo: ORIGEN_RENDICION, origenId: id, renglones });
      const nueva = await tx.rendicionFondo.update({ where: { id }, data: { estado: 'APROBADA', asientoId: asiento.id, aprobadoPor: this.usuario(), aprobadoEn: new Date() } });
      await this.auditoria.registrar(tx, { entidad: 'RendicionFondo', entidadId: id, accion: 'APROBAR', datos: { numero: r.numero } });
      return nueva;
    });
  }

  /** Repone el fondo por el total rendido con una transferencia interna desde un banco u otra caja de la misma moneda. */
  reponer(id: string, d: DatosReposicion) {
    return this.tenant.transaccion(async (tx) => {
      const r = await this.bloqueada(tx, id);
      if (r.estado !== 'APROBADA') throw new BadRequestException('Solo se repone una rendición aprobada');
      if (r.transferenciaId) throw new BadRequestException('La rendición ya fue repuesta');
      const caja = await this.fondo(tx, r.cajaId);
      const moneda = d.origen.cuentaBancariaId
        ? (await tx.cuentaBancaria.findUnique({ where: { id: d.origen.cuentaBancariaId } }))?.monedaCodigo
        : (await tx.caja.findUnique({ where: { id: d.origen.cajaId! } }))?.monedaCodigo;
      if (moneda && moneda !== caja.monedaCodigo) throw new BadRequestException('La reposición debe salir de una cuenta o caja en la misma moneda que el fondo');
      const t = await this.bancos.transferenciaEnTx(tx, {
        fecha: d.fecha, origen: d.origen, destino: { cajaId: caja.id }, importeOrigen: Number(r.total), importeDestino: Number(r.total), concepto: `Reposición de fondo fijo - rendición ${r.numero}`,
      });
      const nueva = await tx.rendicionFondo.update({ where: { id }, data: { transferenciaId: t.id } });
      await this.auditoria.registrar(tx, { entidad: 'RendicionFondo', entidadId: id, accion: 'MODIFICAR', datos: { reposicion: t.numero } });
      return nueva;
    });
  }

  anular(id: string, motivo: string) {
    return this.tenant.transaccion(async (tx) => {
      const r = await this.bloqueada(tx, id);
      if (r.estado === 'ANULADA') throw new BadRequestException('La rendición ya está anulada');
      if (r.estado !== 'APROBADA') {
        // Borrador o presentada: se descarta sin asiento ni movimientos.
        const descartada = await tx.rendicionFondo.update({ where: { id }, data: { estado: 'ANULADA', motivoAnulacion: motivo } });
        await this.auditoria.registrar(tx, { entidad: 'RendicionFondo', entidadId: id, accion: 'ANULAR', datos: { motivo } });
        return descartada;
      }
      if (r.transferenciaId) throw new BadRequestException('La rendición ya fue repuesta: corrija el error con un asiento manual');
      await anularMovimientos(tx, ORIGEN_RENDICION, id);
      const fecha = hoy() < r.fecha ? r.fecha : hoy();
      await this.asientos.contraasiento(tx, r.asientoId!, fecha, `Anulación de la rendición de fondo fijo ${r.numero} - ${motivo}`);
      const nueva = await tx.rendicionFondo.update({ where: { id }, data: { estado: 'ANULADA', motivoAnulacion: motivo } });
      await this.auditoria.registrar(tx, { entidad: 'RendicionFondo', entidadId: id, accion: 'ANULAR', datos: { motivo } });
      return nueva;
    });
  }

  async listar(q: { pagina?: string; porPagina?: string; cajaId?: string; estado?: string }) {
    const db = this.tenant.db;
    const cajas = await this.alcance.cajasVisibles(db);
    const where: Prisma.RendicionFondoWhereInput = {
      cajaId: q.cajaId ? (cajas && !cajas.includes(q.cajaId) ? { in: [] } : q.cajaId) : cajas ? { in: cajas } : undefined,
      estado: q.estado && ESTADOS.includes(q.estado as EstadoRendicionFondo) ? (q.estado as EstadoRendicionFondo) : undefined,
    };
    const [items, total] = await Promise.all([
      db.rendicionFondo.findMany({ where, orderBy: [{ fecha: 'desc' }, { numero: 'desc' }], ...paginacion(q) }),
      db.rendicionFondo.count({ where }),
    ]);
    return { items, total };
  }

  async obtener(id: string) {
    const db = this.tenant.db;
    const r = await db.rendicionFondo.findUnique({ where: { id }, include: { renglones: { orderBy: { orden: 'asc' } } } });
    if (!r) throw new NotFoundException('Rendición no encontrada');
    const caja = await this.alcance.verificarCaja(db, r.cajaId).catch(() => { throw new NotFoundException('Rendición no encontrada'); });
    return { ...r, caja: { id: caja.id, nombre: caja.nombre, monedaCodigo: caja.monedaCodigo } };
  }

  /** Estado de cada fondo fijo: monto asignado, efectivo, rendido pendiente de reponer y diferencia sin explicar. */
  async resumen() {
    const db = this.tenant.db;
    const cajas = await db.caja.findMany({ where: { fondoFijo: true, ...this.alcance.filtroCajas() }, orderBy: { nombre: 'asc' } });
    const res = [];
    for (const c of cajas) {
      const saldo = await saldoCaja(db, c.id);
      const pend = await db.rendicionFondo.aggregate({ where: { cajaId: c.id, estado: 'APROBADA', transferenciaId: null }, _sum: { total: true } });
      const pendienteReponer = pend._sum.total ?? new D(0);
      const montoFondo = c.montoFondo ?? new D(0);
      res.push({
        cajaId: c.id, nombre: c.nombre, monedaCodigo: c.monedaCodigo, responsableId: c.responsableId, montoFondo: montoFondo.toString(),
        saldo: saldo.toString(), pendienteReponer: pendienteReponer.toString(), diferencia: montoFondo.minus(saldo).minus(pendienteReponer).toString(),
        presentadas: await db.rendicionFondo.count({ where: { cajaId: c.id, estado: 'PRESENTADA' } }),
      });
    }
    return res;
  }
}
