import { Prisma } from '@prisma/client';
import { Concepto } from '@prisma/client';
import { AcumuladoEmpleado, brutaGravada, diferidoNoHabitual, RUBROS, sumar } from './acumulado';

const D = (x: number) => new Prisma.Decimal(x);
const vacio = () => ({ brutaSinSac: D(0), sac1: D(0), sac2: D(0), exentos: Object.fromEntries(RUBROS.map((r) => [r, D(0)])), aportesSS: D(0), aportesOS: D(0), aportesSindical: D(0), retenido: D(0), noHabituales: D(0), porMes: {}, ajustes: { gravado: D(0), exento: D(0), aportes: D(0), sgrDescontado: D(0), sgrExcedente: D(0) }, previo: { bruta: D(0), aportes: D(0), retenido: D(0) }, otros: { bruta: D(0), aportes: D(0), retenido: D(0) } }) as unknown as AcumuladoEmpleado;

describe('acumulado de Ganancias: renglones de la final', () => {
  it('indemnización (300) y agravadas (360/361) son exentas; preaviso (310) y otros importes del egreso (362) son bruta (E92)', () => {
    const a = vacio();
    for (const codigo of ['300', '360', '361', '362', '310']) sumar(a, { conceptoId: null, codigo, clase: 'NO_REMUNERATIVO', importe: 100, fechaPago: new Date('2026-11-19') }, new Map());
    expect(a.exentos.INDEMNIZACIONES.toFixed(2)).toBe('300.00');
    expect(a.brutaSinSac.toFixed(2)).toBe('200.00');
  });
});

describe('no habituales (E102)', () => {
  const bono = { id: 'b', exentoGanancias: false, noHabitualGanancias: true, tipo: 'FIJO', destino: 'OTRO' } as unknown as Concepto;
  const exentoNH = { id: 'x', exentoGanancias: true, rubroExentoGanancias: 'CURSOS_SEMINARIOS', noHabitualGanancias: true, tipo: 'FIJO', destino: 'OTRO' } as unknown as Concepto;
  const conceptos = new Map([['b', bono], ['x', exentoNH]]);
  const cargar = (habitual: number, nh: number, fecha: string) => {
    const a = vacio();
    sumar(a, { conceptoId: null, codigo: '100', clase: 'REMUNERATIVO', importe: habitual, fechaPago: new Date(fecha) }, conceptos);
    sumar(a, { conceptoId: 'b', codigo: '150', clase: 'REMUNERATIVO', importe: nh, fechaPago: new Date(fecha) }, conceptos);
    return a;
  };

  it('se separa de la bruta habitual y la bruta gravada la incluye entera', () => {
    const a = cargar(2000000, 1000000, '2026-07-28');
    expect([a.brutaSinSac.toFixed(2), a.noHabituales.toFixed(2), brutaGravada(a).toFixed(2)]).toEqual(['2000000.00', '1000000.00', '3000000.00']);
  });

  it('sobre el 20 %: se imputa NH × (k − m + 1)/(13 − m)', () => {
    const a = cargar(2000000, 1000000, '2026-07-28');
    // julio: 1/6 imputado → diferido 5/6; septiembre: 3/6; diciembre: nada
    expect([7, 9, 12].map((k) => diferidoNoHabitual(a, k).toFixed(2))).toEqual(['833333.33', '500000.00', '0.00']);
  });

  it('hasta el 20 % (inclusive) se imputa entero', () => {
    expect(diferidoNoHabitual(cargar(2000000, 400000, '2026-07-28'), 7).toFixed(2)).toBe('0.00');
  });

  it('pago en diciembre: entero', () => {
    expect(diferidoNoHabitual(cargar(2000000, 1000000, '2026-12-20'), 12).toFixed(2)).toBe('0.00');
  });

  it('exento gana sobre no habitual', () => {
    const a = vacio();
    sumar(a, { conceptoId: 'x', codigo: '160', clase: 'NO_REMUNERATIVO', importe: 500, fechaPago: new Date('2026-07-28') }, conceptos);
    expect([a.exentos.CURSOS_SEMINARIOS.toFixed(2), a.noHabituales.toFixed(2)]).toEqual(['500.00', '0.00']);
  });
});
