import { movimientosSalida, verificarSeriesUnicas } from '../../stock/lotes/lotes';
import { zLotesSalida, zSeries } from '../../stock/documentos/dto';
import { ConfigStockService } from '../../stock/config-stock.service';
import type { Movimiento } from '../../stock/motor';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { hoyEn, ZONA_ARGENTINA } from '@gestion/shared';
import type { Remito, RemitoRenglon } from '@prisma/client';
import { ClsService } from 'nestjs-cls';
import { z } from 'zod';
import { AuditoriaService } from '../../auditoria/auditoria.service';
import { AsientosService } from '../../contabilidad/asientos/asientos.service';
import { CLAVE_CONTEXTO, ContextoRequest } from '../../contexto/contexto';
import { NumeracionService } from '../../numeracion/numeracion.service';
import { TenantPrisma, TxEmpresa } from '../../prisma/tenant-prisma.service';
import { contabilizarRegularizacion, Partida, revertirOrigen } from '../../stock/documentos/documentos.service';
import { valorSalida } from '../../stock/compras-stock';
import { MotorStock } from '../../stock/motor';
import { D, Dec } from '../../tesoreria/operaciones/tesoreria-comun';
import { PreciosService } from '../../ventas/precios/precios.service';
import { CotService } from '../../ventas/remitos/cot/cot.service';
import { esquemaTraslado, guardarTraslado } from '../../ventas/remitos/cot/traslado';
import { numeroRemito } from '../../ventas/remitos/remitos.service';
import { bloquear, zFecha } from '../comun';
import { ConfigComprasService } from '../config/config-compras.service';

export const ORIGEN_DEVOLUCION_PROVEEDOR = 'DEVOLUCION_PROVEEDOR';
export const ORIGEN_CIERRE_DEVOLUCION = 'DEVOLUCION_PROVEEDOR_CIERRE';

export const esquemaDevolucionProveedor = z.object({
  terceroId: z.string().uuid('Indique el proveedor'),
  puntoVentaId: z.string().uuid('Indique el punto de venta'),
  depositoId: z.string().uuid('Indique el depósito'),
  fecha: zFecha,
  observaciones: z.string().trim().max(1000).nullish(),
  traslado: esquemaTraslado.nullish(),
  renglones: z.array(z.object({ articuloId: z.string().uuid('Indique el artículo'), cantidad: z.number().gt(0, 'Debe ser mayor a cero'), lotes: zLotesSalida, series: zSeries })).min(1, 'La devolución debe tener al menos un renglón'),
});
export type DatosDevolucionProveedor = z.infer<typeof esquemaDevolucionProveedor>;
export const esquemaMotivo = z.object({ motivo: z.string().trim().min(1, 'Indique el motivo') });

export type SituacionDevolucion = 'PENDIENTE' | 'ACREDITADA' | 'CERRADA' | 'ANULADA';

export function situacion(r: Remito & { renglones: RemitoRenglon[] }): SituacionDevolucion {
  if (r.estado === 'ANULADO') return 'ANULADA';
  if (r.estado === 'CERRADO') return 'CERRADA';
  return r.renglones.every((x) => new D(x.cantidadAcreditada).gte(x.cantidadAAcreditar)) ? 'ACREDITADA' : 'PENDIENTE';
}

/** E60: remito de devolución física al proveedor (spec §2). */
@Injectable()
export class DevolucionesProveedorService {
  constructor(
    private readonly tenant: TenantPrisma,
    private readonly motor: MotorStock,
    private readonly asientos: AsientosService,
    private readonly conceptos: ConfigComprasService,
    private readonly numeracion: NumeracionService,
    private readonly auditoria: AuditoriaService,
    private readonly cls: ClsService,
    private readonly precios: PreciosService,
    private readonly cot: CotService,
    private readonly configStock: ConfigStockService,
  ) {}

