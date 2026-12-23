import { ConfigStockService } from '../../stock/config-stock.service';
import { conControl, devolvibles, movimientosDevolucion, movimientosSalida, textoLotes, verificarSeriesUnicas } from '../../stock/lotes/lotes';
import type { Movimiento } from '../../stock/motor';
import { avisosDisponible } from '../../stock/reservas';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { hoyEn, formatearCuit, ZONA_ARGENTINA } from '@gestion/shared';
import { ClsService } from 'nestjs-cls';
import { AuditoriaService } from '../../auditoria/auditoria.service';
import { bloquear } from '../../compras/comun';
import { ConfigComprasService } from '../../compras/config/config-compras.service';
import { AsientosService } from '../../contabilidad/asientos/asientos.service';
import { CLAVE_CONTEXTO, ContextoRequest } from '../../contexto/contexto';
import { NumeracionService } from '../../numeracion/numeracion.service';
import { TenantPrisma, TxEmpresa } from '../../prisma/tenant-prisma.service';
import { contabilizarRegularizacion, Partida, revertirOrigen } from '../../stock/documentos/documentos.service';
import { MotorStock } from '../../stock/motor';
import { D, Dec } from '../../tesoreria/operaciones/tesoreria-comun';
import { pdfDocumento } from '../pedidos/pdf-pedido';
import { PedidosService } from '../pedidos/pedidos.service';
import { PreciosService } from '../precios/precios.service';
import { guardarTraslado, type DatosTraslado } from './cot/traslado';
import { CotService } from './cot/cot.service';
import type { DatosDevolucion, DatosRemito } from './dto';

export const ORIGEN_REMITO = 'REMITO';
export const ORIGEN_COSTO_REMITO = 'COSTO_REMITO';
export const numeroRemito = (pv: number, n: number) => `R ${String(pv).padStart(4, '0')}-${String(n).padStart(8, '0')}`;
const fAR = (d: Date) => d.toISOString().slice(0, 10).split('-').reverse().join('/');

@Injectable()
export class RemitosService {
  constructor(
    private readonly tenant: TenantPrisma,
    private readonly motor: MotorStock,
    private readonly asientos: AsientosService,
    private readonly conceptos: ConfigComprasService,
    private readonly numeracion: NumeracionService,
    private readonly pedidos: PedidosService,
    private readonly auditoria: AuditoriaService,
    private readonly cls: ClsService,
    private readonly precios: PreciosService,
    private readonly cot: CotService,
    private readonly configStock: ConfigStockService,
  ) {}

  /** `conProveedor`: E60: las devoluciones al proveedor solo se ven desde compras. */
  async obtener(id: string, tx: TxEmpresa = this.tenant.db, conProveedor = false) {
    const r = await tx.remito.findUnique({ where: { id }, include: { renglones: { orderBy: { orden: 'asc' } } } });
    if (!r || (r.tipo === 'DEVOLUCION_PROVEEDOR' && !conProveedor)) throw new NotFoundException('Remito no encontrado');
    // E59: el remito de entrega muestra sus devoluciones
    const devs = r.tipo === 'ENTREGA'
      ? await tx.remito.findMany({ where: { tipo: 'DEVOLUCION', renglones: { some: { remitoRenglonOrigenId: { in: r.renglones.map((x) => x.id) } } } }, include: { renglones: true }, orderBy: { numero: 'asc' } })
      : [];
    const propios = new Set(r.renglones.map((x) => x.id));
    return {
      ...r, numeroTexto: numeroRemito(r.puntoVenta, r.numero),
      devoluciones: devs.map((d) => ({
        id: d.id, numeroTexto: numeroRemito(d.puntoVenta, d.numero), fecha: d.fecha, estado: d.estado,
        renglones: d.renglones.filter((x) => x.remitoRenglonOrigenId && propios.has(x.remitoRenglonOrigenId)).map((x) => ({ remitoRenglonOrigenId: x.remitoRenglonOrigenId!, cantidad: new D(x.cantidad).toString() })),
      })),
    };
  }

  async listar(q: { terceroId?: string; pendientes?: string; tipo?: string }) {
    const rs = await this.tenant.db.remito.findMany({ where: { terceroId: q.terceroId || undefined, tipo: q.tipo === 'DEVOLUCION' || q.tipo === 'ENTREGA' ? q.tipo : { not: 'DEVOLUCION_PROVEEDOR' } }, include: { renglones: { orderBy: { orden: 'asc' } } }, orderBy: [{ fecha: 'desc' }, { numero: 'desc' }], take: 300 });
    const terceros = new Map((await this.tenant.db.tercero.findMany({ where: { id: { in: rs.map((r) => r.terceroId) } } })).map((t) => [t.id, t.razonSocial]));
    // E59: números de las devoluciones de cada entrega
    const devs = await this.tenant.db.remitoRenglon.findMany({ where: { remitoRenglonOrigenId: { in: rs.flatMap((r) => r.renglones.map((x) => x.id)) }, remito: { tipo: 'DEVOLUCION' } }, include: { remito: true } });
    const devDe = (r: (typeof rs)[number]) => [...new Set(devs.filter((d) => r.renglones.some((x) => x.id === d.remitoRenglonOrigenId)).map((d) => numeroRemito(d.remito.puntoVenta, d.remito.numero)))];
    return rs.map((r) => ({
      ...r, numeroTexto: numeroRemito(r.puntoVenta, r.numero), cliente: terceros.get(r.terceroId) ?? '', devoluciones: r.tipo === 'ENTREGA' ? devDe(r) : [],
      pendienteFacturar: r.estado === 'CONFIRMADO' && r.tipo === 'ENTREGA' ? r.renglones.reduce((s, x) => s.plus(D.max(new D(x.cantidad).minus(x.cantidadFacturada).minus(x.cantidadDevuelta), 0)), new D(0)).toString() : '0',
    })).filter((r) => q.pendientes !== 'facturar' || new D(r.pendienteFacturar).gt(0));
  }

