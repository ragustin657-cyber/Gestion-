import { bloquearBienes } from './amortizacion.service';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { NumeracionService } from '../numeracion/numeracion.service';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { hoyEn, ZONA_ARGENTINA } from '@gestion/shared';
import { BienUso, Prisma } from '@prisma/client';
import { ClsService } from 'nestjs-cls';
import { CLAVE_CONTEXTO, ContextoRequest } from '../contexto/contexto';
import { AsientosService } from '../contabilidad/asientos/asientos.service';
import { TenantPrisma, TxEmpresa } from '../prisma/tenant-prisma.service';
import { acumuladaEsperada, finDeVida, mesDe, valorTotal } from './calculo';
import { DatosBien, DatosBienRenglon, EdicionBien, ImpositivoBien } from './dto';

type Dec = Prisma.Decimal;
const D = Prisma.Decimal;
const dia = (f: Date | null) => (f ? f.toISOString().slice(0, 10) : null);
const hoy = () => new Date(`${hoyEn(ZONA_ARGENTINA)}T00:00:00Z`);

/** Bien con importes en texto y fechas 'AAAA-MM-DD'. */
export function bienSalida(b: BienUso) {
  return {
    ...b, valorOrigen: b.valorOrigen.toFixed(2), valorResidual: b.valorResidual.toFixed(2), amortizacionInicial: b.amortizacionInicial.toFixed(2),
    valorMonedaOrigen: b.valorMonedaOrigen?.toFixed(2) ?? null, cotizacionOrigen: b.cotizacionOrigen?.toFixed(6) ?? null,
    fechaAlta: dia(b.fechaAlta), fechaAmortizacionInicial: dia(b.fechaAmortizacionInicial), fechaBaja: dia(b.fechaBaja),
  };
}

@Injectable()
export class BienesService {
  constructor(private readonly tenant: TenantPrisma, private readonly asientos: AsientosService, private readonly cls: ClsService, private readonly numeracion: NumeracionService, private readonly auditoria: AuditoriaService) {}

  private usuario() {
    return this.cls.get<ContextoRequest>(CLAVE_CONTEXTO).usuarioId;
  }

  /** Amortización contabilizada vigente del bien, incluida la de la carga inicial. */
  async amortizadoVigente(tx: TxEmpresa, bienId: string): Promise<Dec> {
    const b = await tx.bienUso.findUniqueOrThrow({ where: { id: bienId } });
    const s = await tx.amortizacionBien.aggregate({ where: { bienId, proceso: { estado: 'VIGENTE' } }, _sum: { importe: true } });
    return new D(s._sum.importe ?? 0).plus(b.amortizacionInicial);
  }

  private async tieneAmortizaciones(tx: TxEmpresa, bienId: string) {
    return (await tx.amortizacionBien.count({ where: { bienId, proceso: { estado: 'VIGENTE' } } })) > 0;
  }

  /** E86: moneda extranjera del valor de origen (informativa). Sin moneda, los tres datos quedan vacíos. */
  private async datosMoneda(tx: TxEmpresa, d: { monedaCodigo?: string | null; valorMonedaOrigen?: number | null; cotizacionOrigen?: number | null }, valorOrigen: Dec) {
    if (!d.monedaCodigo) return { monedaCodigo: null, valorMonedaOrigen: null, cotizacionOrigen: null };
    if (d.monedaCodigo === 'ARS' || !(await tx.moneda.findUnique({ where: { codigo: d.monedaCodigo } }))) throw new BadRequestException('Moneda inexistente');
    if (!d.valorMonedaOrigen || !d.cotizacionOrigen) throw new BadRequestException('Indique el importe en moneda extranjera y la cotización');
    const importe = new D(d.valorMonedaOrigen).toDecimalPlaces(2), cotizacion = new D(d.cotizacionOrigen).toDecimalPlaces(6);
    if (!importe.times(cotizacion).toDecimalPlaces(2).equals(valorOrigen.toDecimalPlaces(2))) throw new BadRequestException('El valor de origen no coincide con el importe en moneda extranjera por la cotización');
    return { monedaCodigo: d.monedaCodigo, valorMonedaOrigen: importe, cotizacionOrigen: cotizacion };
  }