  async obtener(id: string, tx: TxEmpresa = this.tenant.db) {
    const r = await tx.remito.findUnique({ where: { id }, include: { renglones: { orderBy: { orden: 'asc' } } } });
    if (!r || r.tipo !== 'DEVOLUCION_PROVEEDOR') throw new NotFoundException('Devolución no encontrada');
    const t = await tx.tercero.findUnique({ where: { id: r.terceroId } });
    return { ...r, numeroTexto: numeroRemito(r.puntoVenta, r.numero), proveedor: t?.razonSocial ?? '', situacion: situacion(r) };
  }

  async listar(q: { terceroId?: string; pendientes?: string }) {
    const db = this.tenant.db;
    const rs = await db.remito.findMany({ where: { tipo: 'DEVOLUCION_PROVEEDOR', terceroId: q.terceroId || undefined }, include: { renglones: { orderBy: { orden: 'asc' } } }, orderBy: [{ fecha: 'desc' }, { numero: 'desc' }], take: 300 });
    const terceros = new Map((await db.tercero.findMany({ where: { id: { in: rs.map((r) => r.terceroId) } } })).map((t) => [t.id, t.razonSocial]));
    return rs
      .map((r) => ({ ...r, numeroTexto: numeroRemito(r.puntoVenta, r.numero), proveedor: terceros.get(r.terceroId) ?? '', situacion: situacion(r) }))
      .filter((r) => !q.pendientes || r.situacion === 'PENDIENTE');
  }

  /** Renglones con lo pendiente de nota de crédito, al costo de salida. */
  async pendientesAcreditar(terceroId: string) {
    const rs = await this.tenant.db.remitoRenglon.findMany({ where: { remito: { terceroId, tipo: 'DEVOLUCION_PROVEEDOR', estado: 'CONFIRMADO' } }, include: { remito: true }, orderBy: [{ remito: { numero: 'asc' } }, { orden: 'asc' }] });
    return rs.filter((r) => new D(r.cantidadAAcreditar).gt(r.cantidadAcreditada)).map((r) => ({
      remitoRenglonId: r.id, remitoId: r.remitoId, numero: numeroRemito(r.remito.puntoVenta, r.remito.numero), fecha: r.remito.fecha, articuloId: r.articuloId, descripcion: r.descripcion,
      cantidad: new D(r.cantidad).toString(), pendiente: new D(r.cantidadAAcreditar).minus(r.cantidadAcreditada).toString(), costoUnitario: new D(r.costoUnitario ?? 0).toString(),
    }));
  }

  async crear(d: DatosDevolucionProveedor) {
    const r = await this.crearEnTx(d);
    if (r.cotEstado !== 'SIN_PEDIR' || !(await this.tenant.db.configCot.findFirst())?.pedirAlConfirmar) return r;
    try {
      await this.cot.pedir(r.id);
    } catch {
      // El estado del COT (PENDIENTE o el motivo) quedó registrado
    }
    return { ...r, ...(await this.obtener(r.id)) };
  }

