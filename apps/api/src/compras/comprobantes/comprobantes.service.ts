import { verificarMesesAbiertos, verificarMesIvaAbierto } from '../../impuestos/posicion-iva/bloqueo';
import { terceroAduana } from './aduana';
import { verificarDeEmpresa } from '../../comun/de-empresa';
import {
  BadRequestException, ConflictException, Injectable, NotFoundException, UnprocessableEntityException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ClsService } from 'nestjs-cls';
import { BienesService } from '../../bienes-uso/bienes.service';
import { RubrosService } from '../../bienes-uso/rubros.service';
import {
  calcularTotales, CondicionIva, discriminaIva, hoyEn, ZONA_ARGENTINA, importeRenglon, Letra, letrasValidas, lineasEnPesos, LineaMoneda,
} from '@gestion/shared';
import { AuditoriaService } from '../../auditoria/auditoria.service';
import { conUnicidad } from '../../comun/errores';
import { paginacion } from '../../comun/paginado';
import { CLAVE_CONTEXTO, ContextoRequest } from '../../contexto/contexto';
import { AsientosService, RenglonAsiento } from '../../contabilidad/asientos/asientos.service';
import { ComprasStock } from '../../stock/compras-stock';
import { verificarSeriesUnicas, type RenglonConLotes } from '../../stock/lotes/lotes';
import { PlanCuentasService } from '../../contabilidad/plan-cuentas/plan-cuentas.service';
import { MonedasService } from '../../monedas/monedas.service';
import { NumeracionService } from '../../numeracion/numeracion.service';
import { TenantPrisma, TxEmpresa } from '../../prisma/tenant-prisma.service';
import { bloquear } from '../comun';
import { ConceptoCuenta } from '../config/conceptos';
import { ConfigComprasService } from '../config/config-compras.service';
import { DatosComprobante, DatosDespacho } from './dto';
import { detectarDiferencias, LineaTresVias } from './tres-vias';

import { correspondeVerificar, VerificacionArcaService } from './verificacion-arca.service';
import type { VerificacionArca } from '@prisma/client';
import { exigirMoneda } from '../../monedas/habilitadas';

const D = Prisma.Decimal;
type Dec = Prisma.Decimal;

const DUPLICADO = 'Este comprobante ya fue cargado';
const DIFERENCIAS = 'Hay diferencias con la orden de compra';
const ETIQUETA_TIPO = { FACTURA: 'Factura', NOTA_DEBITO: 'Nota de débito', NOTA_CREDITO: 'Nota de crédito', TICKET: 'Ticket', DESPACHO_IMPORTACION: 'Despacho de importación' } as const;

/** Formato de importe argentino: 1234.5 → "1.234,50". */
export function formatoPesos(d: Dec): string {
  const [ent, dec] = d.abs().toFixed(2).split('.');
  return `${d.isNegative() ? '-' : ''}${ent.replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${dec}`;
}

const sumarDias = (f: Date, dias: number) => new Date(f.getTime() + dias * 86400000);

export interface FiltroComprobantes {
  terceroId?: string;
  tipo?: string;
  estado?: string;
  /** E69: VERIFICADO, OBSERVADO o SIN_VERIFICAR */
  verificacion?: string;
  desde?: string;
  hasta?: string;
  pagina?: string;
  porPagina?: string;
}

@Injectable()
export class ComprobantesService {
  constructor(
    private readonly tenant: TenantPrisma,
    private readonly auditoria: AuditoriaService,
    private readonly numeracion: NumeracionService,
    private readonly monedas: MonedasService,
    private readonly config: ConfigComprasService,
    private readonly asientos: AsientosService,
    private readonly plan: PlanCuentasService,
    private readonly cls: ClsService,
    private readonly stock: ComprasStock,
    private readonly rubros: RubrosService,
    private readonly bienes: BienesService,
    private readonly verificacion: VerificacionArcaService,
  ) {}

  async listar(f: FiltroComprobantes) {
    const where: Prisma.ComprobanteCompraWhereInput = {
      terceroId: f.terceroId || undefined,
      tipo: f.tipo ? (f.tipo as Prisma.ComprobanteCompraWhereInput['tipo']) : undefined,
      estado: f.estado ? (f.estado as Prisma.ComprobanteCompraWhereInput['estado']) : undefined,
      verificacionArca: f.verificacion && ['VERIFICADO', 'OBSERVADO', 'SIN_VERIFICAR'].includes(f.verificacion) ? (f.verificacion as VerificacionArca) : undefined,
      fechaContable: { gte: f.desde ? new Date(`${f.desde}T00:00:00Z`) : undefined, lte: f.hasta ? new Date(`${f.hasta}T00:00:00Z`) : undefined },
    };
    const [items, total] = await Promise.all([
      this.tenant.db.comprobanteCompra.findMany({
        where, include: { tercero: { select: { razonSocial: true, cuit: true } } },
        orderBy: [{ fechaContable: 'desc' }, { numeroInterno: 'desc' }], ...paginacion(f),
      }),
      this.tenant.db.comprobanteCompra.count({ where }),
    ]);
    return { items, total };
  }

