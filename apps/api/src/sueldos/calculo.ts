import { Prisma } from '@prisma/client';

type Dec = Prisma.Decimal;
const D = Prisma.Decimal;
const r2 = (x: Dec) => x.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
const DIA = 86400000;

export type ClaseConcepto = 'REMUNERATIVO' | 'NO_REMUNERATIVO' | 'DESCUENTO';
export type TipoConcepto = 'BASICO' | 'ANTIGUEDAD' | 'PORCENTAJE' | 'HORAS_EXTRA' | 'AUSENCIA' | 'FIJO' | 'DESCUENTO_LEY' | 'VACACIONES' | 'GANANCIAS' | 'GANANCIAS_AJUSTE' | 'EMBARGO';
export interface ConceptoCalc { id: string; codigo: string; nombre: string; clase: ClaseConcepto; tipo: TipoConcepto; parametros: Record<string, unknown>; orden: number; soloAfiliados: boolean; asignacion?: boolean }
/** diasSinGoce: días de licencia sin goce dentro del período que se liquida (mes o semestre del SAC, E95). */
export interface EmpleadoCalc { fechaIngreso: Date; fechaEgreso: Date | null; afiliadoSindicato: boolean; basicoMensual: Dec; horasMensuales: number; diasSinGoce?: number; /** E97: con DIARIA u HORARIA, basicoMensual es el valor del jornal o de la hora */ remuneracion?: 'MENSUAL' | 'DIARIA' | 'HORARIA' }
export interface NovedadCalc { tipo: 'HORAS_EXTRA_50' | 'HORAS_EXTRA_100' | 'AUSENCIA_INJUSTIFICADA' | 'IMPORTE' | 'DIAS_TRABAJADOS' | 'HORAS_TRABAJADAS'; conceptoId?: string | null; cantidad?: Dec | null; importe?: Dec | null }
export interface RenglonCalc { conceptoId: string; codigo: string; nombre: string; clase: ClaseConcepto; cantidad: Dec | null; base: Dec | null; porcentaje: Dec | null; importe: Dec; orden: number; vacacionPeriodoId?: string; anioAjusteGanancias?: number; embargoId?: string }
export interface VacacionCalc { periodoId: string; dias: number }
export interface ResultadoCalc { renglones: RenglonCalc[]; totalRemunerativo: Dec; totalNoRemunerativo: Dec; totalDescuentos: Dec; neto: Dec; diasTrabajados: number; antiguedadAnios: number; asignaciones?: Dec }

const finDeMes = (anio: number, mes: number) => new Date(Date.UTC(anio, mes, 0));

/** Años completos de antigüedad al fin del período. */
export function antiguedadAnios(ingreso: Date, finPeriodo: Date): number {
  let a = finPeriodo.getUTCFullYear() - ingreso.getUTCFullYear();
  const aniversario = new Date(Date.UTC(finPeriodo.getUTCFullYear(), ingreso.getUTCMonth(), ingreso.getUTCDate()));
  if (aniversario > finPeriodo) a--;
  return Math.max(0, a);
}

/**
 * Días a pagar en el mes descontando licencias sin goce (E95): 30 − días sin goce, al menos 1 si quedó algún día
 * calendario fuera de la licencia y 0 si la licencia cubre todo lo trabajado (febrero completo no paga 2 días).
 */
export function diasPagosMes(ingreso: Date, egreso: Date | null, anio: number, mes: number, sinGoce = 0): number {
  const base = diasTrabajados(ingreso, egreso, anio, mes);
  if (!sinGoce) return base;
  const ini = new Date(Date.UTC(anio, mes - 1, 1)), fin = finDeMes(anio, mes);
  const desde = ingreso > ini ? ingreso : ini, hasta = egreso && egreso < fin ? egreso : fin;
  const calendario = hasta < desde ? 0 : Math.round((hasta.getTime() - desde.getTime()) / DIA) + 1;
  return calendario - sinGoce <= 0 ? 0 : Math.max(1, base - sinGoce);
}

/** Días trabajados en el mes con mes completo = 30 (spec §5). */
export function diasTrabajados(ingreso: Date, egreso: Date | null, anio: number, mes: number): number {
  const ini = new Date(Date.UTC(anio, mes - 1, 1)), fin = finDeMes(anio, mes);
  const desde = ingreso > ini ? ingreso : ini, hasta = egreso && egreso < fin ? egreso : fin;
  if (hasta < desde) return 0;
  if (desde.getTime() === ini.getTime() && hasta.getTime() === fin.getTime()) return 30;
  return Math.min(30, Math.round((hasta.getTime() - desde.getTime()) / DIA) + 1);
}

const num = (p: Record<string, unknown>, k: string) => new D(Number(p[k] ?? 0));

