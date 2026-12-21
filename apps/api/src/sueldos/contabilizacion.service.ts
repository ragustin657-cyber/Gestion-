import { BadRequestException, Injectable } from '@nestjs/common';
import { Liquidacion, Prisma } from '@prisma/client';
import { AsientosService, RenglonAsiento } from '../contabilidad/asientos/asientos.service';
import { TenantPrisma, TxEmpresa } from '../prisma/tenant-prisma.service';
import { calcularContribuciones, ContribucionResultado } from './calculo';
import { ContribucionesService } from './contribuciones.service';
import { sumaAsignaciones } from './importes-recibo';
import { reduccionesVigentes } from './reducciones.service';

const D = Prisma.Decimal;
type Dec = Prisma.Decimal;
export const ORIGEN_LIQUIDACION = 'LIQUIDACION_SUELDO';
export const CAUSAS_EGRESO: Record<string, string> = { RENUNCIA: 'Renuncia', DESPIDO_SIN_CAUSA: 'Despido sin causa', DESPIDO_CON_CAUSA: 'Despido con causa', MUTUO_ACUERDO: 'Mutuo acuerdo', FALLECIMIENTO: 'Fallecimiento', JUBILACION: 'Jubilación' };
/** Renglón indemnizatorio de la liquidación final (300 a 340, sin concepto). */
export const esIndemnizatorio = (x: { codigo: string; conceptoId: string | null; clase?: string }) => !x.conceptoId && x.clase !== 'DESCUENTO' && Number(x.codigo) >= 300 && Number(x.codigo) < 400;
/** Descuento por falta de preaviso de la renuncia (E91): reduce el gasto de indemnizaciones. */
/** Renglón de descuento del anticipo de la primera quincena en la mensual o la final (E98). */
export const CODIGO_ANTICIPO = '690';
export const esDescuentoPreaviso = (x: { codigo: string; conceptoId: string | null; clase: string }) => !x.conceptoId && x.clase === 'DESCUENTO' && x.codigo === '350';
const finDeMes = (anio: number, mes: number) => new Date(Date.UTC(anio, mes, 0));

/** Contribuciones patronales y asiento contable de una liquidación (spec E19 §2-§3). */
@Injectable()
export class ContabilizacionService {
  constructor(private readonly tenant: TenantPrisma, private readonly asientos: AsientosService, private readonly contribuciones: ContribucionesService) {}

  /** Contribuciones de cada recibo de la liquidación, calculadas sin grabar. */
  async calcular(tx: TxEmpresa, l: Liquidacion): Promise<Map<string, ContribucionResultado[]>> {
    // La primera quincena es un anticipo: las contribuciones se calculan en la mensual (E98)
    const tipo = l.tipo;
    if (tipo === 'QUINCENA') return new Map();
    const [vigentes, param, recibos] = await Promise.all([
      this.contribuciones.vigentes(tx, l.anio, l.mes), this.contribuciones.parametros(tx, l.anio, l.mes),
      tx.reciboSueldo.findMany({ where: { liquidacionId: l.id }, include: { renglones: { where: { codigo: '200', conceptoId: null } } } }),
    ]);
    const reducciones = await reduccionesVigentes(tx, recibos.map((r) => r.empleadoId), l.anio, l.mes);
    return new Map(recibos.map((r) => [r.id, calcularContribuciones(r.totalRemunerativo, r.diasTrabajados, tipo, vigentes, param.detraccion, r.renglones.reduce((s, x) => s.plus(x.importe), new D(0)), reducciones.get(r.empleadoId))]));
  }

  /** Resumen para la consulta: grabadas si está contabilizada, si no calculadas. */
  async resumen(tx: TxEmpresa, l: Liquidacion) {
    let porRecibo: Map<string, { destino: string; importe: Dec }[]>;
    if (l.asientoId) {
      const cs = await tx.reciboSueldoContribucion.findMany({ where: { recibo: { liquidacionId: l.id } } });
      porRecibo = new Map();
      for (const c of cs) porRecibo.set(c.reciboId, [...(porRecibo.get(c.reciboId) ?? []), c]);
    } else porRecibo = await this.calcular(tx, l);
    const porDestino: Record<string, Dec> = { SEGURIDAD_SOCIAL: new D(0), OBRA_SOCIAL: new D(0), ART: new D(0), SEGURO_VIDA: new D(0) };
    const porRecibo2: Record<string, string> = {};
    let total = new D(0);
    for (const [reciboId, cs] of porRecibo) {
      const t = cs.reduce((s, c) => s.plus(c.importe), new D(0));
      porRecibo2[reciboId] = t.toFixed(2);
      for (const c of cs) porDestino[c.destino] = porDestino[c.destino].plus(c.importe);
      total = total.plus(t);
    }
    return { porRecibo: porRecibo2, porDestino: Object.fromEntries(Object.entries(porDestino).map(([k, v]) => [k, v.toFixed(2)])), total: total.toFixed(2) };
  }

