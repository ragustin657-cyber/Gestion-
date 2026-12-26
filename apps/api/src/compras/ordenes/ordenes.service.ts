import { verificarDeEmpresa } from '../../comun/de-empresa';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { EstadoOC, Prisma } from '@prisma/client';
import { ClsService } from 'nestjs-cls';
import { calcularTotales, importeRenglon } from '@gestion/shared';
import { AuditoriaService } from '../../auditoria/auditoria.service';
import { paginacion } from '../../comun/paginado';
import { CLAVE_CONTEXTO, ContextoRequest } from '../../contexto/contexto';
import { MonedasService } from '../../monedas/monedas.service';
import { NumeracionService } from '../../numeracion/numeracion.service';
import { TenantPrisma, TxEmpresa } from '../../prisma/tenant-prisma.service';
import { AprobacionesService } from '../../aprobaciones/aprobaciones.service';
import { circuitoPara, nivelActual } from '../../aprobaciones/motor';
import { Circuito } from '../../aprobaciones/tipos';
import { bloquear, errorTransicion } from '../comun';
import { ConfigComprasService } from '../config/config-compras.service';
import { DatosOC } from './dto';
import { pdfOrdenCompra } from './oc-pdf';
import { exigirMoneda } from '../../monedas/habilitadas';

const D = Prisma.Decimal;
const INCLUIR = {
  renglones: { orderBy: { orden: 'asc' as const } },
  tercero: { select: { id: true, razonSocial: true, cuit: true } },
};

export interface FiltroOC {
  /** E68: solo las pendientes que le toca firmar a quien pide */
  paraMi?: string;
  terceroId?: string;
  estado?: string;
  desde?: string;
  hasta?: string;
  pagina?: string;
  porPagina?: string;
}

@Injectable()
export class OrdenesService {
  constructor(
    private readonly tenant: TenantPrisma,
    private readonly auditoria: AuditoriaService,
    private readonly numeracion: NumeracionService,
    private readonly monedas: MonedasService,
    private readonly config: ConfigComprasService,
    private readonly cls: ClsService,
    private readonly aprobaciones: AprobacionesService,
  ) {}

  private get ctx() {
    return this.cls.get<ContextoRequest>(CLAVE_CONTEXTO);
  }

  async listar(f: FiltroOC) {
    const where: Prisma.OrdenCompraWhereInput = {
      terceroId: f.terceroId || undefined,
      estado: f.estado && f.estado in EstadoOC ? (f.estado as EstadoOC) : undefined,
      fecha: { gte: f.desde ? new Date(`${f.desde}T00:00:00Z`) : undefined, lte: f.hasta ? new Date(`${f.hasta}T00:00:00Z`) : undefined },
    };
    if (f.paraMi === 'true') return this.paraMi(f, where);
    const [items, total] = await Promise.all([
      this.tenant.db.ordenCompra.findMany({
        where, include: { tercero: { select: { razonSocial: true } } },
        orderBy: [{ fecha: 'desc' }, { creadoEn: 'desc' }], ...paginacion(f),
      }),
      this.tenant.db.ordenCompra.count({ where }),
    ]);
    return { items, total };
  }

  /**
   * E68: pendientes cuyo nivel actual puede firmar quien pide (misma regla que la firma), con los filtros de la lista.
   * Se evalúa con lo mínimo (circuito y creador) y se traen completas solo las de la página.
   */
  private async paraMi(f: FiltroOC, filtros: Prisma.OrdenCompraWhereInput) {
    const db = this.tenant.db;
    const pendientes = await db.ordenCompra.findMany({
      where: { ...filtros, estado: 'PENDIENTE_APROBACION', circuito: { not: Prisma.DbNull } },
      select: { id: true, circuito: true, creadoPor: true }, orderBy: [{ fecha: 'desc' }, { creadoEn: 'desc' }],
    });
    const firmantes = await this.aprobaciones.firmantes(db);
    const mias = pendientes.filter((o) => this.aprobaciones.evaluar(firmantes, o.circuito as Circuito, o.creadoPor, 'oc.aprobar').puede);
    const { skip, take } = paginacion(f);
    const pagina = mias.slice(skip, skip + take);
    const filas = await db.ordenCompra.findMany({ where: { id: { in: pagina.map((o) => o.id) } }, include: { tercero: { select: { razonSocial: true } } } });
    const porId = new Map(filas.map((o) => [o.id, o]));
    const items = pagina.map((o) => ({ ...porId.get(o.id)!, nivelActualNombre: (o.circuito as Circuito)[nivelActual(o.circuito as Circuito)].nombre }));
    return { items, total: mias.length };
  }