  /** E57: alta y, si está configurado, pedido del COT fuera de la transacción (un error deja el estado del COT). */
  async crear(d: DatosRemito) {
    return this.pedirCotAlCrear(await this.crearEnTx(d));
  }

  private async pedirCotAlCrear<T extends { id: string; cotEstado: string | null }>(r: T): Promise<T> {
    if (r.cotEstado !== 'SIN_PEDIR' || !(await this.tenant.db.configCot.findFirst())?.pedirAlConfirmar) return r;
    try {
      await this.cot.pedir(r.id);
    } catch {
      // El estado (PENDIENTE) o el motivo quedaron registrados; una validación que falla deja SIN_PEDIR
    }
    return { ...r, ...(await this.obtener(r.id)) };
  }

  private crearEnTx(d: DatosRemito) {
    return this.tenant.transaccion(async (tx) => {
      const empresaId = this.tenant.empresaId;
      const pv = await tx.puntoVenta.findUnique({ where: { id: d.puntoVentaId } });
      if (!pv) throw new BadRequestException('Punto de venta inexistente');
      const depositoId = d.depositoId ?? pv.depositoId;
      if (!depositoId) throw new BadRequestException('Indique el depósito');
      if (!(await tx.deposito.findUnique({ where: { id: depositoId } }))) throw new BadRequestException('Depósito inexistente');
      const tercero = await tx.tercero.findUnique({ where: { id: d.terceroId } });
      if (!tercero || !tercero.esCliente || !tercero.activo) throw new BadRequestException('Cliente inexistente o inactivo');

      // 1. Renglones de pedido: bloqueo y tope de entrega
      const prIds = d.renglones.map((r) => r.pedidoRenglonId).filter((x): x is string => !!x);
      // Orden de bloqueo: pedido y luego sus renglones (como anular y cerrar el pedido)
      const pedidosIds = [...new Set((await tx.pedidoVentaRenglon.findMany({ where: { id: { in: prIds } }, select: { pedidoId: true } })).map((x) => x.pedidoId))];
      await bloquear(tx, 'PedidoVenta', empresaId, pedidosIds);
      await bloquear(tx, 'PedidoVentaRenglon', empresaId, prIds);
      const prs = await tx.pedidoVentaRenglon.findMany({ where: { id: { in: prIds } }, include: { pedido: true } });
      const pedidas = new Map<string, Dec>();
      for (const r of d.renglones) if (r.pedidoRenglonId) pedidas.set(r.pedidoRenglonId, (pedidas.get(r.pedidoRenglonId) ?? new D(0)).plus(r.cantidad));
      for (const [id, cant] of pedidas) {
        const pr = prs.find((x) => x.id === id);
        if (!pr) throw new NotFoundException('Renglón de pedido no encontrado');
        if (pr.pedido.terceroId !== d.terceroId) throw new BadRequestException('Todos los renglones deben ser del cliente indicado');
        if (!['CONFIRMADO', 'PARCIALMENTE_ENTREGADO'].includes(pr.pedido.estado)) throw new BadRequestException('El pedido no está confirmado');
        const pendiente = new D(pr.cantidad).minus(pr.cantidadEntregada);
        if (cant.gt(pendiente)) throw new BadRequestException(`La cantidad a entregar (${cant.toString()}) supera lo pendiente del pedido (${pendiente.toString()})`);
      }
      const artIds = d.renglones.map((r) => r.articuloId).filter((x): x is string => !!x);
      if (artIds.length && (await tx.articulo.count({ where: { id: { in: artIds } } })) !== new Set(artIds).size) throw new BadRequestException('Artículo inexistente');

      // 2. Remito
      const numero = await this.numeracion.siguiente(tx, 'REMITO', pv.numero);
      const remito = await tx.remito.create({
        data: {
          empresaId, numero, puntoVenta: pv.numero, terceroId: d.terceroId, fecha: d.fecha, depositoId, observaciones: d.observaciones ?? null,
          creadoPor: this.cls.get<ContextoRequest>(CLAVE_CONTEXTO).usuarioId,
          renglones: {
            create: d.renglones.map((r, i) => {
              const pr = prs.find((x) => x.id === r.pedidoRenglonId);
              return { empresaId, orden: i, pedidoRenglonId: r.pedidoRenglonId ?? null, articuloId: pr ? pr.articuloId : (r.articuloId ?? null), descripcion: pr ? pr.descripcion : r.descripcion!, cantidad: r.cantidad };
            }),
          },
        },
        include: { renglones: true },
      });
      for (const [id, cant] of pedidas) await tx.pedidoVentaRenglon.update({ where: { id }, data: { cantidadEntregada: { increment: cant } } });
      // E57: datos del traslado y estado del COT
      await guardarTraslado(tx, this.precios, remito.id, d.traslado, true);

      // E53: aviso de lo reservado por otros pedidos (con el stock de antes de la salida; los pedidos de este remito no cuentan)
      const cantRem = new Map<string, Dec>();
      for (const r of remito.renglones) if (r.articuloId) cantRem.set(r.articuloId, (cantRem.get(r.articuloId) ?? new D(0)).plus(r.cantidad));
      const avisosReserva = await avisosDisponible(tx, { depositoId, cantidades: cantRem, excluirPedidoIds: [...new Set(prs.map((x) => x.pedidoId))], cola: (q) => `se entregan ${q.toString()}`, soloSiAlcanzaElStock: true });
      // 3. Stock y costo (después de los renglones de pedido; antes que el asiento)
      const conStock = new Map((await tx.articulo.findMany({ where: { id: { in: remito.renglones.map((r) => r.articuloId).filter((x): x is string => !!x) }, controlaStock: true } })).map((a) => [a.id, a]));
      // E61: un movimiento por lote o serie (sin lotes: la propuesta FEFO)
      verificarSeriesUnicas(d.renglones);
      const vencidos = (await this.configStock.modoVencidos(tx)) === 'AVISAR';
      const movs: Movimiento[] = [];
      const tomados = new Map<string, Dec>();
      for (const r of remito.renglones.filter((x) => x.articuloId && conStock.has(x.articuloId))) {
        const base: Movimiento = { fecha: d.fecha, articuloId: r.articuloId!, depositoId, cantidad: new D(r.cantidad).neg(), tipo: 'VENTA', origenTipo: ORIGEN_REMITO, origenId: remito.id, origenRenglonId: r.id };
        movs.push(...(await movimientosSalida(tx, empresaId, conStock.get(r.articuloId!)!, base, d.renglones[r.orden], vencidos, tomados)));
      }
      const res = await this.motor.moverVarios(tx, movs);
      let asientoId: string | null = null;
      if (res.length) {
        const [merc, cmv] = await Promise.all([this.conceptos.cuenta(tx, 'MERCADERIAS'), this.conceptos.cuenta(tx, 'COSTO_MERCADERIAS_VENDIDAS')]);
        const p = new Partida();
        for (const x of res) {
          p.agregar(merc, x.importe.plus(x.regularizacion));
          p.agregar(cmv, x.importe.plus(x.regularizacion).neg());
        }
        const rs = p.renglones();
        if (rs.length) asientoId = (await this.asientos.generar(tx, { fecha: d.fecha, descripcion: `Costo de ventas - ${numeroRemito(pv.numero, numero)} - ${tercero.razonSocial}`, origenTipo: ORIGEN_COSTO_REMITO, origenId: remito.id, renglones: rs })).id;
      }
      if (asientoId) await tx.remito.update({ where: { id: remito.id }, data: { asientoId } });
      for (const pedidoId of new Set(prs.map((x) => x.pedidoId))) await this.pedidos.recalcularEstado(tx, pedidoId);
      await this.auditoria.registrar(tx, { entidad: 'Remito', entidadId: remito.id, accion: 'CREAR', datos: { numero: numeroRemito(pv.numero, numero) } });
      return { ...(await this.obtener(remito.id, tx)), advertencias: [...res.map((x) => x.advertencia).filter((x): x is string => !!x), ...avisosReserva] };
    });
  }

