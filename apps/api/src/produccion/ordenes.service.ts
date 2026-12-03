import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { formatearCuit } from '@gestion/shared';
import type { EstadoOrdenProduccion } from '@prisma/client';
import { ClsService } from 'nestjs-cls';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { bloquear } from '../compras/comun';
import { CLAVE_CONTEXTO, ContextoRequest } from '../contexto/contexto';
import { D } from '../contabilidad/consultas/saldos';
import { NumeracionService } from '../numeracion/numeracion.service';
import { TenantPrisma, TxEmpresa } from '../prisma/tenant-prisma.service';
import { pdfDocumento } from '../ventas/pedidos/pdf-pedido';
import type { DatosOrden, DatosTerminar } from './dto';
import { hoyEn, ZONA_ARGENTINA } from '@gestion/shared';
import { AsientosService } from '../contabilidad/asientos/asientos.service';
import { ConfigComprasService } from '../compras/config/config-compras.service';
import { ConfigStockService } from '../stock/config-stock.service';
import { contabilizarRegularizacion, Partida, revertirOrigen } from '../stock/documentos/documentos.service';
import { movimientosEntrada, movimientosSalida } from '../stock/lotes/lotes';
import { Movimiento, MotorStock } from '../stock/motor';
import type { Dec } from '../contabilidad/consultas/saldos';

export const ORIGEN_PRODUCCION = 'PRODUCCION';
import { FormulasService } from './formulas.service';
import { insumoEnCero, porUnidad } from './calculo';

export const ETIQUETA_ESTADO_ORDEN: Record<EstadoOrdenProduccion, string> = { PENDIENTE: 'pendiente', EN_CURSO: 'en curso', TERMINADA: 'terminada', CERRADA: 'cerrada', ANULADA: 'anulada' };
const fAR = (d: Date) => d.toISOString().slice(0, 10).split('-').reverse().join('/');

/** E63: órdenes de producción (spec §3). */
@Injectable()
export class OrdenesProduccionService {
  constructor(
    protected readonly tenant: TenantPrisma,
    protected readonly auditoria: AuditoriaService,
    protected readonly numeracion: NumeracionService,
    protected readonly formulas: FormulasService,
    protected readonly cls: ClsService,
    private readonly motor: MotorStock,
    private readonly asientos: AsientosService,
    private readonly conceptos: ConfigComprasService,
    private readonly configStock: ConfigStockService,
  ) {}

  async obtener(id: string, tx: TxEmpresa = this.tenant.db) {
    const o = await tx.ordenProduccion.findUnique({ where: { id }, include: { renglones: { orderBy: { orden: 'asc' } }, partes: { orderBy: { numero: 'asc' } } } });
    if (!o) throw new NotFoundException('Orden de producción no encontrada');
    const arts = new Map((await tx.articulo.findMany({ where: { id: { in: [o.articuloId, ...o.renglones.map((r) => r.articuloId)] } } })).map((a) => [a.id, a]));
    // Lotes consumidos y producidos de cada parte (spec §1)
    const movs = o.partes.length ? await tx.movimientoStock.findMany({ where: { origenTipo: ORIGEN_PRODUCCION, origenId: { in: o.partes.map((p) => p.id) }, tipo: { in: ['PRODUCCION_CONSUMO', 'PRODUCCION_ALTA'] }, anulaAId: null, loteId: { not: null } } }) : [];
    const lotes = new Map((await tx.lote.findMany({ where: { id: { in: movs.map((m) => m.loteId!) } } })).map((l) => [l.id, l.codigo]));
    const lotesDe = (parteId: string) => movs.filter((m) => m.origenId === parteId)
      .map((m) => ({ tipo: m.tipo === 'PRODUCCION_ALTA' ? 'PRODUCIDO' : 'CONSUMIDO', articulo: arts.get(m.articuloId)?.codigo ?? '', lote: lotes.get(m.loteId!) ?? '', cantidad: new D(m.cantidad).abs().toString() }))
      .sort((x, y) => x.tipo.localeCompare(y.tipo) || x.articulo.localeCompare(y.articulo) || x.lote.localeCompare(y.lote));
    return {
      ...o, partes: o.partes.map((p) => ({ ...p, lotes: lotesDe(p.id) })), codigo: arts.get(o.articuloId)?.codigo ?? '', descripcion: arts.get(o.articuloId)?.descripcion ?? '',
      renglones: o.renglones.map((r) => ({ ...r, codigo: arts.get(r.articuloId)?.codigo ?? '', descripcion: arts.get(r.articuloId)?.descripcion ?? '' })),
    };
  }