  /** Detalle para la pantalla: la orden con sus firmas (E68). */
  async detalle(id: string) {
    return this.conFirmas(this.tenant.db, await this.obtener(id));
  }

  async obtener(id: string, tx: TxEmpresa = this.tenant.db) {
    const oc = await tx.ordenCompra.findUnique({ where: { id }, include: INCLUIR });
    if (!oc) throw new NotFoundException('Orden de compra no encontrada');
    return {
      ...oc,
      renglones: oc.renglones.map((r) => ({ ...r, pendiente: r.cantidad.minus(r.cantidadRecibida) })),
    };
  }

  /** Valida el proveedor y arma renglones y totales calculados en el servidor. */
  private async preparar(tx: TxEmpresa, d: DatosOC) {
    await exigirMoneda(tx, d.monedaCodigo);
    const t = await tx.tercero.findUnique({ where: { id: d.terceroId } });
    if (!t || !t.esProveedor || !t.activo) throw new BadRequestException('El tercero no es un proveedor activo');
    // E36 (revisión): depósito, artículos y centros de costo de la empresa activa
    await verificarDeEmpresa(tx, [['deposito', d.depositoId], ...d.renglones.flatMap((r) => [['articulo', r.articuloId], ['centroCosto', r.centroCostoId]] as ['articulo' | 'centroCosto', string | null | undefined][])]);
    const renglones = d.renglones.map((r, i) => ({
      orden: i + 1, articuloId: r.articuloId ?? null, descripcion: r.descripcion, cantidad: r.cantidad,
      precioUnitario: r.precioUnitario, bonificacionPct: r.bonificacionPct, alicuotaIva: r.alicuotaIva,
      centroCostoId: r.centroCostoId ?? null, importe: importeRenglon(r),
    }));
    const tot = calcularTotales({ discriminaIva: true, renglones: renglones.map((r) => ({ importe: r.importe, alicuotaIva: r.alicuotaIva })) });
    return {
      cabecera: {
        terceroId: d.terceroId, fecha: d.fecha, fechaEntrega: d.fechaEntrega ?? null, depositoId: d.depositoId ?? null,
        monedaCodigo: d.monedaCodigo, diasPago: d.diasPago ?? t.diasPago, observaciones: d.observaciones ?? null,
        neto: tot.netoGravado, iva: tot.iva, total: tot.total,
      },
      renglones,
    };
  }

  crear(d: DatosOC) {
    return this.tenant.transaccion(async (tx) => {
      const { cabecera, renglones } = await this.preparar(tx, d);
      const oc = await tx.ordenCompra.create({
        data: {
          ...cabecera, empresaId: this.tenant.empresaId, creadoPor: this.ctx.usuarioId,
          renglones: { create: renglones.map((r) => ({ ...r, empresaId: this.tenant.empresaId })) },
        },
      });
      await this.auditoria.registrar(tx, { entidad: 'OrdenCompra', entidadId: oc.id, accion: 'CREAR' });
      return this.obtener(oc.id, tx);
    });
  }

  modificar(id: string, d: DatosOC) {
    return this.tenant.transaccion(async (tx) => {
      await this.obtener(id, tx);
      const { cabecera, renglones } = await this.preparar(tx, d);
      // Primero la cabecera, condicionada a BORRADOR: bloquea la fila y serializa contra confirmar
      const r = await tx.ordenCompra.updateMany({ where: { id, estado: 'BORRADOR' }, data: { ...cabecera, version: { increment: 1 } } });
      if (!r.count) throw new BadRequestException('Solo se pueden modificar órdenes en borrador');
      await tx.ordenCompraRenglon.deleteMany({ where: { ordenCompraId: id } });
      await tx.ordenCompraRenglon.createMany({ data: renglones.map((x) => ({ ...x, empresaId: this.tenant.empresaId, ordenCompraId: id })) });
      await this.auditoria.registrar(tx, { entidad: 'OrdenCompra', entidadId: id, accion: 'MODIFICAR' });
      return this.obtener(id, tx);
    });
  }