  async anular(id: string, motivo: string) {
    const r = await this.anularEnTx(id, motivo);
    // E57: el COT se anula en la web de ARBA
    return r.cot && r.cotEstado === 'OTORGADO' ? { ...r, advertencias: [`Anule también el COT ${r.cot} en la web de ARBA`] } : r;
  }

  private anularEnTx(id: string, motivo: string) {
    return this.tenant.transaccion(async (tx) => {
      await this.obtener(id, tx);
      await bloquear(tx, 'Remito', this.tenant.empresaId, [id]);
      await bloquear(tx, 'RemitoRenglon', this.tenant.empresaId, (await tx.remitoRenglon.findMany({ where: { remitoId: id }, select: { id: true } })).map((x) => x.id));
      const r = await this.obtener(id, tx);
      if (r.estado === 'ANULADO') throw new ConflictException('El remito ya está anulado');
      if (r.tipo === 'DEVOLUCION') return this.anularDevolucion(tx, r, motivo);
      if (r.renglones.some((x) => new D(x.cantidadDevuelta).gt(0))) throw new BadRequestException('El remito tiene devoluciones: anúlelas primero');
      if (r.renglones.some((x) => new D(x.cantidadFacturada).gt(0))) throw new BadRequestException('El remito tiene renglones facturados');
      // Una factura que ya pidió el CAE sobre este remito no puede quedar sobre un remito anulado
      const enEmision = await tx.comprobanteVenta.count({
        where: { estado: { not: 'AUTORIZADO' }, OR: [{ emisionEnCurso: { not: null } }, { numeroReservado: { not: null } }], renglones: { some: { remitoRenglonId: { in: r.renglones.map((x) => x.id) } } } },
      });
      if (enEmision) throw new BadRequestException('El remito tiene una factura en emisión: espere a que termine');
      const prIds = r.renglones.map((x) => x.pedidoRenglonId).filter((x): x is string => !!x);
      await bloquear(tx, 'PedidoVentaRenglon', this.tenant.empresaId, prIds);
      const hoy = new Date(`${hoyEn(ZONA_ARGENTINA)}T00:00:00Z`);
      const res = await revertirOrigen(tx, this.motor, ORIGEN_REMITO, id, hoy);
      const contra = r.asientoId ? await this.asientos.contraasiento(tx, r.asientoId, hoy, `Anulación del remito ${r.numeroTexto}: ${motivo}`) : null;
      await contabilizarRegularizacion(tx, this.asientos, this.conceptos, res, { fecha: hoy, descripcion: `Regularización de stock - anulación del remito ${r.numeroTexto}`, origenTipo: ORIGEN_COSTO_REMITO, origenId: id });
      for (const x of r.renglones) if (x.pedidoRenglonId) await tx.pedidoVentaRenglon.update({ where: { id: x.pedidoRenglonId }, data: { cantidadEntregada: { decrement: x.cantidad } } });
      const pedidos = await tx.pedidoVentaRenglon.findMany({ where: { id: { in: prIds } }, select: { pedidoId: true } });
      for (const pedidoId of new Set(pedidos.map((x) => x.pedidoId))) await this.pedidos.recalcularEstado(tx, pedidoId);
      await tx.remito.update({ where: { id }, data: { estado: 'ANULADO', motivoAnulacion: motivo, asientoAnulacionId: contra?.id ?? null } });
      await this.auditoria.registrar(tx, { entidad: 'Remito', entidadId: id, accion: 'ANULAR', datos: { motivo } });
      return this.obtener(id, tx);
    });
  }