/** Mensual equivalente de un jornalizado (E97): 25 jornales o las horas mensuales del convenio; el básico mensual si es mensualizado. */
function mensualEquivalente(e: EmpleadoCalc): Dec {
  if (e.remuneracion === 'DIARIA') return new D(e.basicoMensual).times(25);
  if (e.remuneracion === 'HORARIA') return new D(e.basicoMensual).times(e.horasMensuales);
  return new D(e.basicoMensual);
}
const esJornalizado = (e: EmpleadoCalc) => e.remuneracion === 'DIARIA' || e.remuneracion === 'HORARIA';

/** Liquida un empleado en un mes (spec §4, §11). */
export function liquidarMes(e: EmpleadoCalc, conceptos: ConceptoCalc[], novedades: NovedadCalc[], anio: number, mes: number, baseMaxima: Dec | null = null, vacaciones: VacacionCalc[] = []): ResultadoCalc {
  const dias = diasPagosMes(e.fechaIngreso, e.fechaEgreso, anio, mes, e.diasSinGoce ?? 0);
  const anios = antiguedadAnios(e.fechaIngreso, finDeMes(anio, mes));
  const cant = (t: NovedadCalc['tipo']) => novedades.filter((n) => n.tipo === t).reduce((s, n) => s.plus(n.cantidad ?? 0), new D(0));
  const ausencias = cant('AUSENCIA_INJUSTIFICADA');
  // Jornalizados (E97): valor × días u horas cargados como novedad; mensualizados: proporcional a los días pagos
  const jornalizado = esJornalizado(e);
  const unidades = e.remuneracion === 'DIARIA' ? cant('DIAS_TRABAJADOS') : e.remuneracion === 'HORARIA' ? cant('HORAS_TRABAJADAS') : null;
  const mensual = mensualEquivalente(e);
  const basicoProp = unidades ? r2(new D(e.basicoMensual).times(unidades)) : r2(mensual.times(dias).div(30));
  const antigProp = (c: ConceptoCalc) => r2(basicoProp.times(num(c.parametros, 'pctPorAnio')).div(100).times(anios));
  const pctAntig = conceptos.find((c) => c.tipo === 'ANTIGUEDAD');
  const antigCompleta = pctAntig ? mensual.times(num(pctAntig.parametros, 'pctPorAnio')).div(100).times(anios) : new D(0);
  const antiguedadProp = pctAntig ? antigProp(pctAntig) : new D(0);
  const valorDia = mensual.plus(antigCompleta).div(30);
  const valorHora = mensual.plus(antigCompleta).div(e.horasMensuales);

  const renglones: RenglonCalc[] = [];
  let remu = new D(0), noRemu = new D(0), asig = new D(0);
  const agregar = (c: ConceptoCalc, importe: Dec, extra: Partial<RenglonCalc> = {}) => {
    const imp = r2(importe);
    if (imp.isZero()) return;
    renglones.push({ conceptoId: c.id, codigo: c.codigo, nombre: c.nombre, clase: c.clase, cantidad: null, base: null, porcentaje: null, importe: imp, orden: c.orden, ...extra });
    if (c.clase === 'REMUNERATIVO') remu = remu.plus(imp);
    else if (c.clase === 'NO_REMUNERATIVO') { noRemu = noRemu.plus(imp); if (c.asignacion) asig = asig.plus(imp); }
  };
  const aplica = (c: ConceptoCalc) => !c.soloAfiliados || e.afiliadoSindicato;
  const ordenados = [...conceptos].sort((a, b) => a.orden - b.orden);
  const calcular = (c: ConceptoCalc) => {
    const p = c.parametros;
    switch (c.tipo) {
      case 'BASICO': return agregar(c, basicoProp, { cantidad: unidades ?? new D(dias) });
      case 'ANTIGUEDAD': return agregar(c, antigProp(c), { cantidad: new D(anios), porcentaje: num(p, 'pctPorAnio') });
      case 'PORCENTAJE': {
        if (p.pierdeConAusencia && ausencias.gt(0)) return;
        const base = p.base === 'BASICO_MAS_ANTIGUEDAD' ? basicoProp.plus(antiguedadProp) : p.base === 'BRUTO' ? remu.plus(noRemu).minus(asig) : remu;
        return agregar(c, base.times(num(p, 'pct')).div(100), { base, porcentaje: num(p, 'pct') });
      }
      case 'HORAS_EXTRA': {
        const recargo = num(p, 'recargoPct');
        const horas = cant(recargo.eq(100) ? 'HORAS_EXTRA_100' : 'HORAS_EXTRA_50');
        return agregar(c, horas.times(valorHora).times(new D(1).plus(recargo.div(100))), { cantidad: horas });
      }
      // Al jornalizado no se le descuenta la ausencia: el día no trabajado no se carga (E97)
      case 'AUSENCIA': return jornalizado ? undefined : agregar(c, valorDia.times(ausencias).neg(), { cantidad: ausencias });
      case 'VACACIONES': {
        // Vacaciones (divisor 25) y descuento de sus días (divisor 30, negativo) con básico + antigüedad del mes completo
        const divisor = num(p, 'divisor');
        if (divisor.lte(0)) return undefined;
        // Solo con el pago y el descuento activos: uno sin el otro descontaría días sin pagarlos (o pagaría de más)
        const vac = conceptos.filter((x) => x.tipo === 'VACACIONES');
        if (!vac.some((x) => x.parametros.descuenta === true) || !vac.some((x) => x.parametros.descuenta !== true)) return undefined;
        // El jornalizado no cobra los días de vacaciones como trabajados: no hay descuento (E97)
        if (p.descuenta === true && jornalizado) return undefined;
        const signo = p.descuenta === true ? -1 : 1;
        for (const v of vacaciones) agregar(c, mensual.plus(antigCompleta).div(divisor).times(v.dias).times(signo), { cantidad: new D(v.dias), vacacionPeriodoId: v.periodoId });
        return undefined;
      }
      case 'FIJO': return agregar(c, importeFijo(novedades, c.id) ?? num(p, 'importe'));
      default: return undefined;
    }
  };
  // Remunerativos (en orden), luego no remunerativos
  for (const c of ordenados) if (aplica(c) && c.clase === 'REMUNERATIVO') calcular(c);
  for (const c of ordenados) if (aplica(c) && c.clase === 'NO_REMUNERATIVO') calcular(c);
  // Las asignaciones familiares no son base de ningún aporte (Ley 24.714)
  const desc = descuentos(ordenados.filter(aplica), remu, noRemu.minus(asig), renglones, novedades, baseMaxima);
  return { renglones, totalRemunerativo: remu, totalNoRemunerativo: noRemu, totalDescuentos: desc, neto: remu.plus(noRemu).minus(desc), diasTrabajados: dias, antiguedadAnios: anios, asignaciones: asig };
}