  async obtener(id: string, tx: TxEmpresa = this.tenant.db) {
    const c = await tx.comprobanteCompra.findUnique({
      where: { id },
      include: {
        tercero: { select: { id: true, razonSocial: true, cuit: true } },
        renglones: { orderBy: { orden: 'asc' } }, ivas: { orderBy: { alicuota: 'asc' } }, percepcionesIibb: true,
      },
    });
    if (!c) throw new NotFoundException('Comprobante no encontrado');
    const asientoDe = async (aid: string | null) => {
      if (!aid) return null;
      const a = await tx.asiento.findUnique({ where: { id: aid }, include: { renglones: true } });
      if (!a) return null;
      const cuentas = await tx.cuentaContable.findMany({ where: { id: { in: a.renglones.map((r) => r.cuentaContableId) } } });
      return {
        ...a,
        renglones: a.renglones.map((r) => {
          const cc = cuentas.find((x) => x.id === r.cuentaContableId);
          return { ...r, cuentaCodigo: cc?.codigo, cuentaNombre: cc?.nombre };
        }),
      };
    };
    const irIds = c.renglones.map((r) => r.informeRecepcionRenglonId).filter((x): x is string => !!x);
    const ocIds = c.renglones.map((r) => r.ordenCompraRenglonId).filter((x): x is string => !!x);
    const recepciones = irIds.length
      ? await tx.informeRecepcion.findMany({ where: { renglones: { some: { id: { in: irIds } } } }, select: { id: true, numero: true, remitoNumero: true } })
      : [];
    const ordenes = ocIds.length
      ? await tx.ordenCompra.findMany({ where: { renglones: { some: { id: { in: ocIds } } } }, select: { id: true, numero: true } })
      : [];
    return { ...c, asiento: await asientoDe(c.asientoId), asientoAnulacion: await asientoDe(c.asientoAnulacionId), recepciones, ordenes };
  }

  async crear(d: DatosComprobante) {
    const c = await conUnicidad(DUPLICADO, () => this.tenant.transaccion((tx) => this.confirmar(tx, d), { isolationLevel: 'ReadCommitted' }), ['terceroId', 'puntoVenta', 'numero']);
    // E69: la consulta a ARCA va después del commit (no retiene la numeración ni los saldos mientras espera la red)
    if (!correspondeVerificar(c)) return c;
    // Lo que falle después del commit no convierte en error un alta ya confirmada; se conservan las advertencias del alta
    try {
      await this.verificacion.verificarAlGuardar(c.id);
      return { ...(await this.obtener(c.id)), advertencias: c.advertencias };
    } catch {
      return c;
    }
  }

  /** E69: vuelve a consultar a ARCA. */
  async verificarArca(id: string) {
    await this.verificacion.verificar(id);
    return this.obtener(id);
  }

  /** E69: corrige el código de autorización (guarda, audita) y vuelve a verificar. */
  async corregirAutorizacion(id: string, d: { codigoAutorizacion: string; modoAutorizacion: 'CAE' | 'CAEA' | 'CAI' }) {
    const c = await this.verificacion.verificable(id);
    await this.tenant.transaccion(async (tx) => {
      await tx.comprobanteCompra.update({ where: { id }, data: { codigoAutorizacion: d.codigoAutorizacion, modoAutorizacion: d.modoAutorizacion } });
      await this.auditoria.registrar(tx, {
        entidad: 'ComprobanteCompra', entidadId: id, accion: 'MODIFICAR',
        datos: { codigoAutorizacion: d.codigoAutorizacion, modoAutorizacion: d.modoAutorizacion, anterior: { codigoAutorizacion: c.codigoAutorizacion, modoAutorizacion: c.modoAutorizacion } },
      });
    });
    return this.verificarArca(id);
  }

