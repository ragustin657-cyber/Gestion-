import type { Prisma } from '@prisma/client';

/**
 * E129: el importe supera lo disponible del comprobante (saldo menos lo comprometido en otras órdenes), con signo:
 * si lo comprometido ya iguala o supera el saldo, no queda nada (antes se comparaba en valor absoluto).
 */
export function superaDisponible(importe: Prisma.Decimal, saldo: Prisma.Decimal, comprometido: Prisma.Decimal): boolean {
  return importe.abs().gt(libreDisponible(saldo, comprometido));
}

/** E131: lo libre del comprobante en valor absoluto; cero si lo comprometido iguala o supera el saldo (nunca negativo). */
export function libreDisponible(saldo: Prisma.Decimal, comprometido: Prisma.Decimal): Prisma.Decimal {
  const disponible = saldo.minus(comprometido);
  return !disponible.isZero() && disponible.isNegative() === saldo.isNegative() ? disponible.abs() : disponible.mul(0).abs();
}