  async listar(q: { estado?: string; articuloId?: string }) {
    const db = this.tenant.db;
    const estado = q.estado && Object.hasOwn(ETIQUETA_ESTADO_ORDEN, q.estado) ? (q.estado as EstadoOrdenProduccion) : undefined;
    const os = await db.ordenProduccion.findMany({ where: { estado, articuloId: q.articuloId || undefined }, orderBy: { numero: 'desc' }, take: 300 });
    const arts = new Map((await db.articulo.findMany({ where: { id: { in: os.map((o) => o.articuloId) } } })).map((a) => [a.id, a]));
    return os.map((o) => ({ ...o, codigo: arts.get(o.articuloId)?.codigo ?? '', descripcion: arts.get(o.articuloId)?.descripcion ?? '' }));
  }

  crear(d: DatosOrden) {
    return this.tenant.transaccion(async (tx) => {
      const empresaId = this.tenant.empresaId;
      const deps = [d.depositoInsumosId, d.depositoProductoId ?? d.depositoInsumosId];
      if ((await tx.deposito.count({ where: { id: { in: deps } } })) !== new Set(deps).size) throw new BadRequestException('Depósito inexistente');
      const formula = await this.formulas.porProducto(d.articuloId, tx);
      let renglones: { articuloId: string; cantidadPorUnidad: InstanceType<typeof D> }[];
      if (d.renglones?.length) renglones = d.renglones.map((r) => ({ articuloId: r.articuloId, cantidadPorUnidad: new D(r.cantidadPorUnidad).toDecimalPlaces(6) }));
      else {
        if (!formula) throw new BadRequestException('El producto no tiene fórmula: indique los insumos');
        if (!formula.activa) throw new BadRequestException('La fórmula está inactiva');
        renglones = formula.renglones.map((r) => ({ articuloId: r.articuloId, cantidadPorUnidad: porUnidad(r.cantidad, r.mermaPct, formula.cantidadBase) }));
      }
      const arts = new Map((await tx.articulo.findMany({ where: { id: { in: [d.articuloId, ...renglones.map((r) => r.articuloId)] } } })).map((a) => [a.id, a]));
      for (const id of [d.articuloId, ...renglones.map((r) => r.articuloId)]) {
        const a = arts.get(id);
        if (!a) throw new BadRequestException('Artículo inexistente');
        if (!a.controlaStock) throw new BadRequestException(`El artículo ${a.codigo} no controla stock`);
      }
      for (const r of renglones) if (r.cantidadPorUnidad.isZero()) throw new BadRequestException(insumoEnCero(arts.get(r.articuloId)!.codigo));
      const vistos = new Set<string>();
      for (const r of renglones) {
        if (vistos.has(r.articuloId)) throw new BadRequestException(`El insumo ${arts.get(r.articuloId)!.codigo} está repetido`);
        vistos.add(r.articuloId);
      }
      if (renglones.some((r) => r.articuloId === d.articuloId)) throw new BadRequestException('El producto no puede ser insumo de su propia fórmula');
      // El costo de conversión se copia de la fórmula (spec §3)
      const conFormula = formula && formula.activa;
      const numero = await this.numeracion.siguiente(tx, 'ORDEN_PRODUCCION', 0);
      const o = await tx.ordenProduccion.create({
        data: {
          empresaId, numero, fecha: d.fecha, articuloId: d.articuloId, cantidad: d.cantidad, depositoInsumosId: d.depositoInsumosId, depositoProductoId: d.depositoProductoId ?? d.depositoInsumosId,
          costoConversionUnitario: conFormula ? formula.costoConversion : 0, cuentaConversionId: conFormula ? formula.cuentaConversionId : null, observaciones: d.observaciones ?? null,
          creadoPor: this.cls.get<ContextoRequest>(CLAVE_CONTEXTO).usuarioId,
          renglones: { create: renglones.map((r, i) => ({ empresaId, orden: i, articuloId: r.articuloId, cantidadPorUnidad: r.cantidadPorUnidad, cantidadPlanificada: r.cantidadPorUnidad.times(d.cantidad).toDecimalPlaces(4) })) },
        },
      });
      await this.auditoria.registrar(tx, { entidad: 'OrdenProduccion', entidadId: o.id, accion: 'CREAR', datos: { numero } });
      return this.obtener(o.id, tx);
    });
  }

