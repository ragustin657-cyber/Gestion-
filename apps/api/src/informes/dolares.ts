import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { TxEmpresa } from '../prisma/tenant-prisma.service';
import type { RenglonVendido } from './fuentes/ventas';

type Dec = Prisma.Decimal;
const D = Prisma.Decimal;
const fechaAR = (f: Date) => f.toISOString().slice(0, 10).split('-').reverse().join('/');

export type Moneda = 'ARS' | 'USD';

/** Moneda pedida a un informe (spec E79): ARS por defecto; USD no se combina con la moneda de hoy. */
export function monedaInforme(q: { moneda?: string; reexpresar?: string }): Moneda {
  const m = q.moneda || 'ARS';
  if (m !== 'ARS' && m !== 'USD') throw new BadRequestException('Moneda inválida: use ARS o USD');
  if (m === 'USD' && q.reexpresar === 'true') throw new BadRequestException('Elija moneda de hoy o dólares, no ambas');
  return m;
}

/** Cotización del dólar de cada fecha (la del día o la última anterior), cargadas una vez hasta `hasta`. */
export async function cotizacionesUsd(tx: TxEmpresa, hasta: Date): Promise<(fecha: Date) => Dec> {
  const filas = await tx.cotizacion.findMany({ where: { monedaCodigo: 'USD', fecha: { lte: hasta } }, orderBy: { fecha: 'asc' }, select: { fecha: true, valor: true } });
  return (fecha: Date) => {
    let lo = 0, hi = filas.length - 1, r = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (filas[mid].fecha <= fecha) { r = mid; lo = mid + 1; } else hi = mid - 1;
    }
    if (r < 0) throw new BadRequestException(`No hay cotización de USD para el ${fechaAR(fecha)}`);
    return new D(filas[r].valor);
  };
}

/** Renglones vendidos en dólares a la cotización de su fecha. Falla por la fecha más antigua sin cotización. */
export function renglonesEnDolares(rs: RenglonVendido[], cot: (fecha: Date) => Dec): RenglonVendido[] {
  const orden = [...rs].sort((a, b) => a.fecha.getTime() - b.fecha.getTime());
  if (orden.length) cot(orden[0].fecha);
  return rs.map((r) => {
    const k = cot(r.fecha);
    return { ...r, ventas: r.ventas.div(k).toDecimalPlaces(2), costo: r.costo === null ? null : r.costo.div(k).toDecimalPlaces(2) };
  });
}

/** Divide los importes (texto con 2 decimales) de un objeto por la cotización del corte; sin importes no exige cotización. */
export function dividirImportes<T extends object>(obj: T, campos: (keyof T)[], cot: () => Dec): T {
  if (campos.every((c) => new D((obj[c] as unknown as string) ?? 0).isZero())) return obj;
  const k = cot();
  const r = { ...obj };
  for (const c of campos) r[c] = new D(obj[c] as unknown as string).div(k).toFixed(2) as T[keyof T];
  return r;
}

/** Mapa de importes (stock por artículo) dividido por la cotización del corte; vacío o en cero no exige cotización. */
export function mapaEnDolares(m: Map<string, Dec>, cot: () => Dec): Map<string, Dec> {
  if ([...m.values()].every((v) => v.isZero())) return m;
  const k = cot();
  return new Map([...m].map(([id, v]) => [id, v.div(k).toDecimalPlaces(2)]));
}