  private validarValores(valorOrigen: Dec, valorResidual: Dec) {
    if (valorResidual.gte(valorOrigen)) throw new BadRequestException('El valor residual debe ser menor que el valor de origen');
  }

  /** E83: centro de costo activo. */
  private async validarCentro(tx: TxEmpresa, id: string | null | undefined) {
    if (!id) return;
    const c = await tx.centroCosto.findFirst({ where: { id, activo: true } });
    if (!c) throw new BadRequestException('Centro de costo inexistente o inactivo');
  }

  /** E83: componentes de un solo nivel; el principal activo. */
  private async validarPadre(tx: TxEmpresa, padreId: string | null | undefined, bienId?: string) {
    if (!padreId) return;
    if (padreId === bienId) throw new BadRequestException('Un bien no puede ser componente de sí mismo');
    // Mismo bloqueo que bajas, ventas y amortizaciones: evita ciclos y componentes de un principal que se da de baja
    await bloquearBienes(tx, this.tenant.empresaId);
    const p = await tx.bienUso.findUnique({ where: { id: padreId } });
    if (!p) throw new BadRequestException('Bien principal inexistente');
    if (p.bienPadreId) throw new BadRequestException('Un componente no puede tener componentes');
    if (p.estado === 'BAJA') throw new BadRequestException('El bien principal está dado de baja');
    const enVenta = await tx.comprobanteVentaRenglon.findFirst({ where: { bienUsoId: padreId, comprobante: { emisionEnCurso: { not: null }, estado: { not: 'AUTORIZADO' } } } });
    if (enVenta) throw new BadRequestException(`El bien N° ${p.numero} se está vendiendo: no se le agregan componentes`);
    if (bienId && (await tx.bienUso.count({ where: { bienPadreId: bienId } }))) throw new BadRequestException('Un bien con componentes no puede ser componente de otro');
  }

  /** Número correlativo atómico (talonario BIEN_USO): dos altas simultáneas no chocan. */
  private siguienteNumero(tx: TxEmpresa) {
    return this.numeracion.siguiente(tx, 'BIEN_USO', 0);
  }

  /** Verifica los datos de bien de un renglón de factura (antes de crear la factura). */
  validarRenglon(bien: DatosBienRenglon, valorOrigen: Dec) {
    this.validarValores(valorOrigen, new D(bien.valorResidual ?? 0));
  }

  /** Bienes de una factura de proveedor: uno por renglón a la cuenta de un rubro (sin asiento propio). */
  /** `moneda`: la de la factura cuando no es en pesos (E86: el bien guarda el importe en esa moneda y la cotización). */
  async crearDesdeFactura(tx: TxEmpresa, fechaContable: Date, renglones: { id: string; rubroId: string; vidaRubro: number; valorPesos: Dec; bien: DatosBienRenglon; centroCostoId?: string | null }[], moneda?: { codigo: string; cotizacion: Dec }) {
    for (const r of renglones) {
      this.validarValores(r.valorPesos, new D(r.bien.valorResidual ?? 0));
      await tx.bienUso.create({
        data: {
          empresaId: this.tenant.empresaId, numero: await this.siguienteNumero(tx), descripcion: r.bien.descripcion, rubroId: r.rubroId, fechaAlta: fechaContable,
          valorOrigen: r.valorPesos, vidaUtilMeses: r.bien.vidaUtilMeses ?? r.vidaRubro, valorResidual: r.bien.valorResidual ?? 0, origen: 'FACTURA',
          comprobanteCompraRenglonId: r.id, centroCostoId: r.centroCostoId ?? null, creadoPor: this.usuario(),
          ...(moneda ? { monedaCodigo: moneda.codigo, valorMonedaOrigen: r.valorPesos.div(moneda.cotizacion).toDecimalPlaces(2), cotizacionOrigen: moneda.cotizacion } : {}),
        },
      });
    }
  }

