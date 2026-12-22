import { Prisma } from '@prisma/client';
import { superaDisponible } from './disponible';

const D = (n: number) => new Prisma.Decimal(n);

describe('disponible de un comprobante (E129)', () => {
  it('compara con el signo del saldo: si lo comprometido ya supera el saldo, no queda nada', () => {
    expect(superaDisponible(D(30), D(100), D(150))).toBe(true);
    expect(superaDisponible(D(-30), D(-100), D(-150))).toBe(true);
    expect(superaDisponible(D(50), D(100), D(50))).toBe(false);
    expect(superaDisponible(D(51), D(100), D(50))).toBe(true);
    expect(superaDisponible(D(-50), D(-100), D(-50))).toBe(false);
  });
});
