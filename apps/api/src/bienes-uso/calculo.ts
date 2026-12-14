import { Prisma } from '@prisma/client';

type Dec = Prisma.Decimal;
const D = Prisma.Decimal;

/** Mes 'AAAA-MM'. */
export type Mes = string;

export const mesDe = (f: Date): Mes => f.toISOString().slice(0, 7);

export function sumarMeses(m: Mes, n: number): Mes {
  const [a, mm] = m.split('-').map(Number);
  const t = a * 12 + (mm - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
}

/** Meses de `desde` a `hasta`, ambos inclusive (0 si hasta < desde). */
export function mesesEntre(desde: Mes, hasta: Mes): number {
  const n = (m: Mes) => { const [a, mm] = m.split('-').map(Number); return a * 12 + mm; };
  return Math.max(0, n(hasta) - n(desde) + 1);
}

/** E84: mejora que suma valor (y opcionalmente meses de vida útil) desde su mes. */
export interface MejoraCalculo { fecha: Date; importe: Dec; mesesAdicionales: number }

export interface DatosBien {
  fechaAlta: Date; valorOrigen: Dec; valorResidual: Dec; vidaUtilMeses: number;
  amortizacionInicial: Dec; fechaAmortizacionInicial: Date | null; fechaBaja: Date | null;
  mejoras?: MejoraCalculo[];
}

const ordenadas = (b: DatosBien) => [...(b.mejoras ?? [])].sort((x, y) => x.fecha.getTime() - y.fecha.getTime());

/** Valor de origen más las mejoras hasta el mes (todas si no se indica). */
export function valorTotal(b: DatosBien, hasta?: Mes): Dec {
  return (b.mejoras ?? []).filter((m) => !hasta || mesDe(m.fecha) <= hasta).reduce((s, m) => s.plus(m.importe), new D(b.valorOrigen));
}

/** Fin de vida después de una mejora: con la vida agotada, los meses se cuentan desde la mejora. */
const extender = (finVida: Mes, mejora: MejoraCalculo): Mes => {
  const antes = sumarMeses(mesDe(mejora.fecha), -1);
  return sumarMeses(finVida < antes ? antes : finVida, mejora.mesesAdicionales);
};

/** Valor del bien (mes de alta) y de cada mejora hasta el mes (mes de la mejora), para reexpresar cada parte desde su origen. */
export function componentesValor(b: DatosBien, hasta: Mes): { origen: Mes; valor: Dec }[] {
  const r: { origen: Mes; valor: Dec }[] = [{ origen: mesDe(b.fechaAlta), valor: new D(b.valorOrigen) }];
  for (const m of ordenadas(b)) {
    const o = mesDe(m.fecha);
    if (o > hasta) continue;
    const x = r.find((c) => c.origen === o);
    if (x) x.valor = x.valor.plus(m.importe);
    else r.push({ origen: o, valor: new D(m.importe) });
  }
  return r;
}

/** Reparte un importe en proporción al valor de cada componente; el redondeo queda en el primero (el bien). */
export function repartir(importe: Dec, partes: { origen: Mes; valor: Dec }[]): { origen: Mes; importe: Dec }[] {
  const total = partes.reduce((s, p) => s.plus(p.valor), new D(0));
  if (partes.length === 1 || total.isZero()) return [{ origen: partes[0].origen, importe: new D(importe) }];
  const resto = partes.slice(1).map((p) => ({ origen: p.origen, importe: new D(importe).times(p.valor).div(total).toDecimalPlaces(2) }));
  return [{ origen: partes[0].origen, importe: new D(importe).minus(resto.reduce((s, x) => s.plus(x.importe), new D(0))) }, ...resto];
}

/**
 * Revisión E85: pesos para repartir la amortización del mes entre el bien y sus mejoras/revalúos: lo que le falta
 * amortizar a cada parte al empezar el tramo (último mes con mejora o revalúo ≤ mes). Lo amortizado de cada tramo se
 * reparte con los pesos de ese tramo; el valor residual es del bien.
 */
export function pesosAmortizacion(b: DatosBien, mes: Mes): { origen: Mes; valor: Dec }[] {
  const base = mesDe(b.fechaAlta);
  let pesos: { origen: Mes; valor: Dec }[] = [{ origen: base, valor: new D(b.valorOrigen).minus(b.valorResidual) }];
  const acum = new Map<Mes, Dec>([[base, new D(0)]]);
  let antes = new D(0);
  const inicios = [...new Set(ordenadas(b).map((m) => mesDe(m.fecha)))].filter((e) => e <= mes);
  for (const e of inicios) {
    const hasta = acumuladaEsperada(b, sumarMeses(e, -1));
    for (const x of repartir(hasta.minus(antes), pesos)) acum.set(x.origen, (acum.get(x.origen) ?? new D(0)).plus(x.importe));
    antes = hasta;
    pesos = componentesValor(b, e).map((c) => ({
      origen: c.origen,
      valor: c.valor.minus(acum.get(c.origen) ?? 0).minus(c.origen === base ? b.valorResidual : 0),
    }));
  }
  return pesos;
}

/** Amortización acumulada de cada parte (bien, mejoras, revalúos) según los registros del bien; la carga inicial es del bien. */
export function acumuladaPorParte(b: DatosBien, registros: { mes: Mes; importe: Dec }[]): Map<Mes, Dec> {
  const r = new Map<Mes, Dec>(componentesValor(b, '9999-12').map((c) => [c.origen, new D(0)]));
  r.set(mesDe(b.fechaAlta), new D(b.amortizacionInicial));
  for (const a of registros) for (const x of repartir(new D(a.importe), pesosAmortizacion(b, a.mes))) r.set(x.origen, (r.get(x.origen) ?? new D(0)).plus(x.importe));
  return r;
}

/** Último mes de la vida útil, con los meses que agregan las mejoras. */
export function finDeVida(b: DatosBien): Mes {
  return ordenadas(b).reduce(extender, sumarMeses(mesDe(b.fechaAlta), b.vidaUtilMeses - 1));
}

/** Último mes que se amortiza: fin de la vida útil o el anterior al de la baja. */
export function ultimoMesAmortizable(b: DatosBien): Mes {
  const finVida = finDeVida(b);
  if (!b.fechaBaja) return finVida;
  const antesBaja = sumarMeses(mesDe(b.fechaBaja), -1);
  return antesBaja < finVida ? antesBaja : finVida;
}

/** Acumulada sin mejoras ni baja (spec E17 §4). */
function acumuladaBase(b: DatosBien, m: Mes): Dec {
  const amortizable = new D(b.valorOrigen).minus(b.valorResidual);
  const finVida = sumarMeses(mesDe(b.fechaAlta), b.vidaUtilMeses - 1);
  if (m > finVida) m = finVida;
  if (b.fechaAmortizacionInicial) {
    const mi = mesDe(b.fechaAmortizacionInicial);
    const inicial = new D(b.amortizacionInicial);
    if (m <= mi) return inicial;
    const restantes = mesesEntre(sumarMeses(mi, 1), finVida);
    if (restantes <= 0) return inicial;
    const meses = mesesEntre(sumarMeses(mi, 1), m);
    if (meses >= restantes) return amortizable;
    return D.min(amortizable, inicial.plus(amortizable.minus(inicial).times(meses).div(restantes)).toDecimalPlaces(2));
  }
  const meses = mesesEntre(mesDe(b.fechaAlta), m);
  if (meses >= b.vidaUtilMeses) return amortizable;
  return amortizable.times(meses).div(b.vidaUtilMeses).toDecimalPlaces(2);
}

/**
 * Amortización acumulada que el bien debería tener al cierre del mes `hasta`.
 * E84: cada mejora parte de lo acumulado al mes anterior y reparte lo que falta (con su importe) en los meses
 * que quedan de vida útil (con los que agrega), desde su mes.
 */
export function acumuladaEsperada(b: DatosBien, hasta: Mes): Dec {
  const tope = ultimoMesAmortizable(b);
  const m = hasta < tope ? hasta : tope;
  let f = (x: Mes) => acumuladaBase(b, x);
  let amortizable = new D(b.valorOrigen).minus(b.valorResidual);
  let finVida = sumarMeses(mesDe(b.fechaAlta), b.vidaUtilMeses - 1);
  for (const mj of ordenadas(b)) {
    const e = mesDe(mj.fecha);
    const previa = f;
    const a0 = previa(sumarMeses(e, -1));
    const total = amortizable.plus(mj.importe);
    finVida = extender(finVida, mj);
    const restantes = Math.max(1, mesesEntre(e, finVida));
    amortizable = total;
    f = (x: Mes) => {
      if (x < e) return previa(x);
      const k = mesesEntre(e, x);
      if (k >= restantes) return total;
      return D.min(total, a0.plus(total.minus(a0).times(k).div(restantes)).toDecimalPlaces(2));
    };
  }
  return f(m);
}
