import { Prisma } from '@prisma/client';
import { linea, REG01, REG01_RE, REG02, REG03, REG04, REG05, REG06, REG_CONCEPTO } from './lsd-diseno';

const largo = (c: { largo: number }[]) => c.reduce((s, x) => s + x.largo, 0);

describe('LSD: diseño de registro', () => {
  it('largos', () => {
    expect([REG01, REG02, REG03, REG04, REG_CONCEPTO].map(largo)).toEqual([35, 115, 51, 370, 195]);
  });

  it('registro 03', () => {
    expect(linea(REG03, { cuil: '20123456786', codigo: '100', cantidad: new Prisma.Decimal(12.5), unidad: 'D', importe: new Prisma.Decimal(1234.5), dc: 'C' }))
      .toBe('0320123456786100       01250D000000000123450C000000');
  });

  it('fuera de rango', () => {
    expect(() => linea(REG03, { cuil: '20123456786', codigo: '100', cantidad: null, unidad: '', importe: new Prisma.Decimal('10000000000000'), dc: 'C' })).toThrow('Importe: valor fuera de rango');
    expect(() => linea(REG03, { cuil: '20123456786', codigo: '100', cantidad: new Prisma.Decimal(1000), unidad: 'D', importe: new Prisma.Decimal(1), dc: 'C' })).toThrow('Cantidad: valor fuera de rango');
  });

  it('registros 05, 06 y 01 rectificativo (E99)', () => {
    expect([REG05, REG06, REG01_RE].map(largo)).toEqual([65, 93, 35]);
    expect(linea(REG05, { cuil: '20123456786', categoria: 'OPER', puesto: 'A1', ingreso: '20261103', egreso: '', remuneracion: new Prisma.Decimal('1234.5'), cuitEmpleador: '30712345671' }))
      .toBe('0520123456786OPER  A1  2026110300000000000000000123450' + '30712345671');
    expect(linea(REG06, { cuil: '20123456786', texto: 'Licencia por examen' })).toBe('0620123456786' + 'Licencia por examen'.padEnd(80, ' '));
    expect(linea(REG01_RE, { cuit: '30712345671', periodo: '202611', cantidad04: 2 })).toBe('0130712345671RE202611' + ' '.repeat(8) + '000002');
  });
});

describe('linea: acentos descompuestos (E127)', () => {
  it('normaliza a NFC antes de cortar: «José» pegado desde macOS ocupa 4 posiciones', () => {
    const l = linea([{ nombre: 'n', largo: 6, tipo: 'C', valor: (d: { n: string }) => d.n }], { n: 'Jose\u0301' });
    expect(l).toBe('José  ');
  });
});