/**
 * Primera quincena como anticipo (E98): básico y antigüedad de los días 1 a 15 con los aportes de ley estimados.
 * El mensualizado se liquida como un jornalizado de básico ÷ 30 por los días de la quincena; el jornalizado, por lo cargado.
 */
export function liquidarQuincena(e: EmpleadoCalc, conceptos: ConceptoCalc[], novedades: NovedadCalc[], anio: number, mes: number, diasQuincena: number): ResultadoCalc {
  const cs = conceptos.filter((c) => c.tipo === 'BASICO' || c.tipo === 'ANTIGUEDAD' || c.tipo === 'DESCUENTO_LEY');
  const jornalizado = esJornalizado(e);
  const eq: EmpleadoCalc = jornalizado ? { ...e, diasSinGoce: 0 } : { ...e, remuneracion: 'DIARIA', basicoMensual: new D(e.basicoMensual).div(30), diasSinGoce: 0 };
  const nov: NovedadCalc[] = jornalizado ? novedades.filter((n) => n.tipo === 'DIAS_TRABAJADOS' || n.tipo === 'HORAS_TRABAJADAS') : [{ tipo: 'DIAS_TRABAJADOS', cantidad: new D(diasQuincena) }];
  return { ...liquidarMes(eq, cs, nov, anio, mes), diasTrabajados: diasQuincena };
}

/** Importe de un concepto fijo según las novedades: la suma de todas las de importe (p. ej. comisiones y una manual, E24), o null si no hay. */
function importeFijo(novedades: NovedadCalc[], conceptoId: string): Dec | null {
  const propias = novedades.filter((n) => n.tipo === 'IMPORTE' && n.conceptoId === conceptoId && n.importe);
  return propias.length ? propias.reduce((s, n) => s.plus(n.importe!), new D(0)) : null;
}