  eliminar(id: string) {
    return this.tenant.transaccion(async (tx) => {
      await this.obtener(id, tx);
      const r = await tx.ordenCompra.deleteMany({ where: { id, estado: 'BORRADOR' } });
      if (!r.count) throw new BadRequestException('Solo se pueden eliminar órdenes en borrador');
      await this.auditoria.registrar(tx, { entidad: 'OrdenCompra', entidadId: id, accion: 'ELIMINAR' });
      return { ok: true };
    });
  }

  /** Cambia el estado con bloqueo optimista (version) verificando el estado de origen. */
  private async transicion(tx: TxEmpresa, id: string, version: number, desde: EstadoOC[], data: Prisma.OrdenCompraUpdateManyMutationInput, mensaje: string) {
    const r = await tx.ordenCompra.updateMany({ where: { id, version, estado: { in: desde } }, data: { ...data, version: { increment: 1 } } });
    if (!r.count) errorTransicion(await tx.ordenCompra.findUnique({ where: { id }, select: { version: true } }), version, mensaje);
  }

  confirmar(id: string, version: number) {
    return this.tenant.transaccion(async (tx) => {
      const oc = await this.obtener(id, tx);
      const cotizacion = await this.monedas.cotizacion(oc.monedaCodigo, oc.fecha);
      const totalPesos = oc.total.mul(cotizacion).toDecimalPlaces(2);
      // E68: el tramo que le toca define los niveles de firma; sin tramo, se aprueba sola
      const circuito = circuitoPara(await this.aprobaciones.tramos(tx, 'OC'), totalPesos);
      const automatica = !circuito;
      const numero = await this.numeracion.siguiente(tx, 'OC', 1);
      await this.transicion(tx, id, version, ['BORRADOR'], {
        numero, cotizacion, totalPesos,
        estado: automatica ? 'APROBADA' : 'PENDIENTE_APROBACION',
        aprobadoPor: null, aprobadoEn: automatica ? new Date() : null, motivoRechazo: null,
        circuito: circuito ?? Prisma.DbNull,
      }, 'Solo se pueden confirmar órdenes en borrador');
      await this.auditoria.registrar(tx, { entidad: 'OrdenCompra', entidadId: id, accion: 'MODIFICAR', datos: { confirmada: true, numero } });
      if (automatica)
        await this.auditoria.registrar(tx, { entidad: 'OrdenCompra', entidadId: id, accion: 'APROBAR', datos: { automatica: true, totalPesos: totalPesos.toString() } });
      return this.conFirmas(tx, await this.obtener(id, tx));
    });
  }

  /** E68: firma el nivel actual; al firmar el último, la orden queda aprobada. */
  aprobar(id: string, version: number) {
    return this.tenant.transaccion(async (tx) => {
      const oc = await this.pendiente(tx, id, version);
      const f = await this.aprobaciones.firmar(tx, oc.circuito, oc.creadoPor, 'oc.aprobar');
      await this.transicion(tx, id, version, ['PENDIENTE_APROBACION'], {
        circuito: f.circuito,
        ...(f.completo ? { estado: 'APROBADA', aprobadoPor: this.ctx.usuarioId, aprobadoEn: new Date() } : {}),
      }, 'La orden no está pendiente de aprobación');
      await this.auditoria.registrar(tx, { entidad: 'OrdenCompra', entidadId: id, accion: 'APROBAR', datos: { nivel: f.nivel, ...(f.autoaprobacion ? { autoaprobacion: true } : {}) } });
      return this.conFirmas(tx, await this.obtener(id, tx));
    });
  }

  rechazar(id: string, version: number, motivo: string) {
    return this.tenant.transaccion(async (tx) => {
      const oc = await this.pendiente(tx, id, version);
      await this.aprobaciones.exigirFirmante(tx, oc.circuito, oc.creadoPor, 'oc.aprobar');
      await this.transicion(tx, id, version, ['PENDIENTE_APROBACION'], { estado: 'BORRADOR', motivoRechazo: motivo, circuito: Prisma.DbNull }, 'La orden no está pendiente de aprobación');
      await this.auditoria.registrar(tx, { entidad: 'OrdenCompra', entidadId: id, accion: 'MODIFICAR', datos: { rechazo: motivo } });
      return this.conFirmas(tx, await this.obtener(id, tx));
    });
  }