  /** Graba las contribuciones y genera el asiento de la liquidación cerrada. */
  async contabilizar(tx: TxEmpresa, l: Liquidacion): Promise<{ id: string; numero: number }> {
    if (l.asientoId) throw new BadRequestException('La liquidación ya está contabilizada');
    const cfg = await this.contribuciones.configuracion(tx);
    const calculadas = await this.calcular(tx, l);
    const recibos = await tx.reciboSueldo.findMany({ where: { liquidacionId: l.id }, include: { renglones: true } });
    const conceptos = new Map((await tx.concepto.findMany({ where: { id: { in: recibos.flatMap((r) => r.renglones.map((x) => x.conceptoId).filter((x): x is string => !!x)) } } })).map((c) => [c.id, c]));
    const saldos = new Map<string, Dec>(); // clave cuenta|centro → debe − haber
    const sumar = (cuenta: string, centro: string | null, importe: Dec) => { const k = `${cuenta}|${centro ?? ''}`; saldos.set(k, (saldos.get(k) ?? new D(0)).plus(importe)); };
    await tx.reciboSueldoContribucion.deleteMany({ where: { recibo: { liquidacionId: l.id } } });
    for (const r of recibos) {
      // Conceptos indemnizatorios de la liquidación final (300 a 340): a la cuenta de indemnizaciones
      const indemn = r.renglones.filter((x) => esIndemnizatorio(x)).reduce((s, x) => s.plus(x.importe), new D(0));
      if (!indemn.isZero()) sumar(cfg.cuentaIndemnizacionesId ?? cfg.cuentaSueldosId, r.centroCostoId, indemn);
      // Asignaciones familiares pagadas: se compensan con la seguridad social, no son gasto (E89)
      const asig = sumaAsignaciones(r.renglones, conceptos);
      if (!asig.isZero()) sumar(cfg.cuentaCargasSocialesId, null, asig);
      sumar(cfg.cuentaSueldosId, r.centroCostoId, new D(r.totalRemunerativo).plus(r.totalNoRemunerativo).minus(indemn).minus(asig));
      sumar(cfg.cuentaSueldosAPagarId, null, new D(r.neto).neg());
      for (const x of r.renglones.filter((y) => y.clase === 'DESCUENTO')) {
        // Anticipo de la primera quincena (E98): se pagó contra Sueldos a pagar
        if (x.codigo === CODIGO_ANTICIPO && !x.conceptoId) { sumar(cfg.cuentaSueldosAPagarId, null, new D(x.importe).neg()); continue; }
        if (esDescuentoPreaviso(x)) { sumar(cfg.cuentaIndemnizacionesId ?? cfg.cuentaSueldosId, r.centroCostoId, new D(x.importe).neg()); continue; }
        const c = x.conceptoId ? conceptos.get(x.conceptoId) : undefined;
        // E126: la retención de Ganancias no puede ir a cargas sociales sin avisar
        if (c && (c.tipo === 'GANANCIAS' || c.tipo === 'GANANCIAS_AJUSTE') && !c.cuentaContableId && !new D(x.importe).isZero())
          throw new BadRequestException(`El concepto ${c.codigo} (${c.nombre}) no tiene cuenta contable: asígnele la de retenciones de Ganancias a depositar`);
        sumar(c?.cuentaContableId ?? (c?.destino === 'SINDICAL' ? cfg.cuentaRetencionesSindicalesId : cfg.cuentaCargasSocialesId), null, new D(x.importe).neg());
      }
      const cs = calculadas.get(r.id) ?? [];
      for (const c of cs) {
        sumar(cfg.cuentaContribucionesId, r.centroCostoId, c.importe);
        sumar(c.cuentaContableId, null, c.importe.neg());
      }
      if (cs.length) await tx.reciboSueldoContribucion.createMany({ data: cs.map((c) => ({ empresaId: this.tenant.empresaId, reciboId: r.id, codigo: c.codigo, nombre: c.nombre, destino: c.destino, base: c.base, alicuota: c.alicuota, importe: c.importe, cuentaContableId: c.cuentaContableId })) });
    }
    const renglones: RenglonAsiento[] = [...saldos.entries()].filter(([, v]) => !v.isZero()).map(([k, v]) => {
      const [cuentaContableId, centro] = k.split('|');
      return { cuentaContableId, centroCostoId: centro || null, ...(v.gt(0) ? { debe: v.toFixed(2) } : { haber: v.neg().toFixed(2) }) };
    });
    const egreso = l.tipo === 'FINAL' ? await tx.egresoEmpleado.findUnique({ where: { liquidacionId: l.id } }) : null;
    let fecha = l.tipo === 'SAC' ? finDeMes(l.anio, l.mes <= 6 ? 6 : 12) : finDeMes(l.anio, l.mes);
    let descripcion = l.tipo === 'SAC' ? `SAC ${l.mes <= 6 ? '1.er' : '2.º'} semestre ${l.anio}` : `Liquidación de sueldos ${String(l.mes).padStart(2, '0')}/${l.anio}`;
    if (egreso) {
      const r = recibos[0];
      fecha = egreso.fechaEgreso;
      descripcion = `Liquidación final - ${r ? `${r.apellido}, ${r.nombre}` : ''} - ${CAUSAS_EGRESO[egreso.causa]}`;
    }
    const a = await this.asientos.generar(tx, { fecha, descripcion, origenTipo: ORIGEN_LIQUIDACION, origenId: l.id, renglones });
    await tx.liquidacion.update({ where: { id: l.id }, data: { asientoId: a.id } });
    return a;
  }

  /** Anula el asiento (contraasiento con su misma fecha) y borra las contribuciones grabadas. */
  async anular(tx: TxEmpresa, l: Liquidacion): Promise<void> {
    if (!l.asientoId) return;
    const a = await tx.asiento.findUniqueOrThrow({ where: { id: l.asientoId } });
    await this.asientos.contraasiento(tx, a.id, a.fecha, `Anulación - ${a.descripcion}`);
    await tx.reciboSueldoContribucion.deleteMany({ where: { recibo: { liquidacionId: l.id } } });
    await tx.liquidacion.update({ where: { id: l.id }, data: { asientoId: null } });
  }
}