  /** E54: remito de devolución (spec §3): entra el stock al costo de salida del renglón de origen y baja lo pendiente de facturar. */
  async crearDevolucion(d: DatosDevolucion) {
    return this.pedirCotAlCrear(await this.crearDevolucionEnTx(d));
  }

  private crearDevolucionEnTx(d: DatosDevolucion) {
    return this.tenant.transaccion(async (tx) => {
      const empresaId = this.tenant.empresaId;
      const pv = await tx.puntoVenta.findUnique({ where: { id: d.puntoVentaId } });
      if (!pv) throw new BadRequestException('Punto de venta inexistente');
      const tercero = await tx.tercero.findUnique({ where: { id: d.terceroId } });
      if (!tercero || !tercero.esCliente) throw new BadRequestException('Cliente inexistente');
      const ids = [...new Set(d.renglones.map((r) => r.remitoRenglonOrigenId))];
      await bloquear(tx, 'RemitoRenglon', empresaId, ids);
      const origenes = await tx.remitoRenglon.findMany({ where: { id: { in: ids } }, include: { remito: true } });
      for (const id of ids) {
        const o = origenes.find((x) => x.id === id);
        if (!o || o.remito.tipo !== 'ENTREGA' || o.remito.estado !== 'CONFIRMADO' || o.remito.terceroId !== d.terceroId)
          throw new BadRequestException('Los renglones deben ser de remitos de entrega confirmados del cliente');
      }
      const depositos = new Set(origenes.map((o) => o.remito.depositoId));
      if (depositos.size > 1) throw new BadRequestException('Los renglones deben ser de remitos del mismo depósito');
      const depositoId = [...depositos][0];
      // Facturas sin autorizar sobre los renglones de origen
      const sinAutorizar = await tx.comprobanteVenta.count({ where: { estado: { not: 'AUTORIZADO' }, renglones: { some: { remitoRenglonId: { in: ids } } } } });
      if (sinAutorizar) throw new BadRequestException('El remito tiene una factura sin autorizar: emítala o elimínela antes de la devolución');
      // La mercadería ya devuelta con una nota de crédito con devolución en la factura que la facturó
      const facturados = await tx.comprobanteVentaRenglon.findMany({ where: { remitoRenglonId: { in: ids }, comprobante: { estado: 'AUTORIZADO', tipo: 'FACTURA' } }, select: { comprobanteId: true, articuloId: true } });
      for (const f of facturados) {
        if (!f.articuloId) continue;
        const nc = await tx.comprobanteVenta.count({ where: { comprobanteAsociadoId: f.comprobanteId, tipo: 'NOTA_CREDITO', devuelveMercaderia: true, OR: [{ estado: 'AUTORIZADO' }, { numeroReservado: { not: null } }], renglones: { some: { articuloId: f.articuloId } } } });
        if (nc) throw new BadRequestException('La mercadería de este remito ya se devolvió con una nota de crédito');
      }
      // Cantidades: no más de lo entregado menos lo ya devuelto; lo que excede lo pendiente de facturar queda a acreditar
      const acumulado = new Map<string, Dec>();
      const pedidoRs = new Map((await tx.pedidoVentaRenglon.findMany({ where: { id: { in: origenes.map((o) => o.pedidoRenglonId).filter((x): x is string => !!x) } } })).map((p) => [p.id, p]));
      const sinFactPedido = new Map<string, Dec>();
      const renglones = d.renglones.map((r, i) => {
        const o = origenes.find((x) => x.id === r.remitoRenglonOrigenId)!;
        const previo = acumulado.get(o.id) ?? new D(0);
        const quedan = new D(o.cantidad).minus(o.cantidadDevuelta).minus(previo);
        if (new D(r.cantidad).gt(quedan)) throw new BadRequestException(`No se puede devolver más de lo entregado en el remito ${numeroRemito(o.remito.puntoVenta, o.remito.numero)} (${o.descripcion}): quedan ${quedan.toString()}`);
        let pendFacturar = D.max(new D(o.cantidad).minus(o.cantidadFacturada).minus(o.cantidadDevuelta).minus(previo), 0);
        // Renglón de pedido facturado desde el pedido (sin el remito): lo pendiente es también lo del pedido
        const pr = o.pedidoRenglonId ? pedidoRs.get(o.pedidoRenglonId) : undefined;
        if (pr) pendFacturar = D.min(pendFacturar, D.max(new D(pr.cantidad).minus(pr.cantidadFacturada).minus(pr.cantidadDevuelta).minus(sinFactPedido.get(pr.id) ?? 0), 0));
        const aAcreditar = D.max(new D(r.cantidad).minus(pendFacturar), 0);
        acumulado.set(o.id, previo.plus(r.cantidad));
        if (pr) sinFactPedido.set(pr.id, (sinFactPedido.get(pr.id) ?? new D(0)).plus(new D(r.cantidad).minus(aAcreditar)));
        return { empresaId, orden: i, remitoRenglonOrigenId: o.id, pedidoRenglonId: null, articuloId: o.articuloId, descripcion: o.descripcion, cantidad: r.cantidad, cantidadAAcreditar: aAcreditar, _origen: o, _sinFacturar: new D(r.cantidad).minus(aAcreditar) };
      });
      const numero = await this.numeracion.siguiente(tx, 'REMITO_DEVOLUCION', pv.numero);
      const remito = await tx.remito.create({
        data: {
          empresaId, tipo: 'DEVOLUCION', numero, puntoVenta: pv.numero, terceroId: d.terceroId, fecha: d.fecha, depositoId, observaciones: d.observaciones ?? null,
          creadoPor: this.cls.get<ContextoRequest>(CLAVE_CONTEXTO).usuarioId,
          renglones: { create: renglones.map(({ _origen, _sinFacturar, ...r }) => r) },
        },
        include: { renglones: { orderBy: { orden: 'asc' } } },
      });
      // E57: datos del traslado (origen = el cliente) y estado del COT
      await guardarTraslado(tx, this.precios, remito.id, d.traslado, true);
      for (const r of renglones) {
        await tx.remitoRenglon.update({ where: { id: r._origen.id }, data: { cantidadDevuelta: { increment: r.cantidad } } });
        if (r._origen.pedidoRenglonId && r._sinFacturar.gt(0)) await tx.pedidoVentaRenglon.update({ where: { id: r._origen.pedidoRenglonId }, data: { cantidadDevuelta: { increment: r._sinFacturar } } });
      }
      // Stock al costo con que salió cada renglón de origen
      const conStock = new Map((await tx.articulo.findMany({ where: { id: { in: remito.renglones.map((r) => r.articuloId).filter((x): x is string => !!x) }, controlaStock: true } })).map((a) => [a.id, a]));
      const salidas = await tx.movimientoStock.findMany({ where: { origenTipo: ORIGEN_REMITO, tipo: 'VENTA', anulaAId: null, origenRenglonId: { in: ids } } });
      // E61b: con lote o serie, solo lo que salió en el renglón de origen y no volvió, al costo de salida de cada lote
      verificarSeriesUnicas(d.renglones);
      const movs: Movimiento[] = [];
      // Revisión 61b: lo ya tomado se cuenta por renglón de origen (cada uno tiene su fondo)
      const tomados = new Map<string, Map<string, Dec>>();
      for (const r of remito.renglones.filter((x) => x.articuloId && conStock.has(x.articuloId))) {
        const salida = salidas.find((m) => m.origenRenglonId === r.remitoRenglonOrigenId);
        const base: Movimiento = { fecha: d.fecha, articuloId: r.articuloId!, depositoId, cantidad: new D(r.cantidad), ...(salida ? { costoUnitario: new D(salida.costoUnitario) } : {}), tipo: 'DEVOLUCION_VENTA', origenTipo: ORIGEN_REMITO, origenId: remito.id, origenRenglonId: r.id };
        const art = conStock.get(r.articuloId!)!;
        if (!conControl(art)) { movs.push(base); continue; }
        const o = origenes.find((x) => x.id === r.remitoRenglonOrigenId)!;
        const fondo = await devolvibles(tx, { articuloId: art.id, remitoRenglonIds: [o.id] });
        movs.push(...(await movimientosDevolucion(tx, art, base, d.renglones[r.orden], fondo, `el remito ${numeroRemito(o.remito.puntoVenta, o.remito.numero)}`, tomados.get(o.id) ?? tomados.set(o.id, new Map()).get(o.id)!)));
      }
      const res = await this.motor.moverVarios(tx, movs);
      let asientoId: string | null = null;
      if (res.length) {
        const [merc, cmv] = await Promise.all([this.conceptos.cuenta(tx, 'MERCADERIAS'), this.conceptos.cuenta(tx, 'COSTO_MERCADERIAS_VENDIDAS')]);
        const p = new Partida();
        for (const x of res) {
          p.agregar(merc, x.importe);
          p.agregar(cmv, x.importe.neg());
        }
        const rs = p.renglones();
        if (rs.length) asientoId = (await this.asientos.generar(tx, { fecha: d.fecha, descripcion: `Devolución de mercadería - ${numeroRemito(pv.numero, numero)} - ${tercero.razonSocial}`, origenTipo: ORIGEN_COSTO_REMITO, origenId: remito.id, renglones: rs })).id;
      }
      if (asientoId) await tx.remito.update({ where: { id: remito.id }, data: { asientoId } });
      await this.auditoria.registrar(tx, { entidad: 'Remito', entidadId: remito.id, accion: 'CREAR', datos: { devolucion: numeroRemito(pv.numero, numero) } });
      return { ...(await this.obtener(remito.id, tx)), advertencias: res.map((x) => x.advertencia).filter((x): x is string => !!x) };
    });
  }