/** Descuentos sobre el remunerativo (o remunerativo + no remunerativo), con tope de base opcional. */
function descuentos(conceptos: ConceptoCalc[], remu: Dec, noRemu: Dec, renglones: RenglonCalc[], novedades: NovedadCalc[], baseMaxima: Dec | null): Dec {
  let total = new D(0);
  for (const c of conceptos.filter((x) => x.clase === 'DESCUENTO')) {
    let importe: Dec;
    let base: Dec | null = null;
    if (c.tipo === 'DESCUENTO_LEY') {
      base = c.parametros.base === 'REMUNERATIVO_MAS_NO_REMUNERATIVO' ? remu.plus(noRemu) : remu;
      if (c.parametros.tope === 'BASE_MAXIMA') { if (baseMaxima) base = D.min(base, baseMaxima); }
      else if (typeof c.parametros.tope === 'number' && c.parametros.tope > 0) base = D.min(base, new D(c.parametros.tope));
      importe = r2(base.times(num(c.parametros, 'pct')).div(100));
    } else if (c.tipo === 'FIJO') {
      importe = r2(importeFijo(novedades, c.id) ?? num(c.parametros, 'importe'));
    } else continue;
    if (importe.isZero()) continue;
    renglones.push({ conceptoId: c.id, codigo: c.codigo, nombre: c.nombre, clase: c.clase, cantidad: null, base, porcentaje: c.tipo === 'DESCUENTO_LEY' ? num(c.parametros, 'pct') : null, importe, orden: c.orden });
    total = total.plus(importe);
  }
  return total;
}

/** Aguinaldo: 50 % de la mejor remuneración del semestre × días trabajados en el semestre / días del semestre (spec §5, §11.4). */
export function liquidarSac(e: EmpleadoCalc, conceptos: ConceptoCalc[], mejorRemunerativo: Dec, anio: number, semestre: 1 | 2, baseMaxima: Dec | null = null): ResultadoCalc {
  const ini = new Date(Date.UTC(anio, semestre === 1 ? 0 : 6, 1)), fin = new Date(Date.UTC(anio, semestre === 1 ? 6 : 12, 0));
  const total = Math.round((fin.getTime() - ini.getTime()) / DIA) + 1;
  const desde = e.fechaIngreso > ini ? e.fechaIngreso : ini, hasta = e.fechaEgreso && e.fechaEgreso < fin ? e.fechaEgreso : fin;
  const dias = hasta < desde ? 0 : Math.max(0, Math.round((hasta.getTime() - desde.getTime()) / DIA) + 1 - (e.diasSinGoce ?? 0));
  const sac = r2(new D(mejorRemunerativo).div(2).times(dias).div(total));
  const renglones: RenglonCalc[] = [];
  if (!sac.isZero()) renglones.push({ conceptoId: 'SAC', codigo: '200', nombre: 'SAC', clase: 'REMUNERATIVO', cantidad: new D(dias), base: new D(mejorRemunerativo), porcentaje: new D(50), importe: sac, orden: 200 });
  const aplicables = conceptos.filter((c) => c.tipo === 'DESCUENTO_LEY' && (!c.soloAfiliados || e.afiliadoSindicato)).sort((a, b) => a.orden - b.orden);
  const desc = descuentos(aplicables, sac, new D(0), renglones, [], baseMaxima ? baseMaxima.div(2) : null);
  return { renglones, totalRemunerativo: sac, totalNoRemunerativo: new D(0), totalDescuentos: desc, neto: sac.minus(desc), diasTrabajados: dias, antiguedadAnios: antiguedadAnios(e.fechaIngreso, fin) };
}

const ETIQUETA_TIPO: Record<ConceptoCalc['tipo'], string> = {
  BASICO: 'Sueldo básico', ANTIGUEDAD: 'Antigüedad', PORCENTAJE: 'Porcentaje', HORAS_EXTRA: 'Horas extra', AUSENCIA: 'Ausencia', FIJO: 'Importe fijo', DESCUENTO_LEY: 'Descuento de ley', VACACIONES: 'Vacaciones', GANANCIAS: 'Impuesto a las ganancias', GANANCIAS_AJUSTE: 'Ajuste anual de Ganancias', EMBARGO: 'Embargo',
};
const ETIQUETA_CLASE: Record<ConceptoCalc['clase'], string> = { REMUNERATIVO: 'Remunerativo', NO_REMUNERATIVO: 'No remunerativo', DESCUENTO: 'Descuento' };
const CLASES_POR_TIPO: Record<ConceptoCalc['tipo'], ConceptoCalc['clase'][]> = {
  BASICO: ['REMUNERATIVO'], ANTIGUEDAD: ['REMUNERATIVO'], HORAS_EXTRA: ['REMUNERATIVO'], AUSENCIA: ['REMUNERATIVO'],
  PORCENTAJE: ['REMUNERATIVO', 'NO_REMUNERATIVO'], FIJO: ['REMUNERATIVO', 'NO_REMUNERATIVO', 'DESCUENTO'], DESCUENTO_LEY: ['DESCUENTO'], VACACIONES: ['REMUNERATIVO'], GANANCIAS: ['DESCUENTO'], GANANCIAS_AJUSTE: ['DESCUENTO'], EMBARGO: ['DESCUENTO'],
};