  /** Orden pendiente de aprobación en la versión pedida, con su circuito; si no, el error de transición de siempre. */
  private async pendiente(tx: TxEmpresa, id: string, version: number) {
    const oc = await this.obtener(id, tx);
    if (oc.version !== version || oc.estado !== 'PENDIENTE_APROBACION' || !oc.circuito) errorTransicion(oc, version, 'La orden no está pendiente de aprobación');
    return { ...oc, circuito: oc.circuito as Circuito };
  }

  /** E68: la orden con sus firmas, el nivel actual y si quien mira puede firmar. */
  async conFirmas<T extends { circuito: Prisma.JsonValue; creadoPor: string }>(tx: TxEmpresa, oc: T) {
    return { ...oc, ...(await this.aprobaciones.detalle(tx, oc.circuito as Circuito | null, oc.creadoPor, 'oc.aprobar')) };
  }

  /** E143: bloquea los renglones de la OC, igual que una recepción antes de leer el estado, para serializar anular y cerrar con recibir. */
  private async bloquearRenglones(tx: TxEmpresa, id: string) {
    const ids = (await tx.ordenCompraRenglon.findMany({ where: { ordenCompraId: id }, select: { id: true } })).map((r) => r.id);
    await bloquear(tx, 'OrdenCompraRenglon', this.tenant.empresaId, ids);
  }

  anular(id: string, version: number, motivo: string) {
    return this.tenant.transaccion(async (tx) => {
      await this.bloquearRenglones(tx, id);
      const oc = await this.obtener(id, tx);
      if (oc.estado === 'BORRADOR') throw new BadRequestException('Los borradores se eliminan, no se anulan');
      if (oc.renglones.some((r) => r.cantidadRecibida.gt(0) || r.cantidadFacturada.gt(0)))
        throw new BadRequestException('La orden tiene recepciones o facturas: no se puede anular');
      await this.transicion(tx, id, version, ['PENDIENTE_APROBACION', 'APROBADA'], { estado: 'ANULADA', motivoAnulacion: motivo }, 'La orden no se puede anular en su estado actual');
      await this.auditoria.registrar(tx, { entidad: 'OrdenCompra', entidadId: id, accion: 'ANULAR', datos: { motivo } });
      return this.obtener(id, tx);
    });
  }

  cerrar(id: string, version: number, motivo?: string | null) {
    return this.tenant.transaccion(async (tx) => {
      await this.bloquearRenglones(tx, id);
      await this.transicion(tx, id, version, ['APROBADA', 'PARCIALMENTE_RECIBIDA'], { estado: 'CUMPLIDA', cerradaEn: new Date(), cerradaPor: this.ctx.usuarioId }, 'Solo se pueden cerrar órdenes aprobadas o parcialmente recibidas');
      await this.auditoria.registrar(tx, { entidad: 'OrdenCompra', entidadId: id, accion: 'MODIFICAR', datos: { cierre: true, motivo } });
      return this.obtener(id, tx);
    });
  }

  /** PDF de una OC confirmada. */
  async pdf(id: string): Promise<{ nombre: string; contenido: Buffer }> {
    const oc = await this.obtener(id);
    if (oc.numero === null) throw new BadRequestException('La orden no está confirmada');
    const empresa = await this.tenant.db.empresa.findUniqueOrThrow({ where: { id: this.tenant.empresaId } });
    const f = (d: Date | null) => (d ? d.toISOString().slice(0, 10).split('-').reverse().join('/') : null);
    const numero = `${String(oc.puntoVenta).padStart(4, '0')}-${String(oc.numero).padStart(8, '0')}`;
    const contenido = await pdfOrdenCompra({
      empresa: { razonSocial: empresa.razonSocial, cuit: empresa.cuit, domicilio: empresa.domicilio },
      proveedor: { razonSocial: oc.tercero.razonSocial, cuit: oc.tercero.cuit }, numero, fecha: f(oc.fecha)!, fechaEntrega: f(oc.fechaEntrega),
      moneda: oc.monedaCodigo, observaciones: oc.observaciones,
      renglones: oc.renglones.map((r) => ({
        descripcion: r.descripcion, cantidad: r.cantidad.toString(), precioUnitario: r.precioUnitario.toString(),
        bonificacionPct: r.bonificacionPct.toString(), alicuotaIva: r.alicuotaIva.toString(), importe: r.importe.toString(),
      })),
      neto: oc.neto.toString(), iva: oc.iva.toString(), total: oc.total.toString(),
    });
    return { nombre: `orden-compra-${numero}.pdf`, contenido };
  }

