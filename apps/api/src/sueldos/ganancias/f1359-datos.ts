import { Prisma } from '@prisma/client';
import { AcumuladoEmpleado, RUBROS, totalExento } from './acumulado';
import { HojaGanancias, TipoDeduccion } from './calculo';
import type { TipoPagoACuenta } from './f572-xml';
import type { CargasDetalle } from './preparar';

type Dec = Prisma.Decimal;
const D = Prisma.Decimal;
const f = (x: Dec | number | string) => new D(x).toDecimalPlaces(2, D.ROUND_HALF_UP).toFixed(2);
const aaaammdd = (d: Date) => d.toISOString().slice(0, 10).replace(/-/g, '');

/** Códigos de alícuota de la Tabla 3 del manual del F.1359. */
export const ALICUOTAS_F1359: Record<string, string> = { 0: '00', 5: '01', 9: '02', 12: '03', 15: '04', 19: '05', 23: '06', 27: '07', 31: '08', 35: '09' };

/** Campos del registro 05 por tipo de deducción del F.572 (E32 §7). */
const CAMPO_DEDUCCION: Record<TipoDeduccion, keyof DatosF1359Empleado['r05'] | null> = {
  CUOTAS_MEDICAS: 'cuotasMedicas', SEGURO_MUERTE: 'seguroMuerte', SEGURO_MIXTO: 'seguroMixto', SEGURO_RETIRO: 'seguroRetiro', DONACIONES: 'donaciones',
  INTERESES_HIPOTECARIOS: 'hipotecarios', SEPELIO: 'sepelio', GASTOS_MEDICOS: 'gastosMedicos', INDUMENTARIA: 'indumentaria', ALQUILER: 'alquiler', ALQUILER_10: 'alquiler10',
  SERVICIO_DOMESTICO: 'domestico', SGR: 'sgr', VEHICULOS_CORREDORES: 'corredores', INTERESES_CORREDORES: 'corredores', EDUCACION: 'educacion',
  CAJAS_JUBILACION: 'cajas', ANTARTIDA: 'antartida', ACTORES: 'actores', OTRA: null,
};
export const PAGOS_F1359: Exclude<TipoPagoACuenta, 'OTRO'>[] = ['ADUANERAS', 'CHEQUE_BANCARIO', 'CHEQUE_MOVIMIENTOS', 'EFECTIVO_AGENCIAS', 'EFECTIVO_TRANSPORTE', 'DOLAR_ATESORAMIENTO', 'DOLAR_BIENES_EXTERIOR', 'DOLAR_SERVICIOS_NO_RESIDENTES', 'DOLAR_AGENCIAS', 'DOLAR_TRANSPORTE'];

/** Importes de un empleado para los registros 02 a 08 del F.1359 (texto con 2 decimales). */
export interface DatosF1359Empleado {
  cuil: string; desde: string; hasta: string; meses: number;
  /** Tabla 2: 1 sin beneficio, 2 J/P/R con deducción específica (E103); los datos viejos no lo traen (= 1). */
  beneficio?: 1 | 2;
  /** Registro 02 campos 7 a 10 (E105): personal de pozo, actor, medida cautelar, poder judicial; los datos viejos no lo traen (= 0). */
  marcas?: { pozo: boolean; actor: boolean; cautelar: boolean; judicial: boolean };
  r03: { bruta: string; noHabituales: string; sac1: string; sac2: string; otrosBruta: string; ajustes?: string; otrosAjustes?: string; total: string };
  r04: { asignaciones: string; intereses: string; indemnizaciones: string; cursos: string; indumentaria: string; otrosAjustes?: string; tierraDelFuego?: string; petroleros?: string; poderJudicial?: string; totalExento: string; totalRemuneraciones: string };
  r05: {
    aportesSS: string; otrosAportes: string; cajas: string; aportesOS: string; sindical: string; cuotasMedicas: string; seguroMuerte: string; seguroMixto: string;
    sepelio: string; corredores: string; donaciones: string; alquiler: string; alquiler10: string; gastosMedicos: string; hipotecarios: string; sgr: string; domestico: string;
    seguroRetiro: string; indumentaria: string; educacion: string; antartida?: string; actores?: string; total: string;
  };
  r06: { gni: string; conyuge: string; hijos50: number; hijos100: number; hijos: string; incapacitados50: number; incapacitados100: number; incapacitados: string; totalCargas: string; especial: string; especifica?: string; total: string };
  r07: Record<Exclude<TipoPagoACuenta, 'OTRO'>, string> & { total: string };
  r08: { sujeta: string; alicuota: string; determinado: string; retenido: string; subtotal: string; autorretenido?: string; saldo: string };
  avisos: string[];
}