  private async confirmar(tx: TxEmpresa, d: DatosComprobante) {
    const empresaId = this.tenant.empresaId;
    const ctx = this.cls.get<ContextoRequest>(CLAVE_CONTEXTO);
    const esNotaCD = d.tipo === 'NOTA_CREDITO' || d.tipo === 'NOTA_DEBITO';
    await verificarMesesAbiertos(tx, this.tenant.empresaId, d.fechaContable);

    // 1. Proveedor y letra
    const prov = await tx.tercero.findUnique({ where: { id: d.terceroId } });
    if (!prov || !prov.esProveedor || !prov.activo) throw new BadRequestException('El tercero no es un proveedor activo');
    const empresa = await tx.empresa.findUniqueOrThrow({ where: { id: empresaId } });
    const letra = d.tipo === 'TICKET' ? null : (d.letra as Letra);
    const fce = !!d.fce;
    if (fce && (!letra || letra === 'M')) throw new BadRequestException('La factura de crédito MiPyME es una factura, nota de débito o de crédito A, B o C');
    if (letra && !letrasValidas(empresa.condicionIva as CondicionIva, prov.condicionIva as CondicionIva).includes(letra))
      throw new BadRequestException(`La letra ${letra} no corresponde para este proveedor`);

    // 2. Duplicado (la restricción única cubre la carrera)
    const dup = await tx.comprobanteCompra.findFirst({
      where: { terceroId: d.terceroId, tipo: d.tipo, letra: letra ?? '', fce, puntoVenta: d.puntoVenta, numero: d.numero },
    });
    if (dup) throw new ConflictException(DUPLICADO);

    if (d.depositoId && !(await tx.deposito.findUnique({ where: { id: d.depositoId } }))) throw new BadRequestException('Depósito inexistente');
    // E36: artículos, centros de costo y comprobante asociado de la empresa activa
    await verificarDeEmpresa(tx, [
      ['comprobanteCompra', d.comprobanteAsociadoId],
      ...d.renglones.flatMap((r) => [['articulo', r.articuloId], ['centroCosto', r.centroCostoId]] as ['articulo' | 'centroCosto', string | null | undefined][]),
    ]);

    verificarSeriesUnicas(d.renglones);
    // 3. Renglones: vínculos, cuentas y datos para 3 vías
    if (esNotaCD && d.renglones.some((r) => r.origen !== 'DIRECTO' && r.origen !== 'DEVOLUCION'))
      throw new BadRequestException('Las notas de crédito y débito solo admiten renglones directos');
    // E60: devoluciones al proveedor y casilla Devuelve mercadería (solo notas de crédito)
    const conDevolucion = d.renglones.some((r) => r.origen === 'DEVOLUCION');
    if (conDevolucion && d.tipo !== 'NOTA_CREDITO') throw new BadRequestException('Los renglones de devolución al proveedor van en notas de crédito');
    if (d.devuelveMercaderia) {
      if (d.tipo !== 'NOTA_CREDITO') throw new BadRequestException('Solo las notas de crédito devuelven mercadería');
      if (conDevolucion) throw new BadRequestException('La mercadería ya salió con la devolución al proveedor');
      if (!d.depositoId) throw new BadRequestException('Indique el depósito');
    }
    const devIds = d.renglones.map((r) => (r.origen === 'DEVOLUCION' ? r.remitoRenglonId : null)).filter((x): x is string => !!x);
    await bloquear(tx, 'RemitoRenglon', empresaId, devIds);
    const devRenglones = await tx.remitoRenglon.findMany({ where: { id: { in: devIds } }, include: { remito: true } });
    const aAcreditar = new Map<string, Dec>();
    const irIds = d.renglones.map((r) => r.informeRecepcionRenglonId).filter((x): x is string => !!x);
    await bloquear(tx, 'InformeRecepcionRenglon', empresaId, irIds);
    const irRenglones = await tx.informeRecepcionRenglon.findMany({ where: { id: { in: irIds } }, include: { informeRecepcion: true } });
    const ocIds = [
      ...d.renglones.map((r) => r.ordenCompraRenglonId).filter((x): x is string => !!x),
      ...irRenglones.map((r) => r.ordenCompraRenglonId),
    ];
    await bloquear(tx, 'OrdenCompraRenglon', empresaId, ocIds);
    const ocRenglones = await tx.ordenCompraRenglon.findMany({ where: { id: { in: ocIds } }, include: { ordenCompra: true } });
    const articulos = await tx.articulo.findMany({
      where: { id: { in: [...d.renglones.map((r) => r.articuloId), ...ocRenglones.map((r) => r.articuloId)].filter((x): x is string => !!x) } },
    });
    const gastoDefecto = await this.config.cuenta(tx, 'GASTO_POR_DEFECTO');
    const cuentaCompra = (articuloId: string | null | undefined) => articulos.find((a) => a.id === articuloId)?.cuentaCompraId ?? gastoDefecto;
    // Cuentas de stock: solo si hay artículos que controlan stock (las empresas sin stock no necesitan esos conceptos)
    const hayStock = articulos.some((a) => a.controlaStock);
    const [cuentaMercaderias, cuentaAFacturar] = hayStock ? await Promise.all([this.stock.cuentaRenglon(tx, 'DIRECTO'), this.stock.cuentaRenglon(tx, 'RECEPCION')]) : ['', ''];
    let origenActual = 'DIRECTO';
    const cuentaArticulo = (articuloId: string | null | undefined) =>
      articulos.find((a) => a.id === articuloId)?.controlaStock ? (origenActual === 'RECEPCION' ? cuentaAFacturar : cuentaMercaderias) : cuentaCompra(articuloId);

    const lineas3v: LineaTresVias[] = [];
    // E140: moneda y cotización de la OC de cada renglón, para comparar el precio en la moneda de la factura
    const monedaOc = new Map<number, { monedaCodigo: string; cotizacion: Dec }>();
    // Cantidades pedidas en esta factura, sumadas por renglón de origen (recepción y OC),
    // para que repetir un renglón o facturar por la OC y por la recepción no supere lo pendiente.
    const acumulados = new Map<string, { indice: number; cantidad: Dec; pendiente: Dec }>();
    const acumular = (clave: string, indice: number, cantidad: number, pendiente: Dec) => {
      const a = acumulados.get(clave) ?? { indice, cantidad: new D(0), pendiente };
      a.cantidad = a.cantidad.plus(cantidad);
      acumulados.set(clave, a);
    };
    const renglones: (Omit<Prisma.ComprobanteCompraRenglonCreateManyInput, 'empresaId' | 'comprobanteId'>)[] = [];
    for (const [i, r] of d.renglones.entries()) {
      origenActual = r.origen;
      let importe: string;
      try {
        importe = importeRenglon(r);
      } catch (e) {
        throw new BadRequestException((e as Error).message);
      }
      let articuloId = r.articuloId ?? null;
      let ordenCompraRenglonId: string | null = null;
      let cuentaContableId: string;
      if (r.origen === 'DEVOLUCION') {
        const dr = devRenglones.find((x) => x.id === r.remitoRenglonId);
        if (!dr || dr.remito.tipo !== 'DEVOLUCION_PROVEEDOR') throw new NotFoundException('Renglón de devolución no encontrado');
        if (dr.remito.terceroId !== d.terceroId) throw new BadRequestException('La devolución es de otro proveedor');
        if (dr.remito.estado !== 'CONFIRMADO') throw new BadRequestException(dr.remito.estado === 'CERRADO' ? 'La devolución al proveedor está cerrada' : 'La devolución al proveedor está anulada');
        const q = (aAcreditar.get(dr.id) ?? new D(0)).plus(r.cantidad);
        aAcreditar.set(dr.id, q);
        const pendiente = new D(dr.cantidadAAcreditar).minus(dr.cantidadAcreditada);
        if (q.gt(pendiente)) throw new BadRequestException(`La cantidad a acreditar (${q.toString()}) supera lo pendiente de la devolución (${pendiente.toString()})`);
        articuloId = dr.articuloId;
        cuentaContableId = await this.config.cuenta(tx, 'MERCADERIA_A_ACREDITAR');
      } else if (r.origen === 'RECEPCION') {
        const ir = irRenglones.find((x) => x.id === r.informeRecepcionRenglonId);
        if (!ir) throw new NotFoundException('Renglón de recepción no encontrado');
        if (ir.informeRecepcion.terceroId !== d.terceroId) throw new BadRequestException('Todos los renglones deben ser del proveedor indicado');
        if (ir.informeRecepcion.estado !== 'CONFIRMADO') throw new BadRequestException('La recepción está anulada');
        const oc = ocRenglones.find((x) => x.id === ir.ordenCompraRenglonId)!;
        articuloId = oc.articuloId;
        ordenCompraRenglonId = oc.id;
        // Si la recepción no movió stock (se recibió antes de controlarlo), el renglón se registra como compra directa
        if (articulos.find((a) => a.id === articuloId)?.controlaStock && !(await this.stock.recepcionConStock(tx, ir.id))) origenActual = 'DIRECTO';
        cuentaContableId = cuentaArticulo(articuloId);
        lineas3v.push({ indice: i, precioFacturado: String(r.precioUnitario), precioOc: oc.precioUnitario.toString(), cantidadFacturada: '0', pendienteFacturar: '0' });
        monedaOc.set(i, oc.ordenCompra);
        acumular(`IR:${ir.id}`, i, r.cantidad, ir.cantidad.minus(ir.cantidadFacturada));
        acumular(`OC:${oc.id}`, i, r.cantidad, oc.cantidad.minus(oc.cantidadFacturada));
      } else if (r.origen === 'ORDEN_COMPRA') {
        const oc = ocRenglones.find((x) => x.id === r.ordenCompraRenglonId);
        if (!oc) throw new NotFoundException('Renglón de orden de compra no encontrado');
        if (oc.ordenCompra.terceroId !== d.terceroId) throw new BadRequestException('Todos los renglones deben ser del proveedor indicado');
        if (!['APROBADA', 'PARCIALMENTE_RECIBIDA', 'CUMPLIDA'].includes(oc.ordenCompra.estado)) throw new BadRequestException('La orden de compra no está aprobada');
        if (articulos.find((a) => a.id === oc.articuloId)?.controlaStock)
          throw new BadRequestException('Los artículos que controlan stock se facturan desde la recepción o como compra directa');
        articuloId = oc.articuloId;
        ordenCompraRenglonId = oc.id;
        cuentaContableId = cuentaArticulo(articuloId);
        lineas3v.push({ indice: i, precioFacturado: String(r.precioUnitario), precioOc: oc.precioUnitario.toString(), cantidadFacturada: '0', pendienteFacturar: '0' });
        monedaOc.set(i, oc.ordenCompra);
        acumular(`OC:${oc.id}`, i, r.cantidad, oc.cantidad.minus(oc.cantidadFacturada));
      } else {
        const stockDirecto = articulos.find((a) => a.id === articuloId)?.controlaStock;
        cuentaContableId = stockDirecto ? cuentaArticulo(articuloId) : (r.cuentaContableId ?? cuentaArticulo(articuloId));
        if (r.cuentaContableId && !stockDirecto) await this.plan.verificarImputable(tx, r.cuentaContableId, `renglones.${i}.cuentaContableId`);
      }
      renglones.push({
        orden: i + 1, origen: r.origen, informeRecepcionRenglonId: r.informeRecepcionRenglonId ?? null, ordenCompraRenglonId, remitoRenglonId: r.origen === 'DEVOLUCION' ? r.remitoRenglonId! : null,
        articuloId, descripcion: r.descripcion, cantidad: r.cantidad, precioUnitario: r.precioUnitario, bonificacionPct: r.bonificacionPct,
        alicuotaIva: r.alicuotaIva, cuentaContableId, centroCostoId: r.centroCostoId ?? null, importe,
      });
    }

    // 3b. Bienes de uso: cada renglón a la cuenta de un rubro trae los datos del bien (spec E14 §3)
    const rubrosRenglon = new Map<number, { id: string; vidaUtilMeses: number }>();
    if (d.tipo !== 'NOTA_CREDITO')
      for (const [i, r] of renglones.entries()) {
        const rubro = await this.rubros.rubroDeCuenta(tx, r.cuentaContableId);
        if (!rubro) continue;
        // Desde recepción u OC (cuenta tomada del artículo) el bien toma la descripción del renglón y la vida útil del rubro
        if (!d.renglones[i].bien && d.renglones[i].origen !== 'DIRECTO') d.renglones[i].bien = { descripcion: d.renglones[i].descripcion };
        if (!d.renglones[i].bien) throw new BadRequestException(`Indique el bien de uso del renglón ${i + 1}`);
        rubrosRenglon.set(i, rubro);
      }

    // 4. Totales y control contra el total del papel
    const discrimina = discriminaIva(letra);
    const tot = calcularTotales({
      discriminaIva: discrimina,
      renglones: renglones.map((r) => ({ importe: String(r.importe), alicuotaIva: Number(r.alicuotaIva) })),
      percepcionIva: String(d.percepcionIva), percepcionesIibb: d.percepcionesIibb.map((p) => String(p.importe)),
      impuestosInternos: String(d.impuestosInternos), noGravado: String(d.noGravado), exento: String(d.exento),
    });
    const total = new D(tot.total);
    const declarado = new D(d.totalDeclarado);
    if (total.minus(declarado).abs().gt('0.05'))
      throw new BadRequestException(`El total calculado ($${formatoPesos(total)}) no coincide con el total del comprobante ($${formatoPesos(declarado)})`);

    // 5. Cotización (antes del control de 3 vías: E140 convierte el precio de la OC a la moneda de la factura)
    await exigirMoneda(tx, d.monedaCodigo); // E130: dentro de la transacción
    const cotizacion = d.monedaCodigo === 'ARS' ? new D(1) : d.cotizacion ? new D(d.cotizacion) : await this.monedas.cotizacion(d.monedaCodigo, d.fechaEmision);
    for (const l of lineas3v) {
      const oc = monedaOc.get(l.indice);
      if (oc && oc.monedaCodigo !== d.monedaCodigo)
        l.precioOc = new D(l.precioOc).mul(oc.monedaCodigo === 'ARS' ? 1 : oc.cotizacion).div(cotizacion).toDecimalPlaces(4, D.ROUND_HALF_UP).toString(); // E173: 4 decimales, como el precio unitario y la sugerencia de la web
    }

    // 6. Control de 3 vías
    const p = await this.config.parametros(tx);
    for (const a of acumulados.values())
      lineas3v.push({ indice: a.indice, precioFacturado: '0', precioOc: '0', cantidadFacturada: a.cantidad.toString(), pendienteFacturar: a.pendiente.toString() });
    const vistas = new Set<string>();
    const diferencias = detectarDiferencias(lineas3v, { precioPct: p.toleranciaPrecioPct.toString(), cantidadPct: p.toleranciaCantidadPct.toString() })
      .filter((x) => !vistas.has(`${x.renglon}:${x.tipo}`) && vistas.add(`${x.renglon}:${x.tipo}`));
    if (diferencias.length) {
      if (p.modoTresVias === 'BLOQUEAR') throw new BadRequestException({ statusCode: 400, message: DIFERENCIAS, diferencias });
      if (!d.aceptoDiferencias) throw new UnprocessableEntityException({ statusCode: 422, message: DIFERENCIAS, diferencias });
    }

    const totalPesos = total.mul(cotizacion).toDecimalPlaces(2);

    // 7. Comprobante
    const numeroInterno = await this.numeracion.siguiente(tx, 'FC', 1);
    const fechaVencimiento = d.fechaVencimiento ?? sumarDias(d.fechaEmision, prov.diasPago);
    const comp = await tx.comprobanteCompra.create({
      data: {
        empresaId, numeroInterno, terceroId: d.terceroId, tipo: d.tipo, letra: letra ?? '', fce, puntoVenta: d.puntoVenta, numero: d.numero,
        codigoAutorizacion: d.codigoAutorizacion || null, modoAutorizacion: d.codigoAutorizacion ? (d.modoAutorizacion ?? 'CAE') : null,
        fechaEmision: d.fechaEmision, fechaContable: d.fechaContable, fechaVencimiento, monedaCodigo: d.monedaCodigo, cotizacion,
        netoGravado: tot.netoGravado, iva: tot.iva, percepcionIva: d.percepcionIva, destinoCreditoIva: d.destinoCreditoIva ?? (await this.destinoDelAsociado(tx, d.comprobanteAsociadoId)), impuestosInternos: d.impuestosInternos,
        noGravado: d.noGravado, exento: d.exento, total, totalPesos, comprobanteAsociadoId: d.comprobanteAsociadoId ?? null, depositoId: d.depositoId ?? null,
        aceptoDiferencias: diferencias.length > 0, devuelveMercaderia: !!d.devuelveMercaderia, creadoPor: ctx.usuarioId,
        renglones: { create: renglones.map((r) => ({ ...r, empresaId })) },
        ivas: { create: tot.ivaPorAlicuota.map((x) => ({ empresaId, alicuota: x.alicuota, base: x.base, importe: x.importe })) },
        percepcionesIibb: { create: d.percepcionesIibb.map((x) => ({ empresaId, jurisdiccion: x.jurisdiccion, importe: x.importe })) },
      },
    });

    // 8. Cantidades facturadas
    for (const r of renglones) {
      if (r.informeRecepcionRenglonId)
        await tx.informeRecepcionRenglon.update({ where: { id: r.informeRecepcionRenglonId }, data: { cantidadFacturada: { increment: r.cantidad as number } } });
      if (r.ordenCompraRenglonId)
        await tx.ordenCompraRenglon.update({ where: { id: r.ordenCompraRenglonId }, data: { cantidadFacturada: { increment: r.cantidad as number } } });
    }
    for (const [id, q] of aAcreditar) await tx.remitoRenglon.update({ where: { id }, data: { cantidadAcreditada: { increment: q } } });

    // 9. Cuenta corriente (la NC resta)
    const signo = d.tipo === 'NOTA_CREDITO' ? -1 : 1;
    await tx.movimientoCuentaCorriente.create({
      data: {
        empresaId, terceroId: d.terceroId, origenTipo: 'COMPRA', origenId: comp.id, fecha: d.fechaEmision, fechaVencimiento,
        monedaCodigo: d.monedaCodigo, importe: total.mul(signo), importePesos: totalPesos.mul(signo), saldo: total.mul(signo), saldoPesos: totalPesos.mul(signo),
      },
    });

    // 10. Asiento en pesos (antes, los artículos con stock: mismo orden de bloqueo que recepciones y documentos)
    await this.stock.bloquearArticulos(tx, renglones.map((r) => r.articuloId));
    const asiento = await this.generarAsiento(tx, {
      id: comp.id, tipo: d.tipo, letra, puntoVenta: d.puntoVenta, numero: d.numero, razonSocial: prov.razonSocial, fecha: d.fechaContable,
      renglones, iva: tot.iva, percepcionIva: String(d.percepcionIva),
      percepcionIibb: d.percepcionesIibb.reduce((s, x) => s.plus(x.importe), new D(0)).toString(),
      impuestosInternos: String(d.impuestosInternos), noGravadoExento: new D(d.noGravado).plus(d.exento).toString(),
      total: tot.total, cotizacion: cotizacion.toString(),
    });
    await tx.comprobanteCompra.update({ where: { id: comp.id }, data: { asientoId: asiento.id } });

    // 11. Stock (spec §4)
    const conIds = await tx.comprobanteCompraRenglon.findMany({ where: { comprobanteId: comp.id }, orderBy: { orden: 'asc' } });
    // 11b. Bienes de uso al valor en pesos que debitó el asiento
    if (rubrosRenglon.size)
      await this.bienes.crearDesdeFactura(tx, d.fechaContable, [...rubrosRenglon].map(([i, rubro]) => ({
        id: conIds[i].id, rubroId: rubro.id, vidaRubro: rubro.vidaUtilMeses, valorPesos: new D(asiento.pesos.get(`r${i}`)!), bien: d.renglones[i].bien!, centroCostoId: d.renglones[i].centroCostoId ?? null,
      })), d.monedaCodigo === 'ARS' ? undefined : { codigo: d.monedaCodigo, cotizacion });
    const advertencias = await this.stock.alFacturar(tx, {
      id: comp.id, tipo: d.tipo, fecha: d.fechaContable, depositoId: d.depositoId ?? null, cotizacion, devuelveMercaderia: !!d.devuelveMercaderia,
      descripcion: `${ETIQUETA_TIPO[d.tipo]} ${letra ?? ''} ${d.puntoVenta}-${d.numero} - ${prov.razonSocial}`.replace(/\s+/g, ' '),
      renglones: conIds.map((r) => ({ ...r, lotes: d.renglones[r.orden - 1]?.lotes as RenglonConLotes['lotes'], series: d.renglones[r.orden - 1]?.series })),
      pesos: new Map([...asiento.pesos].filter(([k]) => /^r\d+$/.test(k)).map(([k, v]) => [Number(k.slice(1)) + 1, new D(v)])),
    });

    await this.auditoria.registrar(tx, {
      entidad: 'ComprobanteCompra', entidadId: comp.id, accion: 'CREAR',
      datos: { numeroInterno, comprobante: `${d.tipo} ${letra ?? ''} ${d.puntoVenta}-${d.numero}`, ...(diferencias.length ? { diferencias } : {}) },
    });
    return { ...(await this.obtener(comp.id, tx)), advertencias };
  }