  /** Bloquea la orden y la devuelve. */
  protected async bloqueada(tx: TxEmpresa, id: string) {
    await this.obtener(id, tx);
    await bloquear(tx, 'OrdenProduccion', this.tenant.empresaId, [id]);
    return this.obtener(id, tx);
  }

  cerrar(id: string, motivo: string) {
    return this.tenant.transaccion(async (tx) => {
      const o = await this.bloqueada(tx, id);
      if (o.estado !== 'PENDIENTE' && o.estado !== 'EN_CURSO') throw new BadRequestException(`La orden está ${ETIQUETA_ESTADO_ORDEN[o.estado]}`);
      await tx.ordenProduccion.update({ where: { id }, data: { estado: 'CERRADA', motivoCierre: motivo } });
      await this.auditoria.registrar(tx, { entidad: 'OrdenProduccion', entidadId: id, accion: 'MODIFICAR', datos: { cierre: motivo } });
      return this.obtener(id, tx);
    });
  }

  anular(id: string, motivo: string) {
    return this.tenant.transaccion(async (tx) => {
      const o = await this.bloqueada(tx, id);
      if (o.estado === 'ANULADA') throw new BadRequestException('La orden está anulada');
      if (o.partes.some((p) => p.estado === 'VIGENTE')) throw new BadRequestException('La orden tiene partes terminadas: anúlelas primero');
      await tx.ordenProduccion.update({ where: { id }, data: { estado: 'ANULADA', motivoAnulacion: motivo } });
      await this.auditoria.registrar(tx, { entidad: 'OrdenProduccion', entidadId: id, accion: 'ANULAR', datos: { motivo } });
      return this.obtener(id, tx);
    });
  }

  /** Estado según lo terminado (una orden cerrada sigue cerrada). */
  private estadoSegun(o: { estado: EstadoOrdenProduccion; cantidad: unknown }, terminada: Dec): EstadoOrdenProduccion {
    if (o.estado === 'CERRADA') return 'CERRADA';
    if (terminada.lte(0)) return 'PENDIENTE';
    return terminada.gte(o.cantidad as string) ? 'TERMINADA' : 'EN_CURSO';
  }