  /** Al anular una factura de proveedor: rechaza si sus bienes ya tienen amortizaciones o baja; si no, los elimina. */
  async alAnularFactura(tx: TxEmpresa, renglonIds: string[]) {
    const bienes = await tx.bienUso.findMany({ where: { comprobanteCompraRenglonId: { in: renglonIds } }, orderBy: { numero: 'asc' } });
    for (const b of bienes) {
      if (b.estado === 'BAJA' || (await this.tieneAmortizaciones(tx, b.id))) throw new BadRequestException(`El bien N° ${b.numero} ya tiene amortizaciones o baja: anúlelas primero`);
      if (await tx.mejoraBienUso.count({ where: { bienId: b.id } })) throw new BadRequestException(`El bien N° ${b.numero} tiene mejoras: elimínelas primero`);
    }
    if (bienes.length) await tx.bienUso.deleteMany({ where: { id: { in: bienes.map((b) => b.id) } } });
  }

  async listar(f: { rubroId?: string; estado?: string; q?: string }) {
    const db = this.tenant.db;
    const bienes = await db.bienUso.findMany({
      where: { ...(f.rubroId ? { rubroId: f.rubroId } : {}), ...(f.estado === 'ACTIVO' || f.estado === 'BAJA' ? { estado: f.estado } : {}), ...(f.q ? { descripcion: { contains: f.q, mode: 'insensitive' } } : {}) },
      include: { rubro: { select: { nombre: true } }, bienPadre: { select: { id: true, numero: true, descripcion: true } }, mejoras: true }, orderBy: { numero: 'asc' },
    });
    const m = mesDe(hoy());
    return bienes.map((b) => {
      const acumulada = acumuladaEsperada(b, m);
      const { bienPadre, mejoras: _m, ...resto } = b;
      const total = valorTotal(b);
      return { ...bienSalida(resto), bienPadre, rubro: b.rubro.nombre, valorTotal: total.toFixed(2), acumulada: acumulada.toFixed(2), residual: total.minus(acumulada).toFixed(2) };
    });
  }

  async obtener(id: string, tx: TxEmpresa = this.tenant.db) {
    const b = await tx.bienUso.findUnique({ where: { id }, include: { bienPadre: { select: { id: true, numero: true, descripcion: true } }, componentes: { select: { id: true, numero: true, descripcion: true, estado: true }, orderBy: { numero: 'asc' } }, mejoras: { orderBy: [{ fecha: 'asc' }, { creadoEn: 'asc' }] }, rubro: true, amortizaciones: { where: { proceso: { estado: 'VIGENTE' } }, include: { proceso: { select: { asientoId: true } } }, orderBy: { mes: 'asc' } } } });
    if (!b) throw new NotFoundException('Bien de uso inexistente');
    const { amortizaciones, rubro, bienPadre, componentes, mejoras, ...resto } = b;
    const total = valorTotal(b);
    const contabilizada = amortizaciones.reduce((s, a) => s.plus(a.importe), new D(b.amortizacionInicial));
    return {
      ...bienSalida(resto as BienUso), rubro: { id: rubro.id, nombre: rubro.nombre }, bienPadre, componentes,
      amortizaciones: amortizaciones.map((a) => ({ mes: a.mes, importe: a.importe.toFixed(2), asientoId: a.proceso.asientoId })),
      amortizacionContabilizada: contabilizada.toFixed(2), residualContable: total.minus(contabilizada).toFixed(2),
      valorTotal: total.toFixed(2), finVida: finDeVida(b),
      mejoras: mejoras.map((m) => ({ id: m.id, tipo: m.tipo, fecha: dia(m.fecha), descripcion: m.descripcion, importe: m.importe.toFixed(2), mesesAdicionales: m.mesesAdicionales, asientoId: m.asientoId })),
    };
  }