/** Valida la clase y los parámetros de un concepto según su cálculo; devuelve el mensaje de error o null. */
export function validarConcepto(tipo: ConceptoCalc['tipo'], clase: ConceptoCalc['clase'], p: Record<string, unknown>): string | null {
  if (!CLASES_POR_TIPO[tipo].includes(clase)) return `El cálculo ${ETIQUETA_TIPO[tipo]} no admite la clase ${ETIQUETA_CLASE[clase]}`;
  const numero = (k: string, requerido: boolean) => {
    const v = p[k];
    if (v === undefined || v === null) return requerido ? `Parámetro ${k}: debe ser un número mayor o igual a cero` : null;
    return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? null : `Parámetro ${k}: debe ser un número mayor o igual a cero`;
  };
  const opcion = (k: string, validas: string[]) => (p[k] === undefined || p[k] === null || validas.includes(String(p[k])) ? null : `Parámetro ${k} inválido`);
  switch (tipo) {
    case 'ANTIGUEDAD': return numero('pctPorAnio', true);
    case 'PORCENTAJE': return numero('pct', true) ?? opcion('base', ['BASICO_MAS_ANTIGUEDAD', 'REMUNERATIVO', 'BRUTO']) ?? (p.pierdeConAusencia === undefined || typeof p.pierdeConAusencia === 'boolean' ? null : 'Parámetro pierdeConAusencia inválido');
    case 'HORAS_EXTRA': return p.recargoPct === 50 || p.recargoPct === 100 ? null : 'Parámetro recargoPct: debe ser 50 o 100';
    case 'FIJO': return numero('importe', false);
    case 'VACACIONES':
      if (!(typeof p.divisor === 'number' && p.divisor > 0)) return 'Parámetro divisor: debe ser un número mayor que cero';
      // E169: solo verdadero o falso (el cálculo y el código ARCA lo leen igual)
      return p.descuenta === undefined || typeof p.descuenta === 'boolean' ? null : 'Parámetro descuenta: debe ser verdadero o falso';
    case 'DESCUENTO_LEY': return numero('pct', true) ?? opcion('base', ['REMUNERATIVO', 'REMUNERATIVO_MAS_NO_REMUNERATIVO']) ?? (typeof p.tope === 'string' ? (p.tope === 'BASE_MAXIMA' ? null : 'Parámetro tope inválido') : numero('tope', false));
    default: return null;
  }
}

export type DestinoContribucion = 'SEGURIDAD_SOCIAL' | 'OBRA_SOCIAL' | 'ART' | 'SEGURO_VIDA';
export interface ContribucionCalc { codigo: string; nombre: string; destino: DestinoContribucion; alicuota: Dec; importeFijo: Dec; aplicaDetraccion: boolean; cuentaContableId: string }
export interface ContribucionResultado { codigo: string; nombre: string; destino: DestinoContribucion; base: Dec; alicuota: Dec; importe: Dec; cuentaContableId: string }

/**
 * Contribuciones patronales de un recibo (spec E19 §2): base = remunerativo, menos la detracción (proporcional a los días
 * en el mensual, 50 % en el SAC) si corresponde; importe = base × alícuota + fijo (el fijo solo en el mensual). Omite los 0.
 */
export function calcularContribuciones(remunerativo: Dec, diasTrabajados: number, tipo: 'MENSUAL' | 'SAC' | 'FINAL', contribuciones: ContribucionCalc[], detraccion: Dec, sac: Dec = new D(0), reduccionPct: Dec = new D(0)): ContribucionResultado[] {
  if (tipo !== 'SAC' && diasTrabajados <= 0) return [];
  const rem = D.max(new D(remunerativo), 0);
  // Final: proporcional a los días del mes, más el 50 % si incluye SAC (spec E20 §9.6); nunca más que el remunerativo
  const det = D.min(rem, r2(tipo === 'SAC' ? new D(detraccion).div(2) : new D(detraccion).times(diasTrabajados).div(30).plus(tipo === 'FINAL' && new D(sac).gt(0) ? new D(detraccion).div(2) : 0)));
  const out: ContribucionResultado[] = [];
  for (const c of contribuciones) {
    const base = c.aplicaDetraccion ? D.max(rem.minus(det), 0) : rem;
    // Reducción por régimen promocional (E90): solo seguridad social, con la alícuota efectiva
    const factor = c.destino === 'SEGURIDAD_SOCIAL' ? new D(1).minus(new D(reduccionPct).div(100)) : new D(1);
    const alicuota = new D(c.alicuota).times(factor).toDecimalPlaces(4, Prisma.Decimal.ROUND_HALF_UP);
    const importe = r2(base.times(alicuota).div(100)).plus(tipo !== 'SAC' ? r2(new D(c.importeFijo).times(factor)) : 0);
    if (importe.isZero()) continue;
    out.push({ codigo: c.codigo, nombre: c.nombre, destino: c.destino, base, alicuota, importe: r2(importe), cuentaContableId: c.cuentaContableId });
  }
  return out;
}