  /** Terminación de una parte (spec §3): consume los insumos y da de alta el producto al costo de los insumos más la conversión. */
  terminar(id: string, d: DatosTerminar) {
    return this.tenant.transaccion(async (tx) => {
      const empresaId = this.tenant.empresaId;
      const o = await this.bloqueada(tx, id);
      if (o.estado === 'CERRADA' || o.estado === 'ANULADA') throw new BadRequestException(`La orden está ${ETIQUETA_ESTADO_ORDEN[o.estado]}`);
      // Insumos y producto se mueven en dos tandas: se bloquean todos juntos antes, en orden de id, para no trabarse con otros documentos
      await bloquear(tx, 'Articulo', empresaId, [o.articuloId, ...o.renglones.map((r) => r.articuloId)]);
      const arts = new Map((await tx.articulo.findMany({ where: { id: { in: [o.articuloId, ...o.renglones.map((r) => r.articuloId)] } } })).map((a) => [a.id, a]));
      const cantidad = new D(d.cantidad);
      // E64: un insumo indicado que no es renglón de la orden es un error (no se ignora)
      const ajeno = (d.insumos ?? []).find((x) => !o.renglones.some((r) => r.articuloId === x.articuloId));
      if (ajeno) {
        const a = await tx.articulo.findUnique({ where: { id: ajeno.articuloId } });
        throw new BadRequestException(`El insumo ${a?.codigo ?? ''} no está en la orden`);
      }
      // Cantidades de cada insumo: la real indicada o la teórica (4 decimales)
      const consumos = o.renglones.map((r) => {
        const dato = d.insumos?.find((x) => x.articuloId === r.articuloId);
        const q = dato?.cantidad != null ? new D(dato.cantidad) : new D(r.cantidadPorUnidad).times(cantidad).toDecimalPlaces(4);
        const art = arts.get(r.articuloId)!;
        if (art.controlLote === 'SERIE' && !q.isInteger()) throw new BadRequestException(`El insumo ${art.codigo} lleva número de serie: indique una cantidad entera`);
        return { r, q, art, lotes: dato?.lotes, series: dato?.series };
      });
      const numero = (o.partes.reduce((m, p) => Math.max(m, p.numero), 0)) + 1;
      const parte = await tx.parteProduccion.create({ data: { empresaId, ordenId: id, numero, fecha: d.fecha, cantidad, creadoPor: this.cls.get<ContextoRequest>(CLAVE_CONTEXTO).usuarioId } });
      const base = { fecha: d.fecha, origenTipo: ORIGEN_PRODUCCION, origenId: parte.id };
      // 1. Insumos (con lote o serie: los indicados o la propuesta FEFO)
      const vencidos = (await this.configStock.modoVencidos(tx)) === 'AVISAR';
      const tomados = new Map<string, Dec>();
      const salidas: Movimiento[] = [];
      for (const c of consumos.filter((x) => x.q.gt(0)))
        salidas.push(...(await movimientosSalida(tx, empresaId, c.art, { ...base, articuloId: c.art.id, depositoId: o.depositoInsumosId, cantidad: c.q.neg(), tipo: 'PRODUCCION_CONSUMO', origenRenglonId: c.r.id }, { lotes: c.lotes, series: c.series }, vencidos, tomados)));
      const resInsumos = await this.motor.moverVarios(tx, salidas);
      const costoInsumos = resInsumos.reduce((s, x) => s.plus(x.importe), new D(0)).neg();
      const costoConversion = new D(o.costoConversionUnitario).times(cantidad).toDecimalPlaces(2);
      // 2. Producto (con lote o serie: obligatorios)
      const prod = arts.get(o.articuloId)!;
      const importe = costoInsumos.plus(costoConversion);
      const alta: Movimiento = { ...base, articuloId: prod.id, depositoId: o.depositoProductoId, cantidad, importe, costoUnitario: cantidad.gt(0) ? importe.div(cantidad).toDecimalPlaces(6) : new D(0), tipo: 'PRODUCCION_ALTA', origenRenglonId: null };
      const resAlta = await this.motor.moverVarios(tx, movimientosEntrada(prod, alta, { lotes: d.lotes, series: d.series }));
      // 3. Asiento: conversión contra Mercaderías (insumos y producto se compensan) y regularizaciones
      const [merc, cmv] = await Promise.all([this.conceptos.cuenta(tx, 'MERCADERIAS'), this.conceptos.cuenta(tx, 'COSTO_MERCADERIAS_VENDIDAS')]);
      const p = new Partida();
      if (!costoConversion.isZero()) {
        if (!o.cuentaConversionId) throw new BadRequestException('Indique la cuenta del costo de conversión');
        p.agregar(merc, costoConversion);
        p.agregar(o.cuentaConversionId, costoConversion.neg());
      }
      const regularizacion = [...resInsumos, ...resAlta].reduce((s, x) => s.plus(x.regularizacion), new D(0));
      p.agregar(merc, regularizacion);
      p.agregar(cmv, regularizacion.neg());
      const rs = p.renglones();
      const asientoId = rs.length ? (await this.asientos.generar(tx, { fecha: d.fecha, descripcion: `Producción N° ${o.numero}-${numero} - ${prod.codigo}`, origenTipo: ORIGEN_PRODUCCION, origenId: parte.id, renglones: rs })).id : null;
      await tx.parteProduccion.update({ where: { id: parte.id }, data: { costoInsumos, costoConversion, asientoId } });
      // 4. Cantidades y estado
      for (const c of consumos) await tx.ordenProduccionRenglon.update({ where: { id: c.r.id }, data: { cantidadConsumida: { increment: c.q } } });
      const terminada = new D(o.cantidadTerminada).plus(cantidad);
      await tx.ordenProduccion.update({ where: { id }, data: { cantidadTerminada: terminada, estado: this.estadoSegun(o, terminada) } });
      await this.auditoria.registrar(tx, { entidad: 'OrdenProduccion', entidadId: id, accion: 'MODIFICAR', datos: { parte: numero, cantidad: d.cantidad } });
      const avisos = [...resInsumos, ...resAlta].map((x) => x.advertencia).filter((x): x is string => !!x);
      if (terminada.gt(o.cantidad)) avisos.push(`Se terminaron ${terminada.toString()} de ${new D(o.cantidad).toString()} planificadas`);
      return { ...(await this.obtener(id, tx)), advertencias: avisos };
    });
  }