  /** E54: anular un remito de devolución (sin notas de crédito): revierte el stock, el asiento y lo devuelto en los orígenes. */
  private async anularDevolucion(tx: TxEmpresa, r: Awaited<ReturnType<RemitosService['obtener']>>, motivo: string) {
    if (r.renglones.some((x) => new D(x.cantidadAcreditada).gt(0))) throw new BadRequestException('La devolución ya tiene notas de crédito: anúlelas primero');
    const enNc = await tx.comprobanteVenta.count({ where: { estado: { not: 'AUTORIZADO' }, renglones: { some: { devolucionRenglonId: { in: r.renglones.map((x) => x.id) } } } } });
    if (enNc) throw new BadRequestException('La devolución ya tiene notas de crédito: anúlelas primero');
    const origenIds = r.renglones.map((x) => x.remitoRenglonOrigenId).filter((x): x is string => !!x);
    await bloquear(tx, 'RemitoRenglon', this.tenant.empresaId, origenIds);
    // Lo que quedó a acreditar en las devoluciones posteriores dependía de esta: se anulan primero
    const posteriores = await tx.remitoRenglon.count({ where: { remitoRenglonOrigenId: { in: origenIds }, remito: { id: { not: r.id }, tipo: 'DEVOLUCION', estado: 'CONFIRMADO', creadoEn: { gt: r.creadoEn } } } });
    if (posteriores) throw new BadRequestException('El renglón tiene devoluciones posteriores: anúlelas primero');
    const origenes = await tx.remitoRenglon.findMany({ where: { id: { in: origenIds } } });
    const hoy = new Date(`${hoyEn(ZONA_ARGENTINA)}T00:00:00Z`);
    const res = await revertirOrigen(tx, this.motor, ORIGEN_REMITO, r.id, hoy);
    const contra = r.asientoId ? await this.asientos.contraasiento(tx, r.asientoId, hoy, `Anulación de la devolución ${r.numeroTexto}: ${motivo}`) : null;
    await contabilizarRegularizacion(tx, this.asientos, this.conceptos, res, { fecha: hoy, descripcion: `Regularización de stock - anulación de la devolución ${r.numeroTexto}`, origenTipo: ORIGEN_COSTO_REMITO, origenId: r.id });
    for (const x of r.renglones) {
      const o = origenes.find((y) => y.id === x.remitoRenglonOrigenId);
      if (!o) continue;
      await tx.remitoRenglon.update({ where: { id: o.id }, data: { cantidadDevuelta: { decrement: x.cantidad } } });
      const sinFacturar = new D(x.cantidad).minus(x.cantidadAAcreditar);
      if (o.pedidoRenglonId && sinFacturar.gt(0)) await tx.pedidoVentaRenglon.update({ where: { id: o.pedidoRenglonId }, data: { cantidadDevuelta: { decrement: sinFacturar } } });
    }
    await tx.remito.update({ where: { id: r.id }, data: { estado: 'ANULADO', motivoAnulacion: motivo, asientoAnulacionId: contra?.id ?? null } });
    await this.auditoria.registrar(tx, { entidad: 'Remito', entidadId: r.id, accion: 'ANULAR', datos: { motivo, devolucion: true } });
    return this.obtener(r.id, tx);
  }

