import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { BienUso, MejoraBienUso, MotivoBajaBienUso, Prisma, RubroBienUso } from '@prisma/client';
import { AsientosService, RenglonAsiento } from '../contabilidad/asientos/asientos.service';
import { ConfigComprasService } from '../compras/config/config-compras.service';
import { TenantPrisma, TxEmpresa } from '../prisma/tenant-prisma.service';
import { AmortizacionService, bloquearBienes, renglonConSigno } from './amortizacion.service';
import { BienesService } from './bienes.service';
import { componentesValor, Mes, mesDe, repartir, sumarMeses } from './calculo';

const D = Prisma.Decimal;
const mmaaaa = (m: string) => `${m.slice(5, 7)}/${m.slice(0, 4)}`;

@Injectable()
export class BajasService {
  constructor(
    private readonly tenant: TenantPrisma,
    private readonly asientos: AsientosService,
    private readonly cuentas: ConfigComprasService,
    private readonly amortizacion: AmortizacionService,
    private readonly bienes: BienesService,
  ) {}

  /** Reglas de baja (spec §5): activo, fecha ≥ alta, amortizado hasta el mes anterior y sin amortizaciones posteriores. */
  async validarBaja(tx: TxEmpresa, bienId: string, fecha: Date): Promise<BienUso & { rubro: RubroBienUso; mejoras: MejoraBienUso[] }> {
    await bloquearBienes(tx, this.tenant.empresaId);
    const b = await tx.bienUso.findUnique({ where: { id: bienId }, include: { rubro: true, mejoras: true } });
    if (!b) throw new NotFoundException('Bien de uso inexistente');
    if (b.estado === 'BAJA') throw new BadRequestException('El bien ya está dado de baja');
    if (fecha < b.fechaAlta) throw new BadRequestException('La fecha de baja no puede ser anterior al alta');
    if (b.mejoras.some((m) => fecha < m.fecha)) throw new BadRequestException('La fecha de baja no puede ser anterior a la última mejora');
    // E83: los componentes activos se dan de baja antes que el principal
    if (await tx.bienUso.count({ where: { bienPadreId: bienId, estado: 'ACTIVO' } })) throw new BadRequestException(`Dé de baja primero los componentes del bien N° ${b.numero}`);
    const mes = mesDe(fecha);
    if (await tx.amortizacionBien.count({ where: { bienId, mes: { gte: mes }, proceso: { estado: 'VIGENTE' } } })) throw new BadRequestException('El bien tiene amortizaciones posteriores a la baja');
    const anterior = sumarMeses(mes, -1);
    if (!(await this.amortizacion.pendienteHasta(tx, bienId, anterior)).isZero()) throw new BadRequestException(`Genere primero la amortización de ${mmaaaa(anterior)}`);
    return b;
  }

  /** Asiento de baja: amortización acumulada al debe, residual a la cuenta indicada, valor de origen al haber; fecha de origen = alta. */
  /** `fechaBaja`: por defecto la del asiento; en una venta, la del comprobante (el asiento puede ir al período siguiente). */
  async registrarBaja(tx: TxEmpresa, b: BienUso & { rubro: RubroBienUso; mejoras: MejoraBienUso[] }, fecha: Date, motivo: MotivoBajaBienUso, cuentaResidualId: string, comprobanteVentaRenglonId: string | null = null, fechaBaja: Date = fecha) {
    // E84: cada componente (bien y mejoras) con su fecha de origen, para el ajuste por inflación
    const partes = componentesValor(b, '9999-12');
    const acum = new Map<Mes, Prisma.Decimal>(partes.map((p) => [p.origen, new D(0)]));
    acum.set(partes[0].origen, new D(b.amortizacionInicial));
    const registros = await tx.amortizacionBien.findMany({ where: { bienId: b.id, proceso: { estado: 'VIGENTE' } }, select: { mes: true, importe: true } });
    for (const r of registros) for (const x of repartir(r.importe, componentesValor(b, r.mes))) acum.set(x.origen, acum.get(x.origen)!.plus(x.importe));
    const renglones: RenglonAsiento[] = partes.flatMap((p) => {
      const fechaOrigen = new Date(`${p.origen}-01T00:00:00Z`);
      const a = acum.get(p.origen)!;
      return [
        renglonConSigno({ cuentaContableId: b.rubro.cuentaAmortizacionId, fechaOrigen }, a),
        renglonConSigno({ cuentaContableId: cuentaResidualId, centroCostoId: b.centroCostoId, fechaOrigen }, p.valor.minus(a)),
        renglonConSigno({ cuentaContableId: b.rubro.cuentaOrigenId, fechaOrigen }, p.valor.negated()),
      ];
    });
    const asiento = await this.asientos.generar(tx, { fecha, descripcion: `Baja del bien de uso N° ${b.numero} - ${b.descripcion}`, origenTipo: 'BIEN_USO_BAJA', origenId: b.id, renglones });
    return tx.bienUso.update({ where: { id: b.id }, data: { estado: 'BAJA', fechaBaja, motivoBaja: motivo, asientoBajaId: asiento.id, comprobanteVentaRenglonId } });
  }

