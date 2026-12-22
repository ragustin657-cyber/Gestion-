import { Prisma } from '@prisma/client';
import { libreDisponible, superaDisponible } from './disponible';

const D = (n: number) => new Prisma.Decimal(n);

describe('disponible de un comprobante (E129)', () => {
  it('compara con el signo del saldo: si lo comprometido ya supera el saldo, no queda nada', () => {
    expect(superaDisponible(D(30), D(100), D(150))).toBe(true);
    expect(superaDisponible(D(-30), D(-100), D(-150))).toBe(true);
    expect(superaDisponible(D(50), D(100), D(50))).toBe(false);
    expect(superaDisponible(D(51), D(100), D(50))).toBe(true);
    expect(superaDisponible(D(-50), D(-100), D(-50))).toBe(false);
  });

  it('E131: lo libre nunca es negativo y con lo comprometido igual al saldo es cero', () => {
    expect(libreDisponible(D(100), D(100)).toFixed(2)).toBe('0.00');
    expect(libreDisponible(D(-100), D(-100)).toFixed(2)).toBe('0.00');
    expect(libreDisponible(D(1000), D(1210)).toFixed(2)).toBe('0.00');
    expect(libreDisponible(D(-100), D(-30)).toFixed(2)).toBe('70.00');
    expect(superaDisponible(D(1), D(100), D(100))).toBe(true);
    expect(superaDisponible(D(0), D(100), D(100))).toBe(false);
  });
});
