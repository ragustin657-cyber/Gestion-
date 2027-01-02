import { Concepto, Prisma, RubroExentoGanancias } from '@prisma/client';
import type { TxEmpresa } from '../../prisma/tenant-prisma.service';
import type { RenglonCalc } from '../calculo';
import { DatosF572 } from './f572-xml';

type Dec = Prisma.Decimal;
const D = Prisma.Decimal;
const cero = () => new D(0);
const DESTINOS = { SEGURIDAD_SOCIAL: 'aportesSS', OBRA_SOCIAL: 'aportesOS', SINDICAL: 'aportesSindical' } as const;
const CODIGOS_SAC = ['200', '201', '311', '321', '331'];
export const RUBROS: RubroExentoGanancias[] = ['ASIGNACIONES_FAMILIARES', 'INTERESES_PRESTAMOS', 'INDEMNIZACIONES', 'CURSOS_SEMINARIOS', 'INDUMENTARIA', 'TIERRA_DEL_FUEGO', 'PETROLEROS_POZO', 'PODER_JUDICIAL'];

/** Acumulado del año de un empleado para Ganancias (E32): lo usan la retención mensual, la anual y el F.1359. */
export interface AcumuladoEmpleado {
  /** Bruta gravada de esta empresa sin SAC, y el SAC por cuota (fecha de pago enero–junio / julio–diciembre). */
  brutaSinSac: Dec; sac1: Dec; sac2: Dec;
  exentos: Record<RubroExentoGanancias, Dec>;
  aportesSS: Dec; aportesOS: Dec; aportesSindical: Dec;
  /** Renglones de Ganancias (tipo GANANCIAS) de esta empresa; el ajuste anual (GANANCIAS_AJUSTE) no cuenta. */
  retenido: Dec;
  /** Acumulado previo cargado a mano (pagado fuera del sistema). */
  previo: { bruta: Dec; aportes: Dec; retenido: Dec };
  /** Otros empleadores del F.572, meses 1..mes. */
  otros: { bruta: Dec; aportes: Dec; retenido: Dec };
  f572: DatosF572;
  /** Pagos a cuenta del F.572 computables, meses 1..mes. */
  pagosACuenta: Dec;
  /** Impuesto autorretenido por el trabajador hasta el mes (RG 5683/25, E106). */
  autorretenido: Dec;
  pagosPorTipo: Record<string, Dec>;
  primeraFecha: Date | null; ultimaFecha: Date | null;
  /** Retribuciones no habituales de esta empresa (E102): fuera de `brutaSinSac`; por mes de pago con la bruta habitual del mes. */
  noHabituales: Dec;
  porMes: Record<number, { habitual: Dec; noHabitual: Dec }>;
  /**
   * F.572 sección 6 a mes (E104): retroactivos de otros empleadores (gravado, exento, aportes) y reintegro de SGR: la parte que
   * descuenta la deducción SGR informada y el excedente, que suma a la ganancia bruta.
   */
  ajustes: { gravado: Dec; exento: Dec; aportes: Dec; sgrDescontado: Dec; sgrExcedente: Dec };
}

export const brutaGravada = (a: AcumuladoEmpleado) => a.brutaSinSac.plus(a.noHabituales).plus(a.sac1).plus(a.sac2).plus(a.previo.bruta).plus(a.otros.bruta).plus(a.ajustes.gravado).plus(a.ajustes.sgrExcedente);
export const aportesTotales = (a: AcumuladoEmpleado) => a.aportesSS.plus(a.aportesOS).plus(a.aportesSindical).plus(a.previo.aportes).plus(a.otros.aportes).plus(a.ajustes.aportes);
export const totalExento = (a: AcumuladoEmpleado) => RUBROS.reduce((s, r) => s.plus(a.exentos[r]), cero());

interface RenglonSuma {
  conceptoId: string | null; codigo: string; clase: string; importe: Prisma.Decimal.Value; fechaPago: Date;
  /** E172: marcas fijadas al cerrar la liquidación (null: se toman las del concepto) */
  exentoGanancias?: boolean | null; rubroExentoGanancias?: RubroExentoGanancias | null; noHabitualGanancias?: boolean | null;
}