  baja(id: string, d: { fecha: Date; motivo: 'DESUSO' | 'SINIESTRO' | 'ROBO' }) {
    return this.tenant.transaccion(async (tx) => {
      const b = await this.validarBaja(tx, id, d.fecha);
      await this.registrarBaja(tx, b, d.fecha, d.motivo, await this.cuentas.cuenta(tx, 'BAJAS_BIENES_USO'));
      return this.bienes.obtener(id, tx);
    });
  }

  anularBaja(id: string) {
    return this.tenant.transaccion(async (tx) => {
      const b = await tx.bienUso.findUnique({ where: { id } });
      if (!b) throw new NotFoundException('Bien de uso inexistente');
      if (b.estado !== 'BAJA' || !b.asientoBajaId) throw new BadRequestException('El bien no está dado de baja');
      if (b.motivoBaja === 'VENTA') throw new BadRequestException('La baja por venta no se anula: el bien se vendió con un comprobante autorizado');
      // E83: un componente no vuelve a estar activo bajo un principal dado de baja
      if (b.bienPadreId && (await tx.bienUso.findUnique({ where: { id: b.bienPadreId } }))?.estado === 'BAJA') throw new BadRequestException('El bien principal está dado de baja: anule primero su baja');
      await this.asientos.contraasiento(tx, b.asientoBajaId, b.fechaBaja!, `Anulación de la baja del bien de uso N° ${b.numero}`);
      await tx.bienUso.update({ where: { id }, data: { estado: 'ACTIVO', fechaBaja: null, motivoBaja: null, asientoBajaId: null } });
      return this.bienes.obtener(id, tx);
    });
  }

  /** Validaciones de los renglones de venta de bienes (al guardar y antes de pedir el CAE). */
  async validarVenta(tx: TxEmpresa, c: { id?: string; tipo: string; fecha: Date }, renglones: { bienUsoId?: string | null; articuloId?: string | null; cantidad: number | Prisma.Decimal }[]) {
    const ids = renglones.map((r) => r.bienUsoId).filter((x): x is string => !!x);
    if (!ids.length) return;
    if (c.tipo === 'NOTA_CREDITO') throw new BadRequestException('Una nota de crédito no puede vender un bien de uso');
    if (new Set(ids).size !== ids.length) throw new BadRequestException('El mismo bien de uso está en dos renglones');
    for (const r of renglones.filter((x) => x.bienUsoId))
      if (r.articuloId || !new D(r.cantidad).eq(1)) throw new BadRequestException('El renglón de un bien de uso va sin artículo y con cantidad 1');
    for (const id of ids) {
      const b = await this.validarBaja(tx, id, c.fecha);
      const otro = await tx.comprobanteVentaRenglon.findFirst({ where: { bienUsoId: id, comprobante: { estado: { in: ['PENDIENTE_CAE', 'AUTORIZADO'] }, ...(c.id ? { id: { not: c.id } } : {}) } } });
      if (otro) throw new BadRequestException(`El bien N° ${b.numero} ya está en otro comprobante`);
    }
  }

  /** Al autorizar la venta: baja con motivo VENTA y residual contra el resultado por venta. */
  async alAutorizarVenta(tx: TxEmpresa, fechaAsiento: Date, fechaComprobante: Date, renglones: { id: string; bienUsoId: string | null }[]) {
    const conBien = renglones.filter((r) => r.bienUsoId);
    if (!conBien.length) return;
    await bloquearBienes(tx, this.tenant.empresaId);
    const cuenta = await this.cuentas.cuenta(tx, 'RESULTADO_VENTA_BIENES_USO');
    for (const r of conBien) {
      const b = await tx.bienUso.findUniqueOrThrow({ where: { id: r.bienUsoId! }, include: { rubro: true, mejoras: true } });
      if (b.estado === 'BAJA') continue; // nada puede fallar después de la autorización de ARCA
      await this.registrarBaja(tx, b, fechaAsiento, 'VENTA', cuenta, r.id, fechaComprobante);
    }
  }
}