  /** E61b: lo devolvible por lote de un renglón de remito de entrega. */
  async devolviblesLotes(remitoRenglonId: string) {
    const rr = await this.tenant.db.remitoRenglon.findUnique({ where: { id: remitoRenglonId }, include: { remito: true } });
    if (!rr || rr.remito.tipo !== 'ENTREGA' || !rr.articuloId) throw new NotFoundException('Renglón de remito no encontrado');
    const f = await devolvibles(this.tenant.db, { articuloId: rr.articuloId, remitoRenglonIds: [rr.id] });
    return f.lotes.filter((l) => l.cantidad.gt(0)).map((l) => ({ loteId: l.loteId, codigo: l.codigo, vencimiento: l.vencimiento?.toISOString().slice(0, 10) ?? null, cantidad: l.cantidad.toString() }));
  }

  /** E54: renglones de remitos de entrega del cliente con lo que queda por devolver. */
  async devolvibles(terceroId: string) {
    const rs = await this.tenant.db.remitoRenglon.findMany({ where: { remito: { terceroId, tipo: 'ENTREGA', estado: 'CONFIRMADO' } }, include: { remito: true }, orderBy: [{ remito: { numero: 'asc' } }, { orden: 'asc' }] });
    return rs.filter((r) => new D(r.cantidad).gt(r.cantidadDevuelta)).map((r) => ({
      remitoRenglonId: r.id, remitoId: r.remitoId, numero: numeroRemito(r.remito.puntoVenta, r.remito.numero), fecha: r.remito.fecha, depositoId: r.remito.depositoId,
      articuloId: r.articuloId, descripcion: r.descripcion, entregado: new D(r.cantidad).toString(), devuelto: new D(r.cantidadDevuelta).toString(), quedan: new D(r.cantidad).minus(r.cantidadDevuelta).toString(),
    }));
  }

