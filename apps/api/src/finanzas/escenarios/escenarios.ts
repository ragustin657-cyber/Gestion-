import { Prisma } from '@prisma/client';

type Dec = Prisma.Decimal;
const D = Prisma.Decimal;
const DIA = 86400000;

export interface PartidaManual { descripcion: string; tipo: 'INGRESO' | 'EGRESO'; importe: number; dia: number; desde?: string | null; hasta?: string | null }
export interface Proyectada { concepto: 'sueldos' | 'cargasSociales' | 'impuestos' | 'otrosIngresos' | 'otrosEgresos'; fecha: Date; descripcion: string; importe: Dec }

const fechaDe = (anio: number, mes: number, dia: number) => new Date(Date.UTC(anio, mes - 1, dia));
const mesTexto = (anio: number, mes: number) => `${String(mes).padStart(2, '0')}/${anio}`;
/** Mes siguiente (o k meses después) de anio/mes. */
const sumarMeses = (anio: number, mes: number, k: number) => { const d = new Date(Date.UTC(anio, mes - 1 + k, 1)); return { anio: d.getUTCFullYear(), mes: d.getUTCMonth() + 1 }; };
const dentro = (f: Date, inicio: Date, hasta: Date) => f >= inicio && f <= hasta;

/** Cobranza con la demora habitual del cliente (0 a 180 días), nunca antes de hoy. */
export function fechaConDemora(vencimiento: Date, demora: number | undefined, inicio: Date): Date {
  const d = Math.min(180, Math.max(0, Math.round(demora ?? 0)));
  const f = new Date(vencimiento.getTime() + d * DIA);
  return f < inicio ? inicio : f;
}

/** Ajuste porcentual de un importe (−100 a +100). */
export const ajustar = (importe: Dec, pct: number) => (pct ? new D(importe).times(new D(100).plus(pct)).div(100).toDecimalPlaces(2) : importe);

/** Partidas manuales recurrentes: cada mes entre inicio y hasta, el día indicado, dentro de su vigencia (AAAA-MM). */
export function recurrentes(ps: PartidaManual[], inicio: Date, hasta: Date): Proyectada[] {
  const r: Proyectada[] = [];
  for (let k = 0; ; k++) {
    const { anio, mes } = sumarMeses(inicio.getUTCFullYear(), inicio.getUTCMonth() + 1, k);
    if (fechaDe(anio, mes, 1) > hasta) break;
    const ym = `${anio}-${String(mes).padStart(2, '0')}`;
    for (const p of ps) {
      if ((p.desde && ym < p.desde) || (p.hasta && ym > p.hasta)) continue;
      const f = fechaDe(anio, mes, p.dia);
      if (dentro(f, inicio, hasta)) r.push({ concepto: p.tipo === 'INGRESO' ? 'otrosIngresos' : 'otrosEgresos', fecha: f, descripcion: p.descripcion, importe: new D(p.importe) });
    }
  }
  return r;
}

/**
 * Sueldos: el neto de la última liquidación mensual se repite cada mes siguiente el mismo día de pago (tope 28);
 * las cargas sociales de cada período (incluido el de la última liquidación) vencen el día 10 del mes siguiente.
 */
export function proyeccionSueldos(u: { anio: number; mes: number; fechaPago: Date; neto: Dec; cargas: Dec; pendiente?: Dec } | null, inicio: Date, hasta: Date): Proyectada[] {
  if (!u) return [];
  const r: Proyectada[] = [];
  const dia = Math.min(28, u.fechaPago.getUTCDate());
  // El pago de la liquidación del período k cae en el mes de pago de la última + k
  const pago0 = { anio: u.fechaPago.getUTCFullYear(), mes: u.fechaPago.getUTCMonth() + 1 };
  for (let k = 0; k < 36; k++) {
    const per = sumarMeses(u.anio, u.mes, k);
    // k = 0: la última liquidación, solo lo que falta pagar
    const pm = sumarMeses(pago0.anio, pago0.mes, k);
    const f = k === 0 ? u.fechaPago : fechaDe(pm.anio, pm.mes, dia);
    const importe = k === 0 ? (u.pendiente ?? u.neto) : u.neto;
    // Un sueldo que debió pagarse en el último mes y sigue pendiente va a hoy (más atrás se toma como dato desactualizado)
    const fecha = f < inicio && f.getTime() >= inicio.getTime() - 31 * DIA ? inicio : f;
    if (dentro(fecha, inicio, hasta) && importe.gt(0)) r.push({ concepto: 'sueldos', fecha, descripcion: `Sueldos ${mesTexto(per.anio, per.mes)} (proyectado)`, importe });
    const v = sumarMeses(per.anio, per.mes, 1);
    const fc = fechaDe(v.anio, v.mes, 10);
    if (dentro(fc, inicio, hasta) && u.cargas.gt(0)) r.push({ concepto: 'cargasSociales', fecha: fc, descripcion: `Cargas sociales ${mesTexto(per.anio, per.mes)} (proyectado)`, importe: u.cargas });
    if (fechaDe(v.anio, v.mes, 1) > hasta) break;
  }
  return r;
}

/**
 * Impuestos: la última posición con su importe real si su vencimiento todavía no llegó, y cada período siguiente
 * con `importe` (IVA: promedio; IIBB: el de la última), el día 20 (IVA) y el 15 (IIBB) del mes siguiente.
 */
type Posicion = { anio: number; mes: number; importe: Dec; ultimo: Dec } | null;
export function proyeccionImpuestos(iva: Posicion, iibb: Posicion, inicio: Date, hasta: Date): Proyectada[] {
  const r: Proyectada[] = [];
  for (const [p, nombre, dia] of [[iva, 'IVA', 20], [iibb, 'Ingresos Brutos', 15]] as const) {
    if (!p) continue;
    for (let k = 0; k < 36; k++) {
      const per = sumarMeses(p.anio, p.mes, k);
      const v = sumarMeses(per.anio, per.mes, 1);
      const f = fechaDe(v.anio, v.mes, dia);
      if (f > hasta) break;
      const importe = new D(k === 0 ? p.ultimo : p.importe);
      if (f >= inicio && importe.gt(0)) r.push({ concepto: 'impuestos', fecha: f, descripcion: `${nombre} ${mesTexto(per.anio, per.mes)}${k === 0 ? '' : ' (proyectado)'}`, importe });
    }
  }
  return r;
}