// ---------------------------------------------------------------- Liquidación final (Entrega 20)

export type CausaEgreso = 'RENUNCIA' | 'DESPIDO_SIN_CAUSA' | 'DESPIDO_CON_CAUSA' | 'MUTUO_ACUERDO' | 'FALLECIMIENTO' | 'JUBILACION';
/** Agravante del egreso (E92): art. 182, art. 245 bis u otro importe con descripción. */
export type Agravante = { tipo: 'MATERNIDAD_MATRIMONIO' } | { tipo: 'DISCRIMINATORIO'; porcentaje: number } | { tipo: 'OTRO'; descripcion: string; importe: number };
export interface DatosFinal {
  causa: CausaEgreso; fechaEgreso: Date; preavisoOtorgado: boolean; mejorRemuneracion: Dec; mejorRemuneracionSemestre: Dec; topeIndemnizatorio: Dec | null; baseMaxima: Dec | null; gratificacion: Dec;
  /** Renuncia sin preaviso del trabajador (arts. 231/232, E91): descuenta 15 días de la mejor remuneración. */
  descontarPreaviso?: boolean;
  /** Indemnizaciones agravadas y otros importes del egreso (E92). */
  agravantes?: Agravante[];
  /** Vacaciones (E21): pendientes de años anteriores, tomadas en el año del egreso, saldo inicial del año y períodos que empiezan en el mes del egreso. */
  diasVacacionesPendientesAnteriores?: number; diasVacacionesTomadosAnio?: number; diasVacacionesAdicionales?: number; saldoInicialAnio?: number | null; vacaciones?: VacacionCalc[];
  /** Días de licencia sin goce del semestre hasta el egreso (E95): no cuentan para el SAC proporcional. */
  diasSinGoceSemestre?: number;
}

/** Suma meses a una fecha, con el día recortado al último del mes de destino. */
function sumarMeses(f: Date, meses: number): Date {
  const y = f.getUTCFullYear(), m = f.getUTCMonth() + meses;
  // Un 29/02 que cae en febrero de un año no bisiesto pasa al 1/3, igual que el aniversario de antiguedadAnios
  if (f.getUTCMonth() === 1 && f.getUTCDate() === 29) return new Date(Date.UTC(y, m, 29));
  const ultimo = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(f.getUTCDate(), ultimo)));
}

/** Antigüedad al egreso en años, meses y días (desde el último aniversario). */
export function antiguedadDetalle(ingreso: Date, egreso: Date): { anios: number; meses: number; dias: number } {
  const anios = antiguedadAnios(ingreso, egreso);
  const aniversario = sumarMeses(ingreso, anios * 12);
  let meses = 0;
  while (sumarMeses(aniversario, meses + 1) <= egreso) meses++;
  const dias = Math.round((egreso.getTime() - sumarMeses(aniversario, meses).getTime()) / DIA);
  return { anios, meses, dias };
}

/** Años indemnizables (art. 245): completos, más uno si la fracción supera 3 meses; mínimo 1. */
export function aniosIndemnizables(ingreso: Date, egreso: Date): number {
  const anios = antiguedadAnios(ingreso, egreso);
  const extra = egreso > sumarMeses(sumarMeses(ingreso, anios * 12), 3) ? 1 : 0;
  return Math.max(1, anios + extra);
}

/** Remuneración del mes completo (sin egreso ni novedades): base de la mejor remuneración. */
export function remuneracionMesCompleto(e: EmpleadoCalc, conceptos: ConceptoCalc[], anio: number, mes: number): Dec {
  // Jornalizados (E97): 25 jornales o las horas mensuales del convenio
  const nov: NovedadCalc[] = e.remuneracion === 'DIARIA' ? [{ tipo: 'DIAS_TRABAJADOS', cantidad: new D(25) }] : e.remuneracion === 'HORARIA' ? [{ tipo: 'HORAS_TRABAJADAS', cantidad: new D(e.horasMensuales) }] : [];
  return liquidarMes({ ...e, fechaEgreso: null, diasSinGoce: 0 }, conceptos, nov, anio, mes).totalRemunerativo;
}