  private crearEnTx(d: DatosDevolucionProveedor) {
    return this.tenant.transaccion(async (tx) => {
      const empresaId = this.tenant.empresaId;
      const pv = await tx.puntoVenta.findUnique({ where: { id: d.puntoVentaId } });
      if (!pv) throw new BadRequestException('Punto de venta inexistente');
      if (!(await tx.deposito.findUnique({ where: { id: d.depositoId } }))) throw new BadRequestException('Depósito inexistente');
      const tercero = await tx.tercero.findUnique({ where: { id: d.terceroId } });
      if (!tercero || !tercero.esProveedor || !tercero.activo) throw new BadRequestException('Proveedor inexistente o inactivo');
      const arts = new Map((await tx.articulo.findMany({ where: { id: { in: d.renglones.map((r) => r.articuloId) } } })).map((a) => [a.id, a]));
      for (const r of d.renglones) {
        const a = arts.get(r.articuloId);
        if (!a) throw new BadRequestException('Artículo inexistente');
        if (!a.controlaStock) throw new BadRequestException(`El artículo ${a.codigo} no controla stock: acredítelo con la nota de crédito`);
      }
      verificarSeriesUnicas(d.renglones);
      const numero = await this.numeracion.siguiente(tx, 'REMITO_DEVOLUCION_PROVEEDOR', pv.numero);
      const remito = await tx.remito.create({
        data: {
          empresaId, tipo: 'DEVOLUCION_PROVEEDOR', numero, puntoVenta: pv.numero, terceroId: d.terceroId, fecha: d.fecha, depositoId: d.depositoId, observaciones: d.observaciones ?? null,
          creadoPor: this.cls.get<ContextoRequest>(CLAVE_CONTEXTO).usuarioId,
          renglones: { create: d.renglones.map((r, i) => ({ empresaId, orden: i, articuloId: r.articuloId, descripcion: arts.get(r.articuloId)!.descripcion, cantidad: r.cantidad, cantidadAAcreditar: r.cantidad })) },
        },
        include: { renglones: { orderBy: { orden: 'asc' } } },
      });
      // Salida al costo promedio (el modo de stock se aplica como en las demás salidas)
      // E61b: un movimiento por lote o serie (sin lotes: la propuesta FEFO)
      const vencidos = (await this.configStock.modoVencidos(tx)) === 'AVISAR';
      const tomados = new Map<string, Dec>();
      const movs: Movimiento[] = [];
      for (const r of remito.renglones)
        movs.push(...(await movimientosSalida(tx, empresaId, arts.get(r.articuloId!)!, {
          fecha: d.fecha, articuloId: r.articuloId!, depositoId: d.depositoId, cantidad: new D(r.cantidad).neg(), tipo: 'DEVOLUCION_COMPRA', origenTipo: ORIGEN_DEVOLUCION_PROVEEDOR, origenId: remito.id, origenRenglonId: r.id,
        }, d.renglones[r.orden], vencidos, tomados)));
      const res = await this.motor.moverVarios(tx, movs);
      const [merc, transito, cmv] = await Promise.all([this.conceptos.cuenta(tx, 'MERCADERIAS'), this.conceptos.cuenta(tx, 'MERCADERIA_A_ACREDITAR'), this.conceptos.cuenta(tx, 'COSTO_MERCADERIAS_VENDIDAS')]);
      const p = new Partida();
      let total = new D(0);
      const porRenglon = new Map<string, Dec>();
      for (const [i, x] of res.entries()) {
        const importe = x.importe.neg();
        total = total.plus(importe);
        porRenglon.set(movs[i].origenRenglonId!, (porRenglon.get(movs[i].origenRenglonId!) ?? new D(0)).plus(importe));
        p.agregar(transito, importe);
        p.agregar(merc, x.importe.plus(x.regularizacion));
        p.agregar(cmv, x.regularizacion.neg());
      }
      // Costo de salida del renglón (todos sus lotes)
      for (const r of remito.renglones) {
        const importe = porRenglon.get(r.id) ?? new D(0);
        await tx.remitoRenglon.update({ where: { id: r.id }, data: { costoUnitario: importe.div(r.cantidad).toDecimalPlaces(6), importe } });
      }
      const rs = p.renglones();
      const asientoId = rs.length
        ? (await this.asientos.generar(tx, { fecha: d.fecha, descripcion: `Devolución al proveedor - ${numeroRemito(pv.numero, numero)} - ${tercero.razonSocial}`, origenTipo: ORIGEN_DEVOLUCION_PROVEEDOR, origenId: remito.id, renglones: rs })).id
        : null;
      if (asientoId) await tx.remito.update({ where: { id: remito.id }, data: { asientoId } });
      // E57: traslado (destino propuesto: el domicilio de entrega del proveedor); el importe declarado es el costo de la salida
      await guardarTraslado(tx, this.precios, remito.id, { ...(d.traslado ?? {}), importeDeclarado: d.traslado?.importeDeclarado ?? Number(total) }, true);
      await this.auditoria.registrar(tx, { entidad: 'Remito', entidadId: remito.id, accion: 'CREAR', datos: { devolucionProveedor: numeroRemito(pv.numero, numero) } });
      return { ...(await this.obtener(remito.id, tx)), advertencias: res.map((x) => x.advertencia).filter((x): x is string => !!x) };
    });
  }

