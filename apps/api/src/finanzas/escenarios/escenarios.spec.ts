import { Prisma } from '@prisma/client';
import { ajustar, fechaConDemora, proyeccionImpuestos, proyeccionSueldos, recurrentes } from './escenarios';

const f = (s: string) => new Date(`${s}T00:00:00Z`);
const D = Prisma.Decimal;
const corto = (xs: { concepto: string; fecha: Date; importe: Prisma.Decimal }[]) => xs.map((x) => [x.concepto, x.fecha.toISOString().slice(0, 10), x.importe.toFixed(2)]);

describe('escenarios del flujo de fondos (E82)', () => {
  it('demora: suma días, tope 0..180 y nunca antes de hoy', () => {
    expect(fechaConDemora(f('2026-12-20'), 15, f('2026-12-14'))).toEqual(f('2027-01-04'));
    expect(fechaConDemora(f('2026-12-20'), -10, f('2026-12-14'))).toEqual(f('2026-12-20'));
    expect(fechaConDemora(f('2026-12-01'), 5, f('2026-12-14'))).toEqual(f('2026-12-14'));
    expect(fechaConDemora(f('2026-12-20'), 400, f('2026-12-14'))).toEqual(f('2027-06-18'));
  });

  it('ajuste porcentual', () => {
    expect(ajustar(new D(1000), -10).toFixed(2)).toBe('900.00');
    expect(ajustar(new D(1000), 0).toFixed(2)).toBe('1000.00');
  });

  it('partidas recurrentes con vigencia', () => {
    const r = recurrentes([{ descripcion: 'Alquiler', tipo: 'EGRESO', importe: 500, dia: 5 }, { descripcion: 'Préstamo', tipo: 'INGRESO', importe: 100, dia: 20, desde: '2027-01', hasta: '2027-01' }], f('2026-12-14'), f('2027-02-28'));
    expect(corto(r)).toEqual([['otrosEgresos', '2027-01-05', '500.00'], ['otrosIngresos', '2027-01-20', '100.00'], ['otrosEgresos', '2027-02-05', '500.00']]);
  });

  it('sueldos: neto cada mes en el día de pago y cargas el 10 del mes siguiente al período', () => {
    // Última liquidación: noviembre 2026, pagada el 04/12
    const r = proyeccionSueldos({ anio: 2026, mes: 11, fechaPago: f('2026-12-04'), neto: new D(1000), cargas: new D(400), pendiente: new D(0) }, f('2026-12-05'), f('2027-02-15'));
    expect(corto(r)).toEqual([
      ['cargasSociales', '2026-12-10', '400.00'], ['sueldos', '2027-01-04', '1000.00'], ['cargasSociales', '2027-01-10', '400.00'],
      ['sueldos', '2027-02-04', '1000.00'], ['cargasSociales', '2027-02-10', '400.00'],
    ]);
    expect(proyeccionSueldos(null, f('2026-12-05'), f('2027-02-15'))).toEqual([]);
    // Última liquidación cerrada que todavía no se pagó: su neto entra en la fecha de pago
    const r2 = proyeccionSueldos({ anio: 2026, mes: 11, fechaPago: f('2026-12-04'), neto: new D(1000), cargas: new D(400) }, f('2026-12-01'), f('2026-12-31'));
    expect(corto(r2)).toEqual([['sueldos', '2026-12-04', '1000.00'], ['cargasSociales', '2026-12-10', '400.00']]);
    const pagada = proyeccionSueldos({ anio: 2026, mes: 11, fechaPago: f('2026-12-04'), neto: new D(1000), cargas: new D(400), pendiente: new D(0) }, f('2026-12-01'), f('2026-12-31'));
    expect(corto(pagada)).toEqual([['cargasSociales', '2026-12-10', '400.00']]);
  });

  it('impuestos: la última posición con su importe real si todavía no venció, y el promedio después', () => {
    const r = proyeccionImpuestos({ anio: 2026, mes: 11, importe: new D(300), ultimo: new D(800) }, { anio: 2026, mes: 10, importe: new D(50), ultimo: new D(50) }, f('2026-12-14'), f('2027-02-28'));
    expect(corto(r)).toEqual([
      ['impuestos', '2026-12-20', '800.00'], ['impuestos', '2027-01-20', '300.00'], ['impuestos', '2027-02-20', '300.00'],
      ['impuestos', '2026-12-15', '50.00'], ['impuestos', '2027-01-15', '50.00'], ['impuestos', '2027-02-15', '50.00'],
    ]);
    // Última posición sin importe a pagar (saldo a favor): solo el promedio de los meses siguientes
    const iibbAFavor = proyeccionImpuestos(null, { anio: 2026, mes: 11, importe: new D(0), ultimo: new D(0) }, f('2026-12-14'), f('2027-02-28'));
    expect(iibbAFavor).toEqual([]);
  });

  it('sueldos atrasados: lo pendiente del último mes y el período no liquidado van a hoy', () => {
    // Hoy 14/11; la última (octubre, pagada el 04/11) tiene 300 pendientes → hoy
    const a = proyeccionSueldos({ anio: 2026, mes: 10, fechaPago: f('2026-11-04'), neto: new D(1000), cargas: new D(400), pendiente: new D(300) }, f('2026-11-14'), f('2026-11-30'));
    expect(corto(a)).toEqual([['sueldos', '2026-11-14', '300.00']]);
    // Hoy 14/12 y noviembre sin liquidar: su sueldo (04/12) va a hoy; las cargas del 10/12 de octubre ya vencieron y no se mueven
    const b = proyeccionSueldos({ anio: 2026, mes: 10, fechaPago: f('2026-11-04'), neto: new D(1000), cargas: new D(400), pendiente: new D(0) }, f('2026-12-14'), f('2026-12-31'));
    expect(corto(b)).toEqual([['sueldos', '2026-12-14', '1000.00']]);
    // Datos viejos (más de un mes atrás) no se apilan en hoy
    const c = proyeccionSueldos({ anio: 2025, mes: 1, fechaPago: f('2025-02-04'), neto: new D(1000), cargas: new D(400), pendiente: new D(0) }, f('2026-12-14'), f('2026-12-31'));
    expect(corto(c.filter((x) => x.fecha.getTime() === f('2026-12-14').getTime()))).toEqual([['sueldos', '2026-12-14', '1000.00']]);
  });
});