  crear(d: DatosBien) {
    return this.tenant.transaccion(async (tx) => {
      const rubro = await tx.rubroBienUso.findUnique({ where: { id: d.rubroId } });
      if (!rubro || !rubro.activo) throw new BadRequestException('Rubro inexistente o inactivo');
      const valorOrigen = new D(d.valorOrigen), valorResidual = new D(d.valorResidual ?? 0);
      this.validarValores(valorOrigen, valorResidual);
      await this.validarCentro(tx, d.centroCostoId);
      await this.validarPadre(tx, d.bienPadreId);
      const datos = {
        empresaId: this.tenant.empresaId, numero: await this.siguienteNumero(tx), descripcion: d.descripcion, rubroId: rubro.id, fechaAlta: d.fechaAlta,
        valorOrigen, vidaUtilMeses: d.vidaUtilMeses ?? rubro.vidaUtilMeses, valorResidual, origen: d.origen, creadoPor: this.usuario(),
        centroCostoId: d.centroCostoId ?? null, bienPadreId: d.bienPadreId ?? null,
        ...(await this.datosMoneda(tx, d, valorOrigen)),
      };
      if (d.origen === 'INICIAL') {
        if (d.amortizacionInicial === undefined || !d.fechaAmortizacionInicial) throw new BadRequestException('Indique la amortización acumulada y su fecha');
        const f = d.fechaAmortizacionInicial;
        const finMes = new Date(Date.UTC(f.getUTCFullYear(), f.getUTCMonth() + 1, 0));
        if (f.getTime() !== finMes.getTime()) throw new BadRequestException('La fecha de la amortización acumulada debe ser fin de mes');
        if (mesDe(f) < mesDe(d.fechaAlta)) throw new BadRequestException('La fecha de la amortización acumulada no puede ser anterior al alta');
        if (new D(d.amortizacionInicial).gt(valorOrigen.minus(valorResidual))) throw new BadRequestException('La amortización acumulada no puede superar el valor amortizable');
        const b = await tx.bienUso.create({ data: { ...datos, amortizacionInicial: d.amortizacionInicial, fechaAmortizacionInicial: f } });
        return this.obtener(b.id, tx);
      }
      if (!d.cuentaContrapartidaId) throw new BadRequestException('Indique la cuenta de contrapartida');
      const contra = await tx.cuentaContable.findUnique({ where: { id: d.cuentaContrapartidaId } });
      if (!contra || !contra.imputable) throw new BadRequestException('La cuenta de contrapartida debe ser imputable');
      if (contra.id === rubro.cuentaOrigenId) throw new BadRequestException('La contrapartida no puede ser la cuenta del rubro');
      const b = await tx.bienUso.create({ data: datos });
      const asiento = await this.asientos.generar(tx, {
        fecha: d.fechaAlta, descripcion: `Alta de bien de uso N° ${b.numero} - ${d.descripcion}`, origenTipo: 'BIEN_USO', origenId: b.id,
        renglones: [{ cuentaContableId: rubro.cuentaOrigenId, debe: valorOrigen.toFixed(2) }, { cuentaContableId: contra.id, haber: valorOrigen.toFixed(2) }],
      });
      await tx.bienUso.update({ where: { id: b.id }, data: { asientoAltaId: asiento.id } });
      return this.obtener(b.id, tx);
    });
  }

  /** Datos impositivos del bien (E44): vida útil impositiva y terreno; no afectan la contabilidad. */
  impositivo(id: string, d: ImpositivoBien) {
    return this.tenant.transaccion(async (tx) => {
      const b = await tx.bienUso.findUnique({ where: { id } });
      if (!b) throw new NotFoundException('Bien inexistente');
      if (new Prisma.Decimal(d.valorTerreno).gt(b.valorOrigen)) throw new BadRequestException('El terreno no puede superar el valor de origen');
      const r = await tx.bienUso.update({ where: { id }, data: d });
      await this.auditoria.registrar(tx, { entidad: 'BienUso', entidadId: id, accion: 'MODIFICAR', datos: d });
      return r;
    });
  }