  /** Anula una parte (spec §3): revierte sus movimientos y su asiento, y recalcula cantidades y estado. */
  anularParte(id: string, parteId: string, motivo: string) {
    return this.tenant.transaccion(async (tx) => {
      const o = await this.bloqueada(tx, id);
      const parte = o.partes.find((p) => p.id === parteId);
      if (!parte) throw new NotFoundException('Parte no encontrada');
      if (parte.estado === 'ANULADA') throw new BadRequestException('La parte ya está anulada');
      const hoy = new Date(`${hoyEn(ZONA_ARGENTINA)}T00:00:00Z`);
      const consumidos = await tx.movimientoStock.findMany({ where: { origenTipo: ORIGEN_PRODUCCION, origenId: parteId, tipo: 'PRODUCCION_CONSUMO', anulaAId: null } });
      const res = await revertirOrigen(tx, this.motor, ORIGEN_PRODUCCION, parteId, hoy);
      const contra = parte.asientoId ? await this.asientos.contraasiento(tx, parte.asientoId, hoy, `Anulación de la parte ${o.numero}-${parte.numero}: ${motivo}`) : null;
      await contabilizarRegularizacion(tx, this.asientos, this.conceptos, res, { fecha: hoy, descripcion: `Regularización de stock - anulación de la parte ${o.numero}-${parte.numero}`, origenTipo: ORIGEN_PRODUCCION, origenId: parteId });
      for (const r of o.renglones) {
        const q = consumidos.filter((m) => m.origenRenglonId === r.id).reduce((s, m) => s.plus(new D(m.cantidad).neg()), new D(0));
        if (!q.isZero()) await tx.ordenProduccionRenglon.update({ where: { id: r.id }, data: { cantidadConsumida: { decrement: q } } });
      }
      await tx.parteProduccion.update({ where: { id: parteId }, data: { estado: 'ANULADA', motivoAnulacion: motivo, asientoAnulacionId: contra?.id ?? null } });
      const terminada = new D(o.cantidadTerminada).minus(parte.cantidad);
      await tx.ordenProduccion.update({ where: { id }, data: { cantidadTerminada: terminada, estado: this.estadoSegun(o, terminada) } });
      await this.auditoria.registrar(tx, { entidad: 'OrdenProduccion', entidadId: id, accion: 'ANULAR', datos: { parte: parte.numero, motivo } });
      return this.obtener(id, tx);
    });
  }

  /** Hoja de producción (spec §3). */
  async pdf(id: string) {
    const db = this.tenant.db;
    const o = await this.obtener(id);
    const empresa = await db.empresa.findUniqueOrThrow({ where: { id: this.tenant.empresaId } });
    const deps = new Map((await db.deposito.findMany({ where: { id: { in: [o.depositoInsumosId, o.depositoProductoId] } } })).map((x) => [x.id, x.nombre]));
    const partes = o.partes.filter((p) => p.estado === 'VIGENTE').map((p) => `Parte ${p.numero} (${fAR(p.fecha)}): ${new D(p.cantidad).toString()}`).join(' · ');
    const contenido = await pdfDocumento({
      titulo: 'Orden de producción', numero: String(o.numero), empresa: { razonSocial: empresa.razonSocial, cuit: formatearCuit(empresa.cuit), domicilio: empresa.domicilio },
      cliente: { razonSocial: `${o.codigo} ${o.descripcion} × ${new D(o.cantidad).toString()}`, cuit: '' }, etiquetaTercero: 'Producto', fecha: fAR(o.fecha), moneda: '',
      renglones: o.renglones.map((r) => ({ descripcion: `${r.codigo} ${r.descripcion}`, cantidad: new D(r.cantidadPlanificada).toString() })),
      observaciones: [`Insumos: ${deps.get(o.depositoInsumosId)} · Producto: ${deps.get(o.depositoProductoId)}`, partes ? `Terminado: ${partes}` : '', o.observaciones ?? ''].filter(Boolean).join(' · '),
      copias: ['Original'],
    });
    return { nombre: `orden-produccion-${o.numero}.pdf`, contenido };
  }
}