  /**
   * Despacho de importación (spec E41 §4–§5): contra la Aduana, en pesos, sin letra ni número. La deuda es lo liquidado
   * (IVA, percepciones, derechos y tasa); la base imponible solo sirve para el IVA y los libros.
   */
  crearDespacho(d: DatosDespacho) {
    return this.tenant.transaccion(async (tx) => {
      const empresaId = this.tenant.empresaId;
      const ctx = this.cls.get<ContextoRequest>(CLAVE_CONTEXTO);
      if (d.letra != null || d.puntoVenta != null || d.numero != null) throw new BadRequestException('El despacho no lleva letra ni número de comprobante');
      const fechaContable = d.fechaContable ?? d.fechaEmision;
      await verificarMesesAbiertos(tx, empresaId, fechaContable);
      // Pulido E42: los despachos de la empresa se serializan (número duplicado y alta de la Aduana simultáneos)
      await tx.$executeRawUnsafe('SELECT pg_advisory_xact_lock(hashtext($1))', `aduana:${empresaId}`);
      if (await tx.comprobanteCompra.findFirst({ where: { numeroDespacho: d.numeroDespacho }, select: { id: true } })) throw new BadRequestException(`Ya existe el despacho ${d.numeroDespacho}`);
      const aduana = await terceroAduana(tx, empresaId, () => this.numeracion.siguiente(tx, 'TERCERO', 0));
      const tot = calcularTotales({
        discriminaIva: true, renglones: d.renglones.map((r) => ({ importe: new D(r.base).toFixed(2), alicuotaIva: r.alicuotaIva })),
        percepcionIva: '0', percepcionesIibb: [], impuestosInternos: '0', noGravado: '0', exento: '0',
      });
      const iibb = d.percepcionesIibb.reduce((acc, x) => acc.plus(x.importe), new D(0));
      const costo = new D(d.derechosImportacion).plus(d.tasaEstadistica);
      const total = new D(tot.iva).plus(d.percepcionIva).plus(d.percepcionGanancias).plus(iibb).plus(costo);
      const declarado = new D(d.totalDeclarado);
      if (total.minus(declarado).abs().gt('0.05'))
        throw new BadRequestException(`El total calculado ($${formatoPesos(total)}) no coincide con el total del comprobante ($${formatoPesos(declarado)})`);
      const numeroInterno = await this.numeracion.siguiente(tx, 'FC', 1);
      const fechaVencimiento = d.fechaVencimiento ?? d.fechaEmision;
      const comp = await tx.comprobanteCompra.create({
        data: {
          // Sin punto de venta ni número propio: el número interno mantiene única la clave del comprobante
          empresaId, numeroInterno, terceroId: aduana.id, tipo: 'DESPACHO_IMPORTACION', letra: '', puntoVenta: 0, numero: numeroInterno, numeroDespacho: d.numeroDespacho,
          fechaEmision: d.fechaEmision, fechaContable, fechaVencimiento, monedaCodigo: 'ARS', cotizacion: new D(1),
          netoGravado: tot.netoGravado, iva: tot.iva, percepcionIva: d.percepcionIva, percepcionGanancias: d.percepcionGanancias,
          derechosImportacion: d.derechosImportacion, tasaEstadistica: d.tasaEstadistica, destinoCreditoIva: d.destinoCreditoIva ?? 'GRAVADO',
          impuestosInternos: 0, noGravado: 0, exento: 0, total, totalPesos: total, creadoPor: ctx.usuarioId,
          ivas: { create: tot.ivaPorAlicuota.map((x) => ({ empresaId, alicuota: x.alicuota, base: x.base, importe: x.importe })) },
          percepcionesIibb: { create: d.percepcionesIibb.map((x) => ({ empresaId, jurisdiccion: x.jurisdiccion, importe: x.importe })) },
        },
      });
      await tx.movimientoCuentaCorriente.create({
        data: { empresaId, terceroId: aduana.id, origenTipo: 'COMPRA', origenId: comp.id, fecha: d.fechaEmision, fechaVencimiento, monedaCodigo: 'ARS', importe: total, importePesos: total, saldo: total, saldoPesos: total },
      });
      const asiento = await this.generarAsiento(tx, {
        id: comp.id, tipo: 'DESPACHO_IMPORTACION', letra: null, puntoVenta: 0, numero: numeroInterno, razonSocial: aduana.razonSocial, fecha: fechaContable,
        renglones: costo.gt(0) ? [{ cuentaContableId: await this.config.cuenta(tx, 'COSTO_IMPORTACION'), importe: costo.toFixed(2) }] : [],
        iva: tot.iva, percepcionIva: String(d.percepcionIva), percepcionIibb: iibb.toFixed(2), percepcionGanancias: String(d.percepcionGanancias),
        impuestosInternos: '0', noGravadoExento: '0', total: total.toFixed(2), cotizacion: '1', descripcion: `Despacho de importación ${d.numeroDespacho} - ${aduana.razonSocial}`,
      });
      await tx.comprobanteCompra.update({ where: { id: comp.id }, data: { asientoId: asiento.id } });
      await this.auditoria.registrar(tx, { entidad: 'ComprobanteCompra', entidadId: comp.id, accion: 'CREAR', datos: { numeroInterno, comprobante: `Despacho ${d.numeroDespacho}` } });
      return this.obtener(comp.id, tx);
    });
  }