  modificar(id: string, d: EdicionBien) {
    return this.tenant.transaccion(async (tx) => {
      const b = await tx.bienUso.findUnique({ where: { id } });
      if (!b) throw new NotFoundException('Bien de uso inexistente');
      const { descripcion, centroCostoId, bienPadreId, monedaCodigo, valorMonedaOrigen, cotizacionOrigen, ...valores } = d;
      if (centroCostoId !== undefined) await this.validarCentro(tx, centroCostoId);
      if (bienPadreId !== undefined) await this.validarPadre(tx, bienPadreId, id);
      const cambia = Object.keys(valores).length > 0;
      if (cambia) {
        if (b.estado === 'BAJA') throw new BadRequestException('El bien está dado de baja');
        if (await this.tieneAmortizaciones(tx, id)) throw new BadRequestException('El bien ya tiene amortizaciones: anúlelas para modificarlo');
        if (await tx.mejoraBienUso.count({ where: { bienId: id } })) throw new BadRequestException('El bien tiene mejoras: elimínelas para modificarlo');
        // El rubro nunca cambia (el saldo quedaría en la cuenta del otro rubro); fecha y valor solo en la carga inicial
        if ((valores.rubroId && valores.rubroId !== b.rubroId) || (b.origen !== 'INICIAL' && (valores.fechaAlta || valores.valorOrigen !== undefined)))
          throw new BadRequestException('La fecha, el valor y el rubro salen de la factura o del asiento de alta');
        const origen = new D(valores.valorOrigen ?? b.valorOrigen), residual = new D(valores.valorResidual ?? b.valorResidual);
        this.validarValores(origen, residual);
        if (b.valorTerreno.gt(origen)) throw new BadRequestException('El terreno no puede superar el valor de origen');
        if (b.amortizacionInicial.gt(origen.minus(residual))) throw new BadRequestException('La amortización acumulada no puede superar el valor amortizable');
        if (b.fechaAmortizacionInicial && mesDe(b.fechaAmortizacionInicial) < mesDe(valores.fechaAlta ?? b.fechaAlta))
          throw new BadRequestException('La fecha de la amortización acumulada no puede ser anterior al alta');
      }
      // E86: la moneda es informativa; en los bienes por factura sale de la factura
      // Revisión: lo que no se manda se toma de lo guardado, y se valida también si cambia el valor de origen
      let moneda = {};
      const tocaMoneda = monedaCodigo !== undefined || valorMonedaOrigen !== undefined || cotizacionOrigen !== undefined;
      if (tocaMoneda && b.origen === 'FACTURA') throw new BadRequestException('La moneda sale de la factura');
      if (tocaMoneda || (valores.valorOrigen !== undefined && b.monedaCodigo)) {
        moneda = await this.datosMoneda(tx, {
          monedaCodigo: monedaCodigo !== undefined ? monedaCodigo : b.monedaCodigo,
          valorMonedaOrigen: valorMonedaOrigen !== undefined ? valorMonedaOrigen : b.valorMonedaOrigen?.toNumber(),
          cotizacionOrigen: cotizacionOrigen !== undefined ? cotizacionOrigen : b.cotizacionOrigen?.toNumber(),
        }, new D(valores.valorOrigen ?? b.valorOrigen));
      }
      await tx.bienUso.update({ where: { id }, data: { ...(descripcion ? { descripcion } : {}), ...(centroCostoId !== undefined ? { centroCostoId } : {}), ...(bienPadreId !== undefined ? { bienPadreId } : {}), ...valores, ...moneda } });
      return this.obtener(id, tx);
    });
  }

  eliminar(id: string) {
    return this.tenant.transaccion(async (tx) => {
      const b = await tx.bienUso.findUnique({ where: { id } });
      if (!b) throw new NotFoundException('Bien de uso inexistente');
      if (b.origen === 'FACTURA') throw new BadRequestException('Un bien dado de alta por factura se elimina anulando la factura');
      if (b.estado === 'BAJA' || (await this.tieneAmortizaciones(tx, id))) throw new BadRequestException('El bien ya tiene amortizaciones o baja: anúlelas primero');
      if (await tx.mejoraBienUso.count({ where: { bienId: id } })) throw new BadRequestException('El bien tiene mejoras: elimínelas primero');
      if (b.asientoAltaId) await this.asientos.contraasiento(tx, b.asientoAltaId, hoy(), `Eliminación del bien de uso N° ${b.numero}`, b.fechaAlta);
      await tx.bienUso.delete({ where: { id } });
      return { ok: true };
    });
  }
}
