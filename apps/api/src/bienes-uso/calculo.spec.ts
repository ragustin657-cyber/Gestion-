import { Prisma } from '@prisma/client';
import { acumuladaEsperada, DatosBien, mesesEntre, sumarMeses, ultimoMesAmortizable, valorTotal, componentesValor, repartir, pesosAmortizacion } from './calculo';

const D = (n: number) => new Prisma.Decimal(n);
const f = (s: string) => new Date(`${s}T00:00:00Z`);
const bien = (o: Partial<DatosBien>): DatosBien => ({
  fechaAlta: f('2026-03-15'), valorOrigen: D(1200000), valorResidual: D(0), vidaUtilMeses: 60,
  amortizacionInicial: D(0), fechaAmortizacionInicial: null, fechaBaja: null, ...o,
});

describe('cálculo de amortización', () => {
  it('rodado del ejemplo', () => {
    const b = bien({});
    expect(acumuladaEsperada(b, '2026-09').toFixed(2)).toBe('140000.00');
    expect(acumuladaEsperada(b, '2026-02').toFixed(2)).toBe('0.00');
    expect(acumuladaEsperada(b, '2026-03').toFixed(2)).toBe('20000.00');
  });

  it('redondeo del último mes', () => {
    const b = bien({ fechaAlta: f('2026-01-10'), valorOrigen: D(1000), vidaUtilMeses: 3 });
    expect(['2026-01', '2026-02', '2026-03', '2026-04'].map((m) => acumuladaEsperada(b, m).toFixed(2))).toEqual(['333.33', '666.67', '1000.00', '1000.00']);
  });

  it('valor residual', () => {
    const b = bien({ fechaAlta: f('2026-01-10'), valorOrigen: D(1000), valorResidual: D(100), vidaUtilMeses: 9 });
    expect(acumuladaEsperada(b, '2026-09').toFixed(2)).toBe('900.00');
  });

  it('baja: no amortiza el mes de baja', () => {
    const b = bien({ fechaBaja: f('2026-10-15') });
    expect(acumuladaEsperada(b, '2026-12').toFixed(2)).toBe('140000.00');
    expect(ultimoMesAmortizable(b)).toBe('2026-09');
    expect(ultimoMesAmortizable(bien({}))).toBe('2031-02');
  });

  it('carga inicial', () => {
    const b = bien({ fechaAlta: f('2025-01-01'), valorOrigen: D(1200), vidaUtilMeses: 12, amortizacionInicial: D(600), fechaAmortizacionInicial: f('2025-06-30') });
    expect(acumuladaEsperada(b, '2025-06').toFixed(2)).toBe('600.00');
    expect(acumuladaEsperada(b, '2025-07').toFixed(2)).toBe('700.00');
    expect(acumuladaEsperada(b, '2025-12').toFixed(2)).toBe('1200.00');
    expect(acumuladaEsperada(b, '2026-03').toFixed(2)).toBe('1200.00');
  });

  it('meses', () => {
    expect(mesesEntre('2025-11', '2026-02')).toBe(4);
    expect(mesesEntre('2026-03', '2026-02')).toBe(0);
    expect(sumarMeses('2026-11', 3)).toBe('2027-02');
    expect(sumarMeses('2026-01', -1)).toBe('2025-12');
  });

  it('mejora que extiende la vida útil (E84)', () => {
    const b = bien({ mejoras: [{ fecha: f('2026-10-20'), importe: D(300000), mesesAdicionales: 12 }] });
    expect(acumuladaEsperada(b, '2026-09').toFixed(2)).toBe('140000.00');
    // (1.500.000 − 140.000) / 65 meses (oct 2026 a feb 2032)
    expect(acumuladaEsperada(b, '2026-10').toFixed(2)).toBe('160923.08');
    expect(acumuladaEsperada(b, '2032-01').toFixed(2)).toBe('1479076.92');
    expect(acumuladaEsperada(b, '2032-02').toFixed(2)).toBe('1500000.00');
    expect(ultimoMesAmortizable(b)).toBe('2032-02');
    expect(valorTotal(b).toFixed(2)).toBe('1500000.00');
    expect(valorTotal(b, '2026-09').toFixed(2)).toBe('1200000.00');
  });

  it('mejora sin meses, dos mejoras y baja', () => {
    const una = bien({ mejoras: [{ fecha: f('2026-10-01'), importe: D(53000), mesesAdicionales: 0 }] });
    expect(acumuladaEsperada(una, '2026-10').toFixed(2)).toBe('161000.00');
    const dos = bien({ mejoras: [{ fecha: f('2026-12-01'), importe: D(10000), mesesAdicionales: 0 }, { fecha: f('2026-10-01'), importe: D(53000), mesesAdicionales: 0 }] });
    // Hasta nov como la primera; en dic (1.263.000 − 182.000) / 51
    expect(acumuladaEsperada(dos, '2026-11').toFixed(2)).toBe('182000.00');
    expect(acumuladaEsperada(dos, '2026-12').toFixed(2)).toBe('203196.08');
    expect(acumuladaEsperada({ ...una, fechaBaja: f('2026-11-10') }, '2027-05').toFixed(2)).toBe('161000.00');
  });

  it('mejora sobre un bien de carga inicial', () => {
    const b = bien({ fechaAlta: f('2025-01-01'), valorOrigen: D(1200), vidaUtilMeses: 12, amortizacionInicial: D(600), fechaAmortizacionInicial: f('2025-06-30'), mejoras: [{ fecha: f('2025-07-05'), importe: D(600), mesesAdicionales: 0 }] });
    // (1.800 − 600) / 6
    expect(acumuladaEsperada(b, '2025-07').toFixed(2)).toBe('800.00');
    expect(acumuladaEsperada(b, '2025-12').toFixed(2)).toBe('1800.00');
  });

  it('mejora sobre un bien ya amortizado: los meses cuentan desde la mejora', () => {
    const b = bien({ fechaAlta: f('2026-03-15'), valorOrigen: D(1200), vidaUtilMeses: 3, mejoras: [{ fecha: f('2026-11-03'), importe: D(600), mesesAdicionales: 6 }] });
    expect(ultimoMesAmortizable(b)).toBe('2027-04');
    expect(acumuladaEsperada(b, '2026-10').toFixed(2)).toBe('1200.00');
    expect(acumuladaEsperada(b, '2026-11').toFixed(2)).toBe('1300.00');
  });

  it('reparto de un importe entre el bien y sus mejoras según su origen (ajuste por inflación)', () => {
    const b = bien({ mejoras: [{ fecha: f('2026-10-20'), importe: D(300000), mesesAdicionales: 12 }] });
    expect(componentesValor(b, '2026-09').map((c) => [c.origen, c.valor.toFixed(2)])).toEqual([['2026-03', '1200000.00']]);
    expect(componentesValor(b, '2026-10').map((c) => [c.origen, c.valor.toFixed(2)])).toEqual([['2026-03', '1200000.00'], ['2026-10', '300000.00']]);
    expect(repartir(D(20923.08), componentesValor(b, '2026-10')).map((c) => [c.origen, c.importe.toFixed(2)])).toEqual([['2026-03', '16738.46'], ['2026-10', '4184.62']]);
    expect(repartir(D(0.01), componentesValor(b, '2026-10')).map((c) => c.importe.toFixed(2))).toEqual(['0.01', '0.00']);
  });

  it('revisión E85: la amortización se reparte por lo que le falta amortizar a cada parte', () => {
    const b = bien({ mejoras: [{ fecha: f('2026-10-20'), importe: D(300000), mesesAdicionales: 12 }] });
    const p = (x: DatosBien, m: string) => pesosAmortizacion(x, m).map((c) => [c.origen, c.valor.toFixed(2)]);
    expect(p(b, '2026-09')).toEqual([['2026-03', '1200000.00']]);
    // 1.200.000 − 140.000 amortizados hasta septiembre
    expect(p(b, '2026-10')).toEqual([['2026-03', '1060000.00'], ['2026-10', '300000.00']]);
    expect(repartir(D(20923.08), pesosAmortizacion(b, '2026-10')).map((c) => c.importe.toFixed(2))).toEqual(['16307.69', '4615.39']);
    // Vida agotada: lo que se amortiza después del revalúo es todo del revalúo
    const agotado = bien({ fechaAlta: f('2026-01-10'), valorOrigen: D(1200), vidaUtilMeses: 12, mejoras: [{ fecha: f('2027-03-01'), importe: D(5000), mesesAdicionales: 12 }] });
    expect(p(agotado, '2027-05')).toEqual([['2026-01', '0.00'], ['2027-03', '5000.00']]);
    // Valor residual: no se amortiza
    expect(p(bien({ valorResidual: D(100000) }), '2026-09')).toEqual([['2026-03', '1100000.00']]);
  });
});