/** Liquidación final (spec E20 §4): días del mes, SAC proporcional, vacaciones no gozadas y, según la causa, indemnización, preaviso e integración. */
export function liquidarFinal(e: EmpleadoCalc, conceptos: ConceptoCalc[], novedades: NovedadCalc[], d: DatosFinal): ResultadoCalc {
  const eg = d.fechaEgreso;
  const anio = eg.getUTCFullYear(), mes = eg.getUTCMonth() + 1;
  const emp = { ...e, fechaEgreso: eg };
  const aplica = (c: ConceptoCalc) => !c.soloAfiliados || e.afiliadoSindicato;
  // Días del mes, sin descuentos (se calculan después con el SAC)
  const dias = liquidarMes(emp, conceptos.filter((c) => c.clase !== 'DESCUENTO'), novedades, anio, mes, null, d.vacaciones ?? []);
  const renglones = [...dias.renglones];
  let remu = dias.totalRemunerativo;
  const noRemuDias = dias.totalNoRemunerativo;
  // SAC proporcional del semestre hasta el egreso
  const sem = mes <= 6 ? 1 : 2;
  const iniSem = new Date(Date.UTC(anio, sem === 1 ? 0 : 6, 1)), finSem = new Date(Date.UTC(anio, sem === 1 ? 6 : 12, 0));
  const totalSem = Math.round((finSem.getTime() - iniSem.getTime()) / DIA) + 1;
  const desdeSem = e.fechaIngreso > iniSem ? e.fechaIngreso : iniSem;
  const diasSem = eg < desdeSem ? 0 : Math.max(0, Math.round((eg.getTime() - desdeSem.getTime()) / DIA) + 1 - (d.diasSinGoceSemestre ?? 0));
  const sac = r2(new D(d.mejorRemuneracionSemestre).div(2).times(diasSem).div(totalSem));
  if (!sac.isZero()) {
    renglones.push({ conceptoId: 'SAC', codigo: '200', nombre: 'SAC proporcional', clase: 'REMUNERATIVO', cantidad: new D(diasSem), base: new D(d.mejorRemuneracionSemestre), porcentaje: new D(50), importe: sac, orden: 200 });
    remu = remu.plus(sac);
  }
  // Descuentos sobre días + SAC (nunca sobre los conceptos indemnizatorios)
  const desc = descuentos(conceptos.filter(aplica).sort((a, b) => a.orden - b.orden), remu, noRemuDias.minus(dias.asignaciones ?? 0), renglones, novedades, d.baseMaxima ? new D(d.baseMaxima).times(1.5) : null);
  // Conceptos indemnizatorios, no remunerativos
  let noRemu = noRemuDias;
  const agregar = (codigo: string, nombre: string, importe: Dec, extra: Partial<RenglonCalc> = {}) => {
    const imp = r2(importe);
    if (imp.isZero()) return imp;
    renglones.push({ conceptoId: 'FINAL', codigo, nombre, clase: 'NO_REMUNERATIVO', cantidad: null, base: null, porcentaje: null, importe: imp, orden: Number(codigo), ...extra });
    noRemu = noRemu.plus(imp);
    return imp;
  };
  const mejor = new D(d.mejorRemuneracion);
  const ant = antiguedadDetalle(e.fechaIngreso, eg);
  let indemnizacion = new D(0);
  if (d.causa === 'DESPIDO_SIN_CAUSA' || d.causa === 'FALLECIMIENTO') {
    let base = mejor;
    if (d.topeIndemnizatorio && mejor.gt(d.topeIndemnizatorio)) base = D.max(new D(d.topeIndemnizatorio), r2(mejor.times(0.67)));
    const anios = aniosIndemnizables(e.fechaIngreso, eg);
    // Fallecimiento (art. 248, E91): la mitad de la del art. 245
    if (d.causa === 'FALLECIMIENTO') agregar('300', 'Indemnización por fallecimiento (art. 248)', r2(base.times(anios)).div(2), { cantidad: new D(anios), base, porcentaje: new D(50) });
    else indemnizacion = agregar('300', 'Indemnización por antigüedad', base.times(anios), { cantidad: new D(anios), base });
  }
  if (d.causa === 'DESPIDO_SIN_CAUSA') {
    if (!d.preavisoOtorgado) {
      const meses = eg <= sumarMeses(e.fechaIngreso, 3) ? new D(0.5) : ant.anios < 5 || (ant.anios === 5 && ant.meses === 0 && ant.dias === 0) ? new D(1) : new D(2);
      const pre = agregar('310', 'Preaviso', mejor.times(meses), { cantidad: meses, base: mejor });
      agregar('311', 'SAC sobre preaviso', pre.div(12));
      const ultimoDia = finDeMes(anio, mes).getUTCDate();
      const restantes = Math.min(30, ultimoDia - eg.getUTCDate());
      if (restantes > 0) {
        const integ = agregar('320', 'Integración mes de despido', mejor.div(30).times(restantes), { cantidad: new D(restantes), base: mejor });
        agregar('321', 'SAC sobre integración', integ.div(12));
      }
    }
  }
  // Vacaciones no gozadas proporcionales
  const iniAnio = new Date(Date.UTC(anio, 0, 1));
  const desdeAnio = e.fechaIngreso > iniAnio ? e.fechaIngreso : iniAnio;
  const diasAnio = Math.round((eg.getTime() - desdeAnio.getTime()) / DIA) + 1;
  // Los adicionales del convenio (E94) solo con 183 días trabajados en el año, como en el saldo
  const diasVac = (ant.anios < 5 ? 14 : ant.anios < 10 ? 21 : ant.anios < 20 ? 28 : 35) + (diasAnio >= 183 ? d.diasVacacionesAdicionales ?? 0 : 0);
  // Pendientes de años anteriores + proporcional del año del egreso menos lo tomado ese año (E21 §6)
  const proporcional = new D(d.saldoInicialAnio ?? diasVac).times(diasAnio).div(365);
  const diasNoGozados = new D(d.diasVacacionesPendientesAnteriores ?? 0).plus(D.max(proporcional.minus(d.diasVacacionesTomadosAnio ?? 0), 0));
  const vac = agregar('330', 'Vacaciones no gozadas', mejor.div(25).times(diasNoGozados), { cantidad: r2(diasNoGozados), base: mejor });
  agregar('331', 'SAC sobre vacaciones', vac.div(12));
  if (d.causa === 'MUTUO_ACUERDO') agregar('340', 'Gratificación por cese', new D(d.gratificacion));
  // Indemnizaciones agravadas (solo despido sin causa) y otros importes (E92)
  for (const a of d.agravantes ?? []) {
    if (a.tipo === 'OTRO') agregar('362', a.descripcion, new D(a.importe));
    else if (d.causa !== 'DESPIDO_SIN_CAUSA') continue;
    else if (a.tipo === 'MATERNIDAD_MATRIMONIO') agregar('360', 'Indemnización agravada (art. 182)', mejor.times(13), { cantidad: new D(13), base: mejor });
    else agregar('361', 'Agravamiento por despido discriminatorio (art. 245 bis)', indemnizacion.times(a.porcentaje).div(100), { base: indemnizacion, porcentaje: new D(a.porcentaje) });
  }
  // Renuncia sin preaviso (E91): 15 días de la mejor remuneración, nunca más que el neto
  let descTotal = desc;
  if (d.causa === 'RENUNCIA' && d.descontarPreaviso) {
    const imp = r2(D.max(0, D.min(mejor.div(2), remu.plus(noRemu).minus(desc).minus(dias.asignaciones ?? 0)))); // asignaciones: no compensables
    if (!imp.isZero()) {
      renglones.push({ conceptoId: 'FINAL', codigo: '350', nombre: 'Descuento por falta de preaviso', clase: 'DESCUENTO', cantidad: new D(15), base: mejor, porcentaje: null, importe: imp, orden: 350 });
      descTotal = desc.plus(imp);
    }
  }
  return { renglones, totalRemunerativo: remu, totalNoRemunerativo: noRemu, totalDescuentos: descTotal, neto: remu.plus(noRemu).minus(descTotal), diasTrabajados: dias.diasTrabajados, antiguedadAnios: ant.anios, asignaciones: dias.asignaciones };
}