/**
 * Arma los datos del F.1359 de un empleado a partir del acumulado y de la hoja de cálculo (anual o final), con los totales
 * y las fórmulas de control del manual (E32 §7).
 */
export function armarF1359Empleado(
  a: AcumuladoEmpleado, hoja: HojaGanancias, cargas: CargasDetalle,
  o: { cuil: string; anio: number; actor?: boolean; ingreso: Date; egreso: Date | null; retenido: Dec; pagosACuenta: Dec; autorretenido?: Dec },
): DatosF1359Empleado {
  const avisos: string[] = [];
  const inicio = new Date(Date.UTC(o.anio, 0, 1));
  const fin = new Date(Date.UTC(o.anio, 11, 31));
  const desde = o.ingreso > inicio ? o.ingreso : inicio;
  const hasta = o.egreso && o.egreso < fin ? o.egreso : fin;
  const meses = Math.max(1, Math.min(12, hasta.getUTCMonth() - desde.getUTCMonth() + 1));
  const bruta = a.brutaSinSac.plus(a.previo.bruta);
  const totalGravada = bruta.plus(a.noHabituales).plus(a.sac1).plus(a.sac2).plus(a.otros.bruta).plus(a.ajustes.sgrExcedente).plus(a.ajustes.gravado);
  const exenta = totalExento(a).plus(a.ajustes.exento);
  const r05 = Object.fromEntries(['aportesSS', 'otrosAportes', 'cajas', 'aportesOS', 'sindical', 'cuotasMedicas', 'seguroMuerte', 'seguroMixto', 'sepelio', 'corredores', 'donaciones', 'alquiler', 'alquiler10', 'gastosMedicos', 'hipotecarios', 'sgr', 'domestico', 'seguroRetiro', 'indumentaria', 'educacion', 'antartida', 'actores'].map((k) => [k, new D(0)])) as Record<string, Dec>;
  r05.aportesSS = a.aportesSS.plus(a.previo.aportes);
  r05.otrosAportes = a.otros.aportes.plus(a.ajustes.aportes);
  r05.aportesOS = a.aportesOS;
  r05.sindical = a.aportesSindical;
  for (const d of hoja.deducciones) { const k = CAMPO_DEDUCCION[d.tipo]; if (k) r05[k] = r05[k].plus(d.computado); }
  const totalGenerales = Object.values(r05).reduce((s, x) => s.plus(x), new D(0));
  // El manual rechaza un «Total deducciones art. 30» mayor que gravada + exenta (art. 25: no generan quebranto): se limitan los
  // componentes en orden (deducción especial, GNI, específica, cónyuge, hijos, incapacitados). La sujeta ya es 0 en ese caso, así que nada más cambia.
  const art30 = { especial: new D(hoja.personales.especial), gni: new D(hoja.personales.gni), especifica: new D(hoja.personales.especifica ?? 0), conyuge: cargas.conyuge, hijos: cargas.hijos, incapacitados: cargas.incapacitados };
  let resto = totalGravada.plus(exenta);
  if (Object.values(art30).reduce((t, x) => t.plus(x), new D(0)).gt(resto)) {
    avisos.push('Las deducciones del art. 30 superan las remuneraciones: se informan hasta el total de remuneraciones, como pide el manual');
    for (const k of ['especial', 'gni', 'especifica', 'conyuge', 'hijos', 'incapacitados'] as const) { art30[k] = D.min(art30[k], D.max(resto, 0)); resto = resto.minus(art30[k]); }
  }
  // El registro 02 no tiene marca de zona patagónica: ARCA controla el art. 30 contra los topes legales (revisión E105)
  if (a.f572.beneficios?.zonaPatagonica) avisos.push('Zona patagónica: el art. 30 se informa con el 22 %; el registro 02 no tiene marca para eso, verifique que ARCA acepte los importes sobre los topes legales');
  const totalCargas = art30.conyuge.plus(art30.hijos).plus(art30.incapacitados);
  const totalArt30 = art30.gni.plus(art30.especial).plus(art30.especifica).plus(totalCargas);
  const sujeta = D.max(totalGravada.minus(totalGenerales).minus(totalArt30), 0);
  const determinado = new D(hoja.impuesto);
  const subtotal = determinado.minus(o.retenido);
  const porc = Number(hoja.tramo.porcentaje);
  const alicuota = sujeta.isZero() ? '00' : ALICUOTAS_F1359[String(porc)];
  if (!alicuota) throw new Error(`El porcentaje ${porc} % de la escala no está en la Tabla 3 del F.1359`);
  const r07 = Object.fromEntries(PAGOS_F1359.map((t) => [t, f(a.pagosPorTipo[t] ?? 0)])) as DatosF1359Empleado['r07'];
  r07.total = f(o.pagosACuenta);
  return {
    cuil: o.cuil.replace(/\D/g, ''), desde: aaaammdd(desde), hasta: aaaammdd(hasta), meses, beneficio: new D(hoja.personales.especifica ?? 0).gt(0) ? 2 : 1,
    marcas: { pozo: a.exentos.PETROLEROS_POZO.gt(0), actor: !!o.actor, cautelar: !!a.f572.beneficios?.cautelar, judicial: a.exentos.PODER_JUDICIAL.gt(0) },
    r03: { bruta: f(bruta), noHabituales: f(a.noHabituales), sac1: f(a.sac1), sac2: f(a.sac2), otrosBruta: f(a.otros.bruta), ajustes: f(a.ajustes.sgrExcedente), otrosAjustes: f(a.ajustes.gravado), total: f(totalGravada) },
    r04: {
      asignaciones: f(a.exentos.ASIGNACIONES_FAMILIARES), intereses: f(a.exentos.INTERESES_PRESTAMOS), indemnizaciones: f(a.exentos.INDEMNIZACIONES),
      cursos: f(a.exentos.CURSOS_SEMINARIOS), indumentaria: f(a.exentos.INDUMENTARIA), otrosAjustes: f(a.ajustes.exento),
      tierraDelFuego: f(a.exentos.TIERRA_DEL_FUEGO), petroleros: f(a.exentos.PETROLEROS_POZO), poderJudicial: f(a.exentos.PODER_JUDICIAL), totalExento: f(exenta), totalRemuneraciones: f(totalGravada.plus(exenta)),
    },
    r05: { ...(Object.fromEntries(Object.entries(r05).map(([k, v]) => [k, f(v)])) as unknown as DatosF1359Empleado['r05']), total: f(totalGenerales) },
    r06: {
      gni: f(art30.gni), conyuge: f(art30.conyuge), hijos50: cargas.hijos50, hijos100: cargas.hijos100, hijos: f(art30.hijos),
      incapacitados50: cargas.incapacitados50, incapacitados100: cargas.incapacitados100, incapacitados: f(art30.incapacitados), totalCargas: f(totalCargas),
      especial: f(art30.especial), especifica: f(art30.especifica), total: f(totalArt30),
    },
    r07,
    r08: { sujeta: f(sujeta), alicuota, determinado: f(determinado), retenido: f(o.retenido), subtotal: f(subtotal), autorretenido: f(o.autorretenido ?? 0), saldo: f(subtotal.minus(o.autorretenido ?? 0).minus(o.pagosACuenta)) },
    avisos,
  };
}

export const RUBROS_F1359 = RUBROS;