  /** E54: renglones de devoluciones con lo pendiente de acreditar, con la factura propuesta (la que facturó el renglón de origen) y su precio. */
  async pendientesAcreditar(terceroId: string) {
    const db = this.tenant.db;
    const rs = await db.remitoRenglon.findMany({ where: { remito: { terceroId, tipo: 'DEVOLUCION', estado: 'CONFIRMADO' } }, include: { remito: true }, orderBy: [{ remito: { numero: 'asc' } }, { orden: 'asc' }] });
    const pend = rs.filter((r) => new D(r.cantidadAAcreditar).gt(r.cantidadAcreditada));
    const facturados = await db.comprobanteVentaRenglon.findMany({
      where: { remitoRenglonId: { in: pend.map((r) => r.remitoRenglonOrigenId).filter((x): x is string => !!x) }, comprobante: { tipo: 'FACTURA', estado: 'AUTORIZADO' } },
      include: { comprobante: true }, orderBy: { comprobante: { fecha: 'desc' } },
    });
    // E59: una fila por factura que facturó el renglón de origen, con lo que queda por acreditar contra ella
    const devsOrigen = await db.remitoRenglon.findMany({ where: { remitoRenglonOrigenId: { in: pend.map((r) => r.remitoRenglonOrigenId).filter((x): x is string => !!x) }, remito: { tipo: 'DEVOLUCION', estado: 'CONFIRMADO' } } });
    const acreditados = await db.comprobanteVentaRenglon.findMany({
      where: { devolucionRenglonId: { in: devsOrigen.map((x) => x.id) }, comprobante: { tipo: 'NOTA_CREDITO', OR: [{ estado: 'AUTORIZADO' }, { numeroReservado: { not: null } }] } },
      include: { comprobante: { select: { comprobanteAsociadoId: true } } },
    });
    const filas = [];
    for (const r of pend) {
      const quedan = new D(r.cantidadAAcreditar).minus(r.cantidadAcreditada);
      const deOrigen = new Set(devsOrigen.filter((x) => x.remitoRenglonOrigenId === r.remitoRenglonOrigenId).map((x) => x.id));
      const fs = facturados.filter((x) => x.remitoRenglonId === r.remitoRenglonOrigenId);
      const base = { devolucionRenglonId: r.id, remitoId: r.remitoId, numero: numeroRemito(r.remito.puntoVenta, r.remito.numero), fecha: r.remito.fecha, articuloId: r.articuloId, descripcion: r.descripcion };
      if (!fs.length) {
        filas.push({ ...base, pendiente: quedan.toString(), facturaId: null, factura: null, precioUnitario: null, bonificacionPct: '0', alicuota: null, monedaCodigo: null });
        continue;
      }
      // Revisión E59: una fila por factura (un renglón de remito puede estar en varias líneas de la misma factura)
      const porFactura = new Map<string, { f: (typeof fs)[number]; cantidad: Dec }>();
      for (const f of fs) {
        const x = porFactura.get(f.comprobanteId);
        porFactura.set(f.comprobanteId, { f: x?.f ?? f, cantidad: (x?.cantidad ?? new D(0)).plus(f.cantidad) });
      }
      for (const { f, cantidad } of porFactura.values()) {
        const acreditado = acreditados.filter((a) => a.devolucionRenglonId && deOrigen.has(a.devolucionRenglonId) && a.comprobante.comprobanteAsociadoId === f.comprobanteId).reduce((s, a) => s.plus(a.cantidad), new D(0));
        const pendiente = D.min(quedan, cantidad.minus(acreditado));
        if (pendiente.lte(0)) continue;
        filas.push({
          ...base, pendiente: pendiente.toString(), facturaId: f.comprobanteId, factura: `${f.comprobante.letra} ${String(f.comprobante.puntoVenta).padStart(4, '0')}-${String(f.comprobante.numero ?? 0).padStart(8, '0')}`,
          precioUnitario: new D(f.precioUnitario).toString(), bonificacionPct: new D(f.bonificacionPct).toString(), alicuota: f.alicuota, monedaCodigo: f.comprobante.monedaCodigo,
        });
      }
    }
    return filas;
  }

