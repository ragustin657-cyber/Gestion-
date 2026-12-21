import { verificarMesIibbAbierto, verificarMesIvaAbierto } from '../../impuestos/posicion-iva/bloqueo';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ClsService } from 'nestjs-cls';
import { AuditoriaService } from '../../auditoria/auditoria.service';
import { bloquear } from '../../compras/comun';
import { ConfigComprasService } from '../../compras/config/config-compras.service';
import { AsientosService, RenglonAsiento } from '../../contabilidad/asientos/asientos.service';
import { CLAVE_CONTEXTO, ContextoRequest } from '../../contexto/contexto';
import { NumeracionService } from '../../numeracion/numeracion.service';
import { TenantPrisma, TxEmpresa } from '../../prisma/tenant-prisma.service';
import { IngresosService } from '../../tesoreria/operaciones/ingresos.service';
import { cotizacion, D, Dec, hoy } from '../../tesoreria/operaciones/tesoreria-comun';
import { AplicacionesService } from '../aplicaciones/aplicaciones.service';
import { numeroVenta } from '../comprobantes/comprobantes.service';
import { importeAR } from '../pdf/pdf-venta';
import { DatosRecibo } from './dto';
import { formatearCuit } from '@gestion/shared';
import { DatosPdfRecibo, FilaRecibo, pdfRecibo } from './pdf-recibo';

const NOMBRE_VENTA = { FACTURA: 'Factura', NOTA_DEBITO: 'Nota de débito', NOTA_CREDITO: 'Nota de crédito' } as const;
const fAR = (d: Date) => d.toISOString().slice(0, 10).split('-').reverse().join('/');
const RETENCION: Record<string, string> = { IVA: 'Retención de IVA', GANANCIAS: 'Retención de Ganancias', IIBB: 'Retención de IIBB', SUSS: 'Retención de SUSS' };

const CUENTA_RETENCION = { IVA: 'RETENCION_SUFRIDA_IVA', GANANCIAS: 'RETENCION_SUFRIDA_GANANCIAS', IIBB: 'RETENCION_SUFRIDA_IIBB', SUSS: 'RETENCION_SUFRIDA_SUSS' } as const;
type Num = { toString(): string };
/** Valores recibidos del recibo, cada uno con la moneda en que entró (revisión E127: cheques y transferencias también). Los cupones son siempre en pesos. */
export function filasValores(i: {
  efectivo: { monedaCodigo: string; importe: Num }[];
  cheques: { banco: string; numero: string; fechaPago: Date; importe: Num; monedaCodigo: string }[];
  transferencias: { referencia: string | null; fecha: Date; importe: Num; monedaCodigo: string }[];
  cupones: { tarjeta: string; numero: string | null; cuotas: number; importe: Num }[];
}): FilaRecibo[] {
  return [
    ...i.efectivo.map((e) => ({ descripcion: 'Efectivo', importe: e.importe.toString(), moneda: e.monedaCodigo })),
    ...i.cheques.map((c) => ({ descripcion: `Cheque ${c.banco} N° ${c.numero} (pago ${fAR(c.fechaPago)})`, importe: c.importe.toString(), moneda: c.monedaCodigo })),
    ...i.transferencias.map((t) => ({ descripcion: `Transferencia${t.referencia ? ` ${t.referencia}` : ''} del ${fAR(t.fecha)}`, importe: t.importe.toString(), moneda: t.monedaCodigo })),
    ...i.cupones.map((c) => ({ descripcion: `Tarjeta ${c.tarjeta}${c.numero ? ` cupón ${c.numero}` : ''}${c.cuotas > 1 ? ` en ${c.cuotas} cuotas` : ''}`, importe: c.importe.toString(), moneda: 'ARS' })),
  ];
}

const INCLUIR = { retenciones: true } satisfies Prisma.ReciboInclude;

@Injectable()
export class RecibosService {
  constructor(
    private readonly tenant: TenantPrisma,
    private readonly ingresos: IngresosService,
    private readonly aplicaciones: AplicacionesService,
    private readonly asientos: AsientosService,
    private readonly cuentas: ConfigComprasService,
    private readonly numeracion: NumeracionService,
    private readonly auditoria: AuditoriaService,
    private readonly cls: ClsService,
  ) {}