/** Suma un renglón al acumulado según su concepto (aportes por destino, retenido, exento por rubro, SAC o bruta). */
export function sumar(a: AcumuladoEmpleado, x: RenglonSuma, conceptos: Map<string, Concepto>) {
  const c = x.conceptoId ? conceptos.get(x.conceptoId) : undefined;
  const imp = new D(x.importe);
  if (x.clase === 'DESCUENTO') {
    if (c?.tipo === 'GANANCIAS') a.retenido = a.retenido.plus(imp);
    else if (c && c.destino in DESTINOS) { const k = DESTINOS[c.destino as keyof typeof DESTINOS]; a[k] = a[k].plus(imp); }
    return;
  }
  const exento = c ? (x.exentoGanancias ?? c.exentoGanancias) : false;
  if (c && exento) { const r = (x.exentoGanancias != null ? x.rubroExentoGanancias : c.rubroExentoGanancias) ?? 'INDUMENTARIA'; a.exentos[r] = a.exentos[r].plus(imp); return; }
  if (!c && ['300', '360', '361'].includes(x.codigo)) { a.exentos.INDEMNIZACIONES = a.exentos.INDEMNIZACIONES.plus(imp); return; }
  // SAC: proporcional (200/201) y SAC sobre preaviso, integración y vacaciones no gozadas (311/321/331), por cuota según el mes de pago (E33)
  if (!c && CODIGOS_SAC.includes(x.codigo)) {
    if (x.fechaPago.getUTCMonth() < 6) a.sac1 = a.sac1.plus(imp); else a.sac2 = a.sac2.plus(imp);
    return;
  }
  const mes = x.fechaPago.getUTCMonth() + 1;
  const pm = (a.porMes[mes] ??= { habitual: cero(), noHabitual: cero() });
  if (c && (x.noHabitualGanancias ?? c.noHabitualGanancias)) { a.noHabituales = a.noHabituales.plus(imp); pm.noHabitual = pm.noHabitual.plus(imp); return; }
  a.brutaSinSac = a.brutaSinSac.plus(imp);
  pm.habitual = pm.habitual.plus(imp);
}

/**
 * Parte de las no habituales que la retención del mes `mes` todavía no imputa (RG 4003, E102): las de cada mes de pago m que superan el
 * 20 % de la bruta habitual de ese mes se imputan NH × (mes − m + 1)/(13 − m); las demás, enteras.
 */
export function diferidoNoHabitual(a: AcumuladoEmpleado, mes: number): Dec {
  let d = cero();
  for (const [k, v] of Object.entries(a.porMes)) {
    const m = Number(k);
    if (m > mes || v.noHabitual.lte(v.habitual.times(0.2))) continue;
    const imputado = v.noHabitual.times(mes - m + 1).div(13 - m).toDecimalPlaces(2, D.ROUND_HALF_UP);
    d = d.plus(v.noHabitual.minus(imputado));
  }
  return d;
}

/**
 * Acumulado del año fiscal hasta una fecha de pago: recibos de liquidaciones cerradas (fecha de pago entre el 1/1 y `hasta.fechaPago`),
 * sin la liquidación excluida, más el recibo en cálculo, el acumulado previo y el F.572 (meses 1..mes).
 */