  /** Anula: contraasiento, cuenta corriente en 0 y libera cantidades facturadas. */
  /** Revisión E40: sin destino indicado, la NC o ND hereda el de su comprobante asociado. */
  private async destinoDelAsociado(tx: TxEmpresa, asociadoId: string | null | undefined) {
    if (!asociadoId) return 'GRAVADO' as const;
    return (await tx.comprobanteCompra.findUnique({ where: { id: asociadoId }, select: { destinoCreditoIva: true } }))?.destinoCreditoIva ?? 'GRAVADO';
  }

  async opciones() {
    const c = await this.tenant.db.configImpuestos.findFirst({ select: { prorrateoIva: true } });
    return { prorrateoIva: !!c?.prorrateoIva };
  }

  /** Cambia el destino del crédito de IVA de una compra confirmada (spec E40 §3), salvo que su mes de IVA esté cerrado. */
  cambiarDestinoIva(id: string, destino: 'GRAVADO' | 'EXENTO' | 'COMUN') {
    return this.tenant.transaccion(async (tx) => {
      const c = await tx.comprobanteCompra.findUnique({ where: { id } });
      if (!c) throw new NotFoundException('Comprobante inexistente');
      if (c.estado !== 'CONFIRMADO') throw new BadRequestException('Solo se cambia el destino de una compra confirmada');
      await verificarMesIvaAbierto(tx, this.tenant.empresaId, c.fechaContable);
      await tx.comprobanteCompra.update({ where: { id }, data: { destinoCreditoIva: destino } });
      await this.auditoria.registrar(tx, { entidad: 'ComprobanteCompra', entidadId: id, accion: 'MODIFICAR', datos: { destinoCreditoIva: destino, anterior: c.destinoCreditoIva } });
      return this.obtener(id, tx);
    });
  }