  async obtener(id: string, tx: TxEmpresa = this.tenant.db) {
    const r = await tx.recibo.findUnique({ where: { id }, include: INCLUIR });
    if (!r) throw new NotFoundException('Recibo no encontrado');
    const ing = r.ingresoId ? await tx.ingresoValores.findUnique({ where: { id: r.ingresoId }, include: { efectivo: true, cheques: true, transferencias: true } }) : null;
    const ingreso = ing ? (await this.ingresos.conCupones(tx, [ing]))[0] : null;
    const aplicaciones = await tx.aplicacionCobro.findMany({ where: { origenTipo: 'RECIBO', origenId: id } });
    const tercero = await tx.tercero.findUniqueOrThrow({ where: { id: r.terceroId } });
    return { ...r, tercero, ingreso, aplicaciones };
  }

  /** PDF del recibo (E117). */
  async pdf(id: string): Promise<{ nombre: string; contenido: Buffer }> {
    const datos = await this.datosPdf(id);
    return { nombre: `recibo-${datos.numero}.pdf`, contenido: await pdfRecibo(datos) };
  }

  /** Lo que muestra el PDF; el recibo anulado conserva los comprobantes que había cancelado (revisión E117). */
  async datosPdf(id: string): Promise<DatosPdfRecibo> {
    const db = this.tenant.db;
    const r = await this.obtener(id);
    const empresa = await db.empresa.findUniqueOrThrow({ where: { id: this.tenant.empresaId } });
    const anulado = r.estado === 'ANULADO';
    const aplicadas = r.aplicaciones.filter((a) => anulado || !a.anulada);
    const movs = await db.movimientoCuentaCorriente.findMany({ where: { id: { in: aplicadas.map((a) => a.debitoMovId) } } });
    const ventas = await db.comprobanteVenta.findMany({ where: { id: { in: movs.map((m) => m.origenId) } } });
    const aplicaciones = aplicadas.map((a) => {
      const v = ventas.find((x) => x.id === movs.find((m) => m.id === a.debitoMovId)?.origenId);
      return { descripcion: v ? `${NOMBRE_VENTA[v.tipo]} ${v.letra} ${numeroVenta(v.puntoVenta, v.numero ?? 0)}` : 'Comprobante', importe: a.importe.toString(), moneda: v?.monedaCodigo ?? 'ARS' };
    });
    const i = r.ingreso;
    const valores = i ? filasValores(i) : [];
    const retenciones = r.retenciones.map((x) => ({ descripcion: `${RETENCION[x.tipo] ?? x.tipo}${x.jurisdiccion ? ` (${x.jurisdiccion})` : ''} cert. ${x.numeroCertificado}`, importe: x.importe.toString() }));
    const numero = numeroVenta(r.puntoVenta, r.numero);
    return {
      numero, fecha: fAR(r.fecha), empresa: { razonSocial: empresa.razonSocial, cuit: formatearCuit(empresa.cuit), domicilio: empresa.domicilio },
      cliente: { razonSocial: r.tercero.razonSocial, cuit: r.tercero.cuit ? formatearCuit(r.tercero.cuit) : '' }, aplicaciones, valores, retenciones, total: r.total.toString(), anulado,
    };
  }