export async function acumuladoEmpleado(
  tx: TxEmpresa, empleadoId: string, anio: number,
  hasta: { fechaPago: Date; mes: number; excluirLiquidacionId?: string; incluirRecibo?: RenglonCalc[] },
): Promise<AcumuladoEmpleado> {
  const conceptos = new Map((await tx.concepto.findMany()).map((c) => [c.id, c]));
  const renglones = await tx.reciboSueldoRenglon.findMany({
    where: { recibo: { empleadoId, liquidacionId: hasta.excluirLiquidacionId ? { not: hasta.excluirLiquidacionId } : undefined, liquidacion: { estado: 'CERRADA', tipo: { not: 'QUINCENA' }, fechaPago: { gte: new Date(Date.UTC(anio, 0, 1)), lte: hasta.fechaPago } } } },
    include: { recibo: { select: { liquidacion: { select: { fechaPago: true } } } } },
  });
  const a: AcumuladoEmpleado = {
    brutaSinSac: cero(), sac1: cero(), sac2: cero(), exentos: Object.fromEntries(RUBROS.map((r) => [r, cero()])) as Record<RubroExentoGanancias, Dec>,
    aportesSS: cero(), aportesOS: cero(), aportesSindical: cero(), retenido: cero(), previo: { bruta: cero(), aportes: cero(), retenido: cero() },
    otros: { bruta: cero(), aportes: cero(), retenido: cero() }, f572: { cargas: [], otrosEmpleadores: [], deducciones: [], pagosACuenta: [] }, pagosACuenta: cero(), autorretenido: cero(), pagosPorTipo: {},
    primeraFecha: null, ultimaFecha: null, noHabituales: cero(), porMes: {},
    ajustes: { gravado: cero(), exento: cero(), aportes: cero(), sgrDescontado: cero(), sgrExcedente: cero() },
  };
  for (const x of renglones) {
    const fp = x.recibo.liquidacion.fechaPago;
    sumar(a, { ...x, fechaPago: fp }, conceptos);
    if (!a.primeraFecha || fp < a.primeraFecha) a.primeraFecha = fp;
    if (!a.ultimaFecha || fp > a.ultimaFecha) a.ultimaFecha = fp;
  }
  for (const x of hasta.incluirRecibo ?? []) sumar(a, { ...x, conceptoId: x.conceptoId === 'SAC' || x.conceptoId === 'FINAL' ? null : x.conceptoId, fechaPago: hasta.fechaPago }, conceptos);
  const previo = await tx.acumuladoGanancias.findUnique({ where: { empleadoId_anio: { empleadoId, anio } } });
  if (previo) a.previo = { bruta: new D(previo.bruta), aportes: new D(previo.aportes), retenido: new D(previo.retenido) };
  const f = await tx.f572.findUnique({ where: { empleadoId_anio: { empleadoId, anio } } });
  if (f) a.f572 = { ...(f.datos as unknown as DatosF572) };
  a.f572.pagosACuenta ??= [];
  for (const o of a.f572.otrosEmpleadores) for (const x of o.meses) if (x.mes <= hasta.mes) {
    a.otros.bruta = a.otros.bruta.plus(x.bruta); a.otros.aportes = a.otros.aportes.plus(x.aportes); a.otros.retenido = a.otros.retenido.plus(x.retenido);
  }
  for (const r of a.f572.ajustes?.retroactivos ?? []) if (r.mes <= hasta.mes) {
    a.ajustes.gravado = a.ajustes.gravado.plus(r.gravado); a.ajustes.exento = a.ajustes.exento.plus(r.exento); a.ajustes.aportes = a.ajustes.aportes.plus(r.aportes);
  }
  a.autorretenido = (a.f572.autorretenciones ?? []).filter((x) => x.mes <= hasta.mes).reduce((t, x) => t.plus(x.importe), cero());
  const reintegro = (a.f572.ajustes?.sgr ?? []).filter((x) => x.mes <= hasta.mes).reduce((t, x) => t.plus(x.importe), cero());
  const sgrInformado = a.f572.deducciones.filter((d) => d.tipo === 'SGR').reduce((t, d) => d.meses.filter((x) => x.mes <= hasta.mes).reduce((u, x) => u.plus(x.importe), t), cero());
  a.ajustes.sgrDescontado = D.min(reintegro, sgrInformado);
  a.ajustes.sgrExcedente = reintegro.minus(a.ajustes.sgrDescontado);
  for (const p of a.f572.pagosACuenta) {
    if (p.tipo === 'OTRO') continue;
    const s = p.meses.filter((x) => x.mes <= hasta.mes).reduce((t, x) => t.plus(x.importe), cero());
    a.pagosPorTipo[p.tipo] = (a.pagosPorTipo[p.tipo] ?? cero()).plus(s);
    a.pagosACuenta = a.pagosACuenta.plus(s);
  }
  return a;
}