/** Días de vacaciones que corresponden por un año (spec E21 §3): banda por antigüedad al 31/12, o 1 cada 20 trabajados si son menos de 183. */
export function diasVacacionesCorresponden(ingreso: Date, egreso: Date | null, anio: number, adicionales = 0): number {
  const ini = new Date(Date.UTC(anio, 0, 1)), fin = new Date(Date.UTC(anio, 11, 31));
  const desde = ingreso > ini ? ingreso : ini, hasta = egreso && egreso < fin ? egreso : fin;
  if (hasta < desde) return 0;
  const trabajados = Math.round((hasta.getTime() - desde.getTime()) / DIA) + 1;
  if (trabajados < 183) return Math.floor(trabajados / 20);
  const anios = antiguedadAnios(ingreso, fin);
  return (anios < 5 ? 14 : anios < 10 ? 21 : anios < 20 ? 28 : 35) + adicionales;
}

/** Días hábiles entre dos fechas inclusive: lunes a viernes que no sean feriado ('AAAA-MM-DD'), E94. */
export function diasHabiles(desde: Date, hasta: Date, feriados: Set<string>): number {
  let n = 0;
  for (let t = desde.getTime(); t <= hasta.getTime(); t += DIA) {
    const f = new Date(t), dow = f.getUTCDay();
    if (dow !== 0 && dow !== 6 && !feriados.has(f.toISOString().slice(0, 10))) n++;
  }
  return n;
}