  /**
   * Recibo: los valores entran a la caja por un ingreso de Tesorería (sin su asiento ni su movimiento),
   * las retenciones sufridas van a sus cuentas y el total cancela comprobantes; lo que sobra queda a cuenta.
   */
  crear(d: DatosRecibo) {
    return this.tenant.transaccion(async (tx) => {
      const empresaId = this.tenant.empresaId;
      const tercero = await tx.tercero.findUnique({ where: { id: d.terceroId } });
      if (!tercero || !tercero.esCliente) throw new BadRequestException('Cliente inexistente');
      const pv = await tx.puntoVenta.findUnique({ where: { id: d.puntoVentaId } });
      if (!pv) throw new BadRequestException('Punto de venta inexistente');
      const caja = await tx.caja.findUnique({ where: { id: d.cajaId } });
      if (!caja) throw new BadRequestException('Caja inexistente');
      const hayValores = !!d.efectivo || d.cheques.length > 0 || d.transferencias.length > 0 || (d.cupones ?? []).length > 0;
      if (!hayValores && !d.retenciones.length) throw new BadRequestException('Ingrese al menos un valor o una retención');

      const numero = await this.numeracion.siguiente(tx, 'RECIBO', pv.numero);
      const etiqueta = `Recibo ${numeroVenta(pv.numero, numero)}`;
      const valores = hayValores
        ? await this.ingresos.crearEnTx(tx, { fecha: d.fecha, cajaId: d.cajaId, origen: 'CLIENTE', terceroId: d.terceroId, cuentaContableId: null, concepto: `${etiqueta} - ${tercero.razonSocial}`, efectivo: d.efectivo, cheques: d.cheques, transferencias: d.transferencias, cupones: d.cupones ?? [] }, { sinAsiento: true, sinCuentaCorriente: true })
        : null;
      const totalValores = valores?.totalPesos ?? new D(0);
      const totalRetenciones = d.retenciones.reduce((s: Dec, r) => s.plus(new D(r.importe).toDecimalPlaces(2)), new D(0));
      const total = totalValores.plus(totalRetenciones);

      // Lo aplicado, en pesos del día, no puede superar el total; cada comprobante, no más que su saldo
      const debitos = [];
      let aplicadoPesos = new D(0);
      for (const a of d.aplicaciones) {
        const c = await tx.comprobanteVenta.findUnique({ where: { id: a.comprobanteId } });
        if (!c || c.terceroId !== d.terceroId || c.estado !== 'AUTORIZADO' || c.tipo === 'NOTA_CREDITO') throw new BadRequestException('Solo se aplican facturas y notas de débito autorizadas del cliente');
        const mov = await tx.movimientoCuentaCorriente.findFirstOrThrow({ where: { origenTipo: 'VENTA', origenId: c.id, anulado: false } });
        const importe = new D(a.importe).toDecimalPlaces(2);
        if (importe.gt(mov.saldo)) throw new BadRequestException(`El comprobante ${numeroVenta(c.puntoVenta, c.numero)} tiene saldo ${importeAR(mov.saldo.toString())}`);
        aplicadoPesos = aplicadoPesos.plus(c.monedaCodigo === 'ARS' ? importe : importe.mul(await cotizacion(tx, c.monedaCodigo, d.fecha)).toDecimalPlaces(2));
        debitos.push({ mov, importe });
      }
      if (aplicadoPesos.gt(total)) throw new BadRequestException('Lo aplicado supera el total del recibo');

      // Revisión E37: las retenciones de IVA son fuente de la posición; no entran en un mes de IVA cerrado
      for (const r of d.retenciones.filter((x) => x.tipo === 'IVA')) await verificarMesIvaAbierto(tx, empresaId, r.fecha);
      for (const r of d.retenciones.filter((x) => x.tipo === 'IIBB')) await verificarMesIibbAbierto(tx, empresaId, r.fecha);
      const usuario = this.cls.get<ContextoRequest>(CLAVE_CONTEXTO).usuarioId;
      const recibo = await tx.recibo.create({
        data: {
          empresaId, puntoVentaId: pv.id, puntoVenta: pv.numero, numero, terceroId: d.terceroId, fecha: d.fecha, sucursalId: caja.sucursalId, cajaId: caja.id,
          ingresoId: valores?.ingreso.id ?? null, totalValores, totalRetenciones, total, creadoPor: usuario,
          retenciones: { create: d.retenciones.map((r) => ({ empresaId, tipo: r.tipo, jurisdiccion: r.jurisdiccion ?? null, numeroCertificado: r.numeroCertificado, fecha: r.fecha, importe: r.importe })) },
        },
      });
      const credito = await tx.movimientoCuentaCorriente.create({
        data: { empresaId, terceroId: d.terceroId, origenTipo: 'RECIBO', origenId: recibo.id, fecha: d.fecha, fechaVencimiento: d.fecha, monedaCodigo: 'ARS', importe: total.neg(), importePesos: total.neg(), saldo: total.neg(), saldoPesos: total.neg() },
      });
      const { diferenciaCambio } = debitos.length
        ? await this.aplicaciones.aplicarEnTx(tx, { terceroId: d.terceroId, fecha: d.fecha, origenTipo: 'RECIBO', origenId: recibo.id, items: debitos.map((x) => ({ creditoMovId: credito.id, debitoMovId: x.mov.id, importe: x.importe })) })
        : { diferenciaCambio: new D(0) };

      const renglones: RenglonAsiento[] = [...(valores?.renglones ?? [])];
      for (const r of d.retenciones)
        renglones.push({ cuentaContableId: await this.cuentas.cuenta(tx, CUENTA_RETENCION[r.tipo]), debe: new D(r.importe).toFixed(2), detalle: `Retención ${r.tipo}${r.jurisdiccion ? ` ${r.jurisdiccion}` : ''} cert. ${r.numeroCertificado}` });
      renglones.push({ cuentaContableId: await this.cuentas.cuenta(tx, 'DEUDORES_POR_VENTAS'), haber: total.toFixed(2) });
      renglones.push(...(await this.aplicaciones.renglonesDiferencia(tx, diferenciaCambio)));
      const asiento = await this.asientos.generar(tx, { fecha: d.fecha, descripcion: `${etiqueta} - ${tercero.razonSocial}`, origenTipo: 'RECIBO', origenId: recibo.id, renglones });
      await tx.recibo.update({ where: { id: recibo.id }, data: { asientoId: asiento.id } });
      await this.auditoria.registrar(tx, { entidad: 'Recibo', entidadId: recibo.id, accion: 'CREAR', datos: { numero, total, aplicaciones: d.aplicaciones } });
      return { ...(await this.obtener(recibo.id, tx)), advertencias: valores?.ingreso.advertencias ?? [] };
    });
  }