  anular(id: string, motivo: string) {
    return this.tenant.transaccion(async (tx) => {
      const c = await tx.comprobanteCompra.findUnique({ where: { id }, include: { renglones: true } });
      if (!c) throw new NotFoundException('Comprobante no encontrado');
      if (c.estado === 'ANULADO') throw new ConflictException('El comprobante ya está anulado');
      await verificarMesesAbiertos(tx, this.tenant.empresaId, c.fechaContable);
      const movId = (await tx.movimientoCuentaCorriente.findFirst({ where: { origenTipo: 'COMPRA', origenId: id }, select: { id: true } }))?.id;
      if (movId) await bloquear(tx, 'MovimientoCuentaCorriente', this.tenant.empresaId, [movId]);
      const mov = movId ? await tx.movimientoCuentaCorriente.findUniqueOrThrow({ where: { id: movId } }) : null;
      if (mov && !mov.saldo.eq(mov.importe)) throw new BadRequestException('El comprobante tiene pagos aplicados');

      const marcado = await tx.comprobanteCompra.updateMany({ where: { id, estado: 'CONFIRMADO' }, data: { estado: 'ANULADO', motivoAnulacion: motivo } });
      if (!marcado.count) throw new ConflictException('El comprobante ya está anulado');
      // Orden de bloqueo: renglones de devolución antes que los artículos (como en el alta)
      // E60: lo acreditado de las devoluciones al proveedor vuelve a quedar pendiente
      const devIds = c.renglones.map((r) => r.remitoRenglonId).filter((x): x is string => !!x);
      await bloquear(tx, 'RemitoRenglon', this.tenant.empresaId, devIds);
      if (devIds.length && (await tx.remitoRenglon.count({ where: { id: { in: devIds }, remito: { estado: 'CERRADO' } } })))
        throw new BadRequestException('La devolución al proveedor está cerrada: no se puede anular la nota de crédito');
      for (const r of c.renglones) if (r.remitoRenglonId) await tx.remitoRenglon.update({ where: { id: r.remitoRenglonId }, data: { cantidadAcreditada: { decrement: r.cantidad } } });

      const hoy = new Date(`${hoyEn(ZONA_ARGENTINA)}T00:00:00Z`);
      await this.stock.bloquearArticulos(tx, c.renglones.map((r) => r.articuloId));
      // Con bienes de uso, la anulación lleva la fecha de origen de la factura (el ajuste por inflación la neutraliza)
      const conBienes = await tx.bienUso.count({ where: { comprobanteCompraRenglonId: { in: c.renglones.map((r) => r.id) } } });
      const contra = c.asientoId ? await this.asientos.contraasiento(tx, c.asientoId, hoy, `Anulación: ${motivo}`, conBienes ? c.fechaContable : undefined) : null;
      await tx.comprobanteCompra.update({ where: { id }, data: { asientoAnulacionId: contra?.id ?? null } });
      if (mov) await tx.movimientoCuentaCorriente.update({ where: { id: mov.id }, data: { anulado: true, saldo: 0, saldoPesos: 0 } });

      await bloquear(tx, 'InformeRecepcionRenglon', this.tenant.empresaId, c.renglones.map((r) => r.informeRecepcionRenglonId).filter((x): x is string => !!x));
      await bloquear(tx, 'OrdenCompraRenglon', this.tenant.empresaId, c.renglones.map((r) => r.ordenCompraRenglonId).filter((x): x is string => !!x));
      for (const r of c.renglones) {
        if (r.informeRecepcionRenglonId)
          await tx.informeRecepcionRenglon.update({ where: { id: r.informeRecepcionRenglonId }, data: { cantidadFacturada: { decrement: r.cantidad } } });
        if (r.ordenCompraRenglonId)
          await tx.ordenCompraRenglon.update({ where: { id: r.ordenCompraRenglonId }, data: { cantidadFacturada: { decrement: r.cantidad } } });
      }
      await this.stock.alAnularFactura(tx, id, hoy, motivo);
      await this.bienes.alAnularFactura(tx, c.renglones.map((r) => r.id));
      await this.auditoria.registrar(tx, { entidad: 'ComprobanteCompra', entidadId: id, accion: 'ANULAR', datos: { motivo } });
      return this.obtener(id, tx);
    });
  }