  /** Renglones de OC aprobadas con saldo por recibir. */
  async pendientesRecibir(terceroId?: string) {
    const filas = await this.tenant.db.ordenCompraRenglon.findMany({
      where: { ordenCompra: { estado: { in: ['APROBADA', 'PARCIALMENTE_RECIBIDA'] }, terceroId: terceroId || undefined } },
      include: { ordenCompra: { select: { id: true, numero: true, fechaEntrega: true, terceroId: true, monedaCodigo: true } } },
      orderBy: [{ ordenCompra: { numero: 'asc' } }, { orden: 'asc' }],
    });
    return filas
      .filter((r) => r.cantidad.gt(r.cantidadRecibida))
      .map((r) => ({
        ordenCompraRenglonId: r.id, ordenCompraId: r.ordenCompraId, ocNumero: r.ordenCompra.numero, terceroId: r.ordenCompra.terceroId,
        fechaEntrega: r.ordenCompra.fechaEntrega, monedaCodigo: r.ordenCompra.monedaCodigo, articuloId: r.articuloId, descripcion: r.descripcion,
        precioUnitario: r.precioUnitario, bonificacionPct: r.bonificacionPct, alicuotaIva: r.alicuotaIva, centroCostoId: r.centroCostoId,
        cantidad: r.cantidad, recibido: r.cantidadRecibida, facturado: r.cantidadFacturada, pendiente: r.cantidad.minus(r.cantidadRecibida),
      }));
  }

  /** Renglones de OC aprobadas con cantidad pendiente de facturar (para servicios sin recepción). */
  async pendientesFacturar(terceroId?: string) {
    const filas = await this.tenant.db.ordenCompraRenglon.findMany({
      where: { ordenCompra: { estado: { in: ['APROBADA', 'PARCIALMENTE_RECIBIDA', 'CUMPLIDA'] }, terceroId: terceroId || undefined } },
      include: { ordenCompra: { select: { id: true, numero: true, terceroId: true, monedaCodigo: true, cotizacion: true } } },
      orderBy: [{ ordenCompra: { numero: 'asc' } }, { orden: 'asc' }],
    });
    return filas
      .filter((r) => r.cantidad.gt(r.cantidadFacturada))
      .map((r) => ({
        ordenCompraRenglonId: r.id, ordenCompraId: r.ordenCompraId, ocNumero: r.ordenCompra.numero, terceroId: r.ordenCompra.terceroId,
        monedaCodigo: r.ordenCompra.monedaCodigo, cotizacion: r.ordenCompra.cotizacion, articuloId: r.articuloId, descripcion: r.descripcion, precioUnitario: r.precioUnitario,
        bonificacionPct: r.bonificacionPct, alicuotaIva: r.alicuotaIva, centroCostoId: r.centroCostoId,
        cantidad: r.cantidad, facturado: r.cantidadFacturada, pendiente: r.cantidad.minus(r.cantidadFacturada),
      }));
  }

  /** Recalcula el estado según lo recibido (usado por recepciones y sus anulaciones). */
  async recalcularEstado(tx: TxEmpresa, ordenCompraId: string): Promise<void> {
    const oc = await tx.ordenCompra.findUnique({ where: { id: ordenCompraId }, include: { renglones: true } });
    // Una OC cerrada a mano queda cumplida aunque luego se anulen recepciones
    if (!oc || oc.cerradaEn || !['APROBADA', 'PARCIALMENTE_RECIBIDA', 'CUMPLIDA'].includes(oc.estado)) return;
    const todo = oc.renglones.every((r) => r.cantidadRecibida.gte(r.cantidad));
    const algo = oc.renglones.some((r) => r.cantidadRecibida.gt(0));
    const estado: EstadoOC = todo ? 'CUMPLIDA' : algo ? 'PARCIALMENTE_RECIBIDA' : 'APROBADA';
    if (estado !== oc.estado) await tx.ordenCompra.update({ where: { id: oc.id }, data: { estado, version: { increment: 1 } } });
  }
}

export { D };
