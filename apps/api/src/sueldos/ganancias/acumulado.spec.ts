import { Prisma } from '@prisma/client';
import { AcumuladoEmpleado, RUBROS, sumar } from './acumulado';

const D = (x: number) => new Prisma.Decimal(x);
const vacio = () => ({ brutaSinSac: D(0), sac1: D(0), sac2: D(0), exentos: Object.fromEntries(RUBROS.map((r) => [r, D(0)])), aportesSS: D(0), aportesOS: D(0), aportesSindical: D(0), retenido: D(0) }) as unknown as AcumuladoEmpleado;

describe('acumulado de Ganancias: renglones de la final', () => {
  it('indemnización (300) y agravadas (360/361) son exentas; preaviso (310) y otros importes del egreso (362) son bruta (E92)', () => {
    const a = vacio();
    for (const codigo of ['300', '360', '361', '362', '310']) sumar(a, { conceptoId: null, codigo, clase: 'NO_REMUNERATIVO', importe: 100, fechaPago: new Date('2026-11-19') }, new Map());
    expect(a.exentos.INDEMNIZACIONES.toFixed(2)).toBe('300.00');
    expect(a.brutaSinSac.toFixed(2)).toBe('200.00');
  });
});