  anular(id: string, motivo: string) {
    return this.tenant.transaccion(async (tx) => {
      await this.obtener(id, tx);
      await bloquear(tx, 'Recibo', this.tenant.empresaId, [id]);
      const r = await tx.recibo.findUniqueOrThrow({ where: { id } });
      if (r.estado === 'ANULADO') throw new BadRequestException('El recibo ya está anulado');
      // Caja antes que los movimientos de cuenta corriente: el mismo orden que el alta de un recibo (E70)
      if (r.ingresoId) {
        const ing = await tx.ingresoValores.findUniqueOrThrow({ where: { id: r.ingresoId }, select: { cajaId: true } });
        await bloquear(tx, 'Caja', this.tenant.empresaId, [ing.cajaId]);
      }
      for (const ret of await tx.reciboRetencion.findMany({ where: { reciboId: id, tipo: 'IVA' } })) await verificarMesIvaAbierto(tx, this.tenant.empresaId, ret.fecha);
      for (const ret of await tx.reciboRetencion.findMany({ where: { reciboId: id, tipo: 'IIBB' } })) await verificarMesIibbAbierto(tx, this.tenant.empresaId, ret.fecha);
      const mov = await tx.movimientoCuentaCorriente.findFirstOrThrow({ where: { origenTipo: 'RECIBO', origenId: id } });
      // Bloqueado antes de contar: una Aplicación concurrente sobre este crédito espera o ya se ve
      await bloquear(tx, 'MovimientoCuentaCorriente', this.tenant.empresaId, [mov.id]);
      if (await tx.aplicacionCobro.count({ where: { creditoMovId: mov.id, anulada: false, NOT: { origenTipo: 'RECIBO', origenId: id } } }))
        throw new BadRequestException('El saldo del recibo fue aplicado: deshaga primero la aplicación');
      await this.aplicaciones.revertirEnTx(tx, 'RECIBO', id);
      if (r.ingresoId) await this.ingresos.anularEnTx(tx, r.ingresoId, `Anulación del recibo ${numeroVenta(r.puntoVenta, r.numero)}: ${motivo}`);
      await tx.movimientoCuentaCorriente.update({ where: { id: mov.id }, data: { anulado: true, saldo: 0, saldoPesos: 0 } });
      const fecha = hoy() < r.fecha ? r.fecha : hoy();
      const contra = await this.asientos.contraasiento(tx, r.asientoId!, fecha, `Anulación del recibo ${numeroVenta(r.puntoVenta, r.numero)} - ${motivo}`);
      await tx.recibo.update({ where: { id }, data: { estado: 'ANULADO', asientoAnulacionId: contra.id, motivoAnulacion: motivo } });
      await this.auditoria.registrar(tx, { entidad: 'Recibo', entidadId: id, accion: 'ANULAR', datos: { motivo } });
      return this.obtener(id, tx);
    });
  }
}