  /** Bloquea la devolución y sus renglones y la devuelve confirmada. */
  private async bloquearConfirmada(tx: TxEmpresa, id: string) {
    await this.obtener(id, tx);
    await bloquear(tx, 'Remito', this.tenant.empresaId, [id]);
    await bloquear(tx, 'RemitoRenglon', this.tenant.empresaId, (await tx.remitoRenglon.findMany({ where: { remitoId: id }, select: { id: true } })).map((x) => x.id));
    const r = await this.obtener(id, tx);
    if (r.estado === 'ANULADO') throw new ConflictException('La devolución ya está anulada');
    if (r.estado === 'CERRADO') throw new BadRequestException('La devolución está cerrada');
    return r;
  }

  async anular(id: string, motivo: string) {
    const r = await this.tenant.transaccion(async (tx) => {
      const r = await this.bloquearConfirmada(tx, id);
      if (r.renglones.some((x) => new D(x.cantidadAcreditada).gt(0))) throw new BadRequestException('La devolución tiene notas de crédito: anúlelas primero');
      const hoy = new Date(`${hoyEn(ZONA_ARGENTINA)}T00:00:00Z`);
      const res = await revertirOrigen(tx, this.motor, ORIGEN_DEVOLUCION_PROVEEDOR, id, hoy);
      const contra = r.asientoId ? await this.asientos.contraasiento(tx, r.asientoId, hoy, `Anulación de la devolución al proveedor ${r.numeroTexto}: ${motivo}`) : null;
      await contabilizarRegularizacion(tx, this.asientos, this.conceptos, res, { fecha: hoy, descripcion: `Regularización de stock - anulación de la devolución ${r.numeroTexto}`, origenTipo: ORIGEN_DEVOLUCION_PROVEEDOR, origenId: id });
      await tx.remito.update({ where: { id }, data: { estado: 'ANULADO', motivoAnulacion: motivo, asientoAnulacionId: contra?.id ?? null } });
      await this.auditoria.registrar(tx, { entidad: 'Remito', entidadId: id, accion: 'ANULAR', datos: { motivo, devolucionProveedor: true } });
      return this.obtener(id, tx);
    });
    return r.cot && r.cotEstado === 'OTORGADO' ? { ...r, advertencias: [`Anule también el COT ${r.cot} en la web de ARBA`] } : r;
  }

  /** Lo que el proveedor no va a acreditar (repone o rechaza): el pendiente pasa al costo de lo vendido (spec §2). */
  cerrar(id: string, motivo: string) {
    return this.tenant.transaccion(async (tx) => {
      const r = await this.bloquearConfirmada(tx, id);
      const valor = r.renglones.reduce((s, x) => s.plus(new D(x.importe ?? 0).minus(valorSalida(x, new D(x.cantidadAcreditada)))), new D(0));
      if (r.situacion !== 'PENDIENTE') throw new BadRequestException('La devolución no tiene pendiente de nota de crédito');
      const hoy = new Date(`${hoyEn(ZONA_ARGENTINA)}T00:00:00Z`);
      if (!valor.isZero()) {
        const [transito, cmv] = await Promise.all([this.conceptos.cuenta(tx, 'MERCADERIA_A_ACREDITAR'), this.conceptos.cuenta(tx, 'COSTO_MERCADERIAS_VENDIDAS')]);
        const p = new Partida();
        p.agregar(cmv, valor);
        p.agregar(transito, valor.neg());
        await this.asientos.generar(tx, { fecha: hoy, descripcion: `Cierre de la devolución al proveedor ${r.numeroTexto}: ${motivo}`, origenTipo: ORIGEN_CIERRE_DEVOLUCION, origenId: id, renglones: p.renglones() });
      }
      await tx.remito.update({ where: { id }, data: { estado: 'CERRADO', motivoAnulacion: motivo } });
      await this.auditoria.registrar(tx, { entidad: 'Remito', entidadId: id, accion: 'MODIFICAR', datos: { cierre: motivo } });
      return this.obtener(id, tx);
    });
  }
}