  private async generarAsiento(
    tx: TxEmpresa,
    c: {
      id: string; tipo: DatosComprobante['tipo'] | 'DESPACHO_IMPORTACION'; letra: Letra | null; puntoVenta: number; numero: number; razonSocial: string; fecha: Date;
      renglones: { cuentaContableId: string; centroCostoId?: string | null; importe: unknown }[];
      iva: string; percepcionIva: string; percepcionIibb: string; impuestosInternos: string; noGravadoExento: string; total: string; cotizacion: string;
      /** Despacho de importación (E41) */
      percepcionGanancias?: string; descripcion?: string;
    },
  ) {
    const esNC = c.tipo === 'NOTA_CREDITO';
    const debe: 'DEBE' | 'HABER' = esNC ? 'HABER' : 'DEBE';
    const haber: 'DEBE' | 'HABER' = esNC ? 'DEBE' : 'HABER';
    const cuentas = new Map<string, { cuentaContableId: string; centroCostoId: string | null }>();
    const lineas: LineaMoneda[] = [];
    const agregar = (clave: string, cuentaContableId: string, centroCostoId: string | null, lado: 'DEBE' | 'HABER', importe: string) => {
      if (new D(importe).isZero()) return;
      cuentas.set(clave, { cuentaContableId, centroCostoId });
      lineas.push({ clave, lado, importe });
    };
    c.renglones.forEach((r, i) => agregar(`r${i}`, r.cuentaContableId, r.centroCostoId ?? null, debe, String(r.importe)));
    const conceptos: [ConceptoCuenta, string][] = [
      ['IVA_CREDITO_FISCAL', c.iva], ['PERCEPCION_IVA', c.percepcionIva], ['PERCEPCION_IIBB', c.percepcionIibb], ['PERCEPCION_GANANCIAS', c.percepcionGanancias ?? '0'],
      ['IMPUESTOS_INTERNOS', c.impuestosInternos], ['GASTO_POR_DEFECTO', c.noGravadoExento],
    ];
    for (const [concepto, importe] of conceptos)
      if (!new D(importe).isZero()) agregar(concepto, await this.config.cuenta(tx, concepto), null, debe, importe);
    agregar('PROVEEDORES', await this.config.cuenta(tx, 'PROVEEDORES'), null, haber, c.total);

    const enPesos = lineasEnPesos(lineas, c.cotizacion);
    const renglones: RenglonAsiento[] = enPesos.map((l) => ({
      ...cuentas.get(l.clave)!,
      debe: l.lado === 'DEBE' ? l.importe : undefined,
      haber: l.lado === 'HABER' ? l.importe : undefined,
    }));
    const numero = `${String(c.puntoVenta).padStart(5, '0')}-${String(c.numero).padStart(8, '0')}`;
    const pesos = new Map(enPesos.map((l) => [l.clave, l.importe]));
    const generado = await this.asientos.generar(tx, {
      fecha: c.fecha, descripcion: c.descripcion ?? `${ETIQUETA_TIPO[c.tipo]} ${c.letra ?? ''} ${numero} - ${c.razonSocial}`.replace(/\s+/g, ' '),
      origenTipo: 'COMPRA', origenId: c.id, renglones,
    });
    return { ...generado, pesos };
  }
}