  /** Renglones de remitos confirmados con cantidad pendiente de facturar. */
  async pendientesFacturar(terceroId?: string) {
    const rs = await this.tenant.db.remitoRenglon.findMany({ where: { remito: { estado: 'CONFIRMADO', tipo: 'ENTREGA', terceroId: terceroId || undefined } }, include: { remito: true }, orderBy: [{ remito: { numero: 'asc' } }, { orden: 'asc' }] });
    const prs = new Map((await this.tenant.db.pedidoVentaRenglon.findMany({ where: { id: { in: rs.map((r) => r.pedidoRenglonId).filter((x): x is string => !!x) } }, include: { pedido: true } })).map((p) => [p.id, p]));
    return rs.filter((r) => new D(r.cantidad).minus(r.cantidadDevuelta).gt(r.cantidadFacturada)).map((r) => ({
      ...(r.pedidoRenglonId && prs.get(r.pedidoRenglonId) ? (() => {
        const p = prs.get(r.pedidoRenglonId!)!;
        return { precioPedido: new D(p.precioUnitario).toString(), alicuotaPedido: p.alicuota, bonificacionPedido: new D(p.bonificacionPct).toString(), monedaPedido: p.pedido.monedaCodigo, cotizacionPedido: new D(p.pedido.cotizacion).toString(), vendedorPedido: p.pedido.vendedorId };
      })() : { precioPedido: null, alicuotaPedido: null, bonificacionPedido: null, monedaPedido: null, cotizacionPedido: null, vendedorPedido: null }),
      remitoRenglonId: r.id, remitoId: r.remitoId, numero: numeroRemito(r.remito.puntoVenta, r.remito.numero), fecha: r.remito.fecha, pedidoRenglonId: r.pedidoRenglonId,
      articuloId: r.articuloId, descripcion: r.descripcion, cantidad: new D(r.cantidad).toString(), pendiente: new D(r.cantidad).minus(r.cantidadFacturada).minus(r.cantidadDevuelta).toString(),
    }));
  }

  async pdf(id: string, conProveedor = false) {
    const db = this.tenant.db;
    const r = await this.obtener(id, db, conProveedor);
    const [empresa, cliente] = await Promise.all([db.empresa.findUniqueOrThrow({ where: { id: this.tenant.empresaId } }), db.tercero.findUniqueOrThrow({ where: { id: r.terceroId } })]);
    // E54: el remito de devolución dice qué remitos devuelve
    let observaciones = r.observaciones;
    if (r.tipo === 'DEVOLUCION') {
      const origenes = await db.remitoRenglon.findMany({ where: { id: { in: r.renglones.map((x) => x.remitoRenglonOrigenId).filter((x): x is string => !!x) } }, include: { remito: true } });
      const nums = [...new Set(origenes.map((o) => numeroRemito(o.remito.puntoVenta, o.remito.numero)))].join(', ');
      observaciones = `Devuelve los remitos ${nums}${r.observaciones ? ` · ${r.observaciones}` : ''}`;
    }
    // E57: COT de ARBA otorgado
    if (r.cot && r.cotEstado === 'OTORGADO') observaciones = `COT N° ${r.cot}${observaciones ? ` · ${observaciones}` : ''}`;
    // E61: lotes o series de cada renglón (salida del remito)
    const movsLote = await db.movimientoStock.findMany({ where: { origenTipo: r.tipo === 'DEVOLUCION_PROVEEDOR' ? 'DEVOLUCION_PROVEEDOR' : ORIGEN_REMITO, origenId: r.id, anulaAId: null, loteId: { not: null } } });
    const lotesRenglon = await textoLotes(db, movsLote.map((m) => ({ renglonId: m.origenRenglonId!, loteId: m.loteId!, cantidad: m.cantidad })));
    const contenido = await pdfDocumento({
      titulo: r.tipo === 'DEVOLUCION' ? 'Remito de devolución' : r.tipo === 'DEVOLUCION_PROVEEDOR' ? 'Devolución al proveedor' : 'Remito', etiquetaTercero: r.tipo === 'DEVOLUCION_PROVEEDOR' ? 'Proveedor' : undefined, numero: r.numeroTexto.slice(2), empresa: { razonSocial: empresa.razonSocial, cuit: formatearCuit(empresa.cuit), domicilio: empresa.domicilio },
      cliente: { razonSocial: cliente.razonSocial, cuit: cliente.cuit }, fecha: fAR(r.fecha), moneda: '',
      renglones: r.renglones.map((x) => ({ descripcion: lotesRenglon.has(x.id) ? `${x.descripcion}\n${lotesRenglon.get(x.id)}` : x.descripcion, cantidad: new D(x.cantidad).toString() })), observaciones, copias: ['Original', 'Duplicado'],
    });
    return { nombre: `remito-${r.puntoVenta}-${r.numero}.pdf`, contenido };
  }

  /** E57: edita los datos del traslado mientras el COT no esté otorgado; recalcula el estado. */
  actualizarTraslado(id: string, d: DatosTraslado, conProveedor = false) {
    return this.tenant.transaccion(async (tx) => {
      await this.obtener(id, tx, conProveedor);
      await bloquear(tx, 'Remito', this.tenant.empresaId, [id]);
      const r = await this.obtener(id, tx, conProveedor);
      if (r.estado === 'ANULADO') throw new BadRequestException('El remito está anulado');
      if (r.cotEstado === 'OTORGADO') throw new BadRequestException('El remito ya tiene COT otorgado');
      await guardarTraslado(tx, this.precios, id, d, false);
      await this.auditoria.registrar(tx, { entidad: 'Remito', entidadId: id, accion: 'MODIFICAR', datos: { traslado: d } });
      return this.obtener(id, tx, conProveedor);
    });
  }
}
