import { Prisma } from '@prisma/client';
import { tramoEscala, validarEscalas } from './premios';

const D = Prisma.Decimal;
const escalas = [{ desde: '500.00', porcentaje: '1.00' }, { desde: '900.00', porcentaje: '2.00' }];

describe('premios de comisiones (E109)', () => {
  it('elige el mayor tramo alcanzado', () => {
    expect(tramoEscala(escalas, new D(1000))).toEqual(escalas[1]);
    expect(tramoEscala(escalas, new D(900))).toEqual(escalas[1]);
    expect(tramoEscala(escalas, new D(899.99))).toEqual(escalas[0]);
  });
  it('null por debajo del primer tramo o sin escala', () => {
    expect(tramoEscala(escalas, new D(499))).toBeNull();
    expect(tramoEscala([], new D(1e9))).toBeNull();
  });
  it('valida y normaliza los tramos', () => {
    expect(validarEscalas([{ desde: 500, porcentaje: 1 }, { desde: 900, porcentaje: 2.5 }])).toEqual([{ desde: '500.00', porcentaje: '1.00' }, { desde: '900.00', porcentaje: '2.50' }]);
    expect(() => validarEscalas([{ desde: 0, porcentaje: 1 }])).toThrow('mayor que cero');
    expect(() => validarEscalas([{ desde: 900, porcentaje: 1 }, { desde: 500, porcentaje: 2 }])).toThrow('crecientes');
    expect(() => validarEscalas([{ desde: 500, porcentaje: 101 }])).toThrow('entre 0 y 100');
  });
});
