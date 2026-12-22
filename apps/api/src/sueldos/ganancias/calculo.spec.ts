import { Prisma } from '@prisma/client';
import { DatosGanancias, retencionGanancias, TablaCalc } from './calculo';
import { cargaAcumulada, tablaAcumulada } from './tablas';

const D = (x: number) => new Prisma.Decimal(x);
const TABLA: TablaCalc = {
  gni: D(1200000), deduccionEspecial: D(4800000), conyuge: D(1200000), hijo: D(600000), hijoIncapacitado: D(1200000),
  topeHipotecario: D(120000), topeSeguroMuerte: D(60000), topeSeguroMixto: D(60000), topeSeguroRetiro: D(60000), topeSepelio: D(12000), deduccionEspecifica: D(0),
  tramos: [{ desde: D(0), hasta: D(1200000), fijo: D(0), porcentaje: D(5) }, { desde: D(1200000), hasta: D(2400000), fijo: D(60000), porcentaje: D(10) }, { desde: D(2400000), hasta: null, fijo: D(180000), porcentaje: D(15) }],
};
// La tabla llega acumulada al mes (E32): con la misma tabla en los dos semestres equivale al × mes/12 de la E31
const base = (o: Partial<DatosGanancias> = {}): DatosGanancias => ({
  mes: 1, bruta: D(2000000), aportes: D(340000), deducciones: [], cargas: [], retenidoAnterior: D(0), retenidoEmpresa: D(0), brutaRecibo: D(2000000), ...o,
  tabla: tablaAcumulada(TABLA, TABLA, o.mes ?? 1).tabla,
});

describe('Ganancias de cuarta: cálculo de la retención', () => {
  it('bajo el mínimo', () => {
    const r = retencionGanancias(base({ bruta: D(400000), aportes: D(68000), brutaRecibo: D(400000) }));
    expect([r.importe.toFixed(2), r.hoja.sujeta]).toEqual(['0.00', '0.00']);
  });

  it('ejemplo a mano', () => {
    const r = retencionGanancias(base());
    expect([r.hoja.gananciaNeta, r.hoja.personales.gni, r.hoja.sujeta, r.hoja.impuesto, r.importe.toFixed(2)]).toEqual(['1660000.00', '100000.00', '1160000.00', '159000.00', '159000.00']);
    expect(r.hoja.tramo).toEqual({ desde: '200000.00', fijo: '15000.00', porcentaje: '15.00' });
  });

  it('prorrateo por mes', () => {
    const r = retencionGanancias(base({ mes: 9, bruta: D(18000000), aportes: D(3060000), brutaRecibo: D(2000000) }));
    expect(r.hoja.impuesto).toBe('1431000.00');
    const s = retencionGanancias(base({ mes: 9, bruta: D(18000000), aportes: D(3060000), brutaRecibo: D(2000000), retenidoAnterior: D(1272000), retenidoEmpresa: D(1272000) }));
    expect(s.importe.toFixed(2)).toBe('159000.00');
  });

  it('cargas de familia', () => {
    const r = retencionGanancias(base({ cargas: [{ parentesco: 'CONYUGE', importe: cargaAcumulada([D(1200000), D(1200000)], 1, 12, 1, 100) }, { parentesco: 'HIJO', importe: cargaAcumulada([D(600000), D(600000)], 1, 12, 1, 50) }, { parentesco: 'OTRO', importe: D(99999) }] }));
    expect(r.hoja.personales.cargas).toBe('125000.00');
    expect(r.hoja.sujeta).toBe('1035000.00');
  });

  it('topes de deducciones', () => {
    const r = retencionGanancias(base({ deducciones: [
      { tipo: 'CUOTAS_MEDICAS', importe: D(200000) }, { tipo: 'GASTOS_MEDICOS', importe: D(300000) }, { tipo: 'DONACIONES', importe: D(100000) },
      { tipo: 'ALQUILER', importe: D(3000000) }, { tipo: 'SERVICIO_DOMESTICO', importe: D(150000) }, { tipo: 'EDUCACION', importe: D(500000) },
      { tipo: 'INTERESES_HIPOTECARIOS', importe: D(50000) }, { tipo: 'OTRA', importe: D(10000) },
    ] }));
    const c = Object.fromEntries(r.hoja.deducciones.map((x) => [x.tipo, x.computado]));
    // Base del 5 %: 1.660.000 − (100.000 + 100.000 + 40.000 + 10.000) = 1.410.000 → 70.500; donaciones: 5 % de (1.410.000 − 70.500 − 70.500) = 63.450
    expect(c).toEqual({ CUOTAS_MEDICAS: '70500.00', GASTOS_MEDICOS: '70500.00', DONACIONES: '63450.00', ALQUILER: '100000.00', SERVICIO_DOMESTICO: '100000.00', EDUCACION: '40000.00', INTERESES_HIPOTECARIOS: '10000.00', OTRA: '0.00' });
    expect(r.hoja.avisos).toContain('Otra deducción: $ 10.000,00 informado que no es deducible en este régimen');
  });

  it('las deducciones sin tope porcentual bajan la base del 5 por ciento', () => {
    // Alquiler (100.000 computado) reduce la GN antes de los topes del 5 %: 1.660.000 − 100.000 = 1.560.000 → 5 % = 78.000
    const r = retencionGanancias(base({ deducciones: [{ tipo: 'ALQUILER', importe: D(3000000) }, { tipo: 'CUOTAS_MEDICAS', importe: D(200000) }] }));
    expect(r.hoja.deducciones.find((x) => x.tipo === 'CUOTAS_MEDICAS')!.computado).toBe('78000.00');
  });

  it('alquiler 10 % sin tope (art. 85 inc. k), aparte del 40 %', () => {
    const r = retencionGanancias(base({ deducciones: [{ tipo: 'ALQUILER', importe: D(3000000) }, { tipo: 'ALQUILER_10', importe: D(3000000) }, { tipo: 'CUOTAS_MEDICAS', importe: D(200000) }] }));
    const c = Object.fromEntries(r.hoja.deducciones.map((x) => [x.tipo, x.computado]));
    // 40 % con tope GNI = 100.000; 10 % sin tope = 300.000; base del 5 %: 1.660.000 − 400.000 = 1.260.000 → 63.000
    expect(c).toEqual({ ALQUILER: '100000.00', ALQUILER_10: '300000.00', CUOTAS_MEDICAS: '63000.00' });
    expect(r.hoja.deducciones.find((x) => x.tipo === 'ALQUILER_10')!.nombre).toBe('Alquiler de casa habitación – 10 % (art. 85 inc. k)');
  });

  it('zona patagónica: GNI, especial y cargas con el 22 % (E105)', () => {
    const sin = retencionGanancias(base({ cargas: [{ parentesco: 'CONYUGE', importe: D(100000) }] }));
    const con = retencionGanancias(base({ cargas: [{ parentesco: 'CONYUGE', importe: D(100000) }], zonaPatagonica: true }));
    expect([sin.hoja.personales.gni, sin.hoja.personales.especial, sin.hoja.personales.cargas]).toEqual(['100000.00', '400000.00', '100000.00']);
    expect([con.hoja.personales.gni, con.hoja.personales.especial, con.hoja.personales.cargas]).toEqual(['122000.00', '488000.00', '122000.00']);
    // El tope del alquiler (GNI) no cambia
    const a = retencionGanancias(base({ deducciones: [{ tipo: 'ALQUILER', importe: D(3000000) }], zonaPatagonica: true }));
    expect(a.hoja.deducciones[0].computado).toBe('100000.00');
    expect(con.hoja.avisos).toContain('Zona patagónica: ganancia no imponible, deducción especial y cargas de familia con el 22 % (art. 30)');
    expect(sin.hoja.avisos.some((x) => x.startsWith('Zona patagónica'))).toBe(false);
  });

  it('Antártida y actores: sin tope (E105)', () => {
    const r = retencionGanancias(base({ deducciones: [{ tipo: 'ANTARTIDA', importe: D(500000) }, { tipo: 'ACTORES', importe: D(70000) }] }));
    expect(r.hoja.deducciones.map((d) => [d.tipo, d.computado])).toEqual([['ANTARTIDA', '500000.00'], ['ACTORES', '70000.00']]);
  });

  it('autorretenido (RG 5683/25): descuenta el calculado y nunca genera devolución del empleador (E106)', () => {
    const r = retencionGanancias(base({ autorretenido: D(50000) }));
    expect([r.hoja.autorretenido, r.hoja.calculado, r.importe.toFixed(2)]).toEqual(['50000.00', '109000.00', '109000.00']);
    const de_mas = retencionGanancias(base({ autorretenido: D(200000), retenidoEmpresa: D(30000), retenidoAnterior: D(30000) }));
    expect([de_mas.hoja.calculado, de_mas.importe.toFixed(2)]).toEqual(['-71000.00', '0.00']);
    // Con retención de más del empleador, devuelve solo lo suyo
    const dev = retencionGanancias(base({ autorretenido: D(10000), retenidoEmpresa: D(200000), retenidoAnterior: D(200000) }));
    expect(dev.importe.toFixed(2)).toBe('-41000.00');
  });

  it('jubilado: la deducción específica reemplaza a GNI y especial si es mayor (E103)', () => {
    const conEsp = (x: number) => tablaAcumulada({ ...TABLA, deduccionEspecifica: D(x) }, { ...TABLA, deduccionEspecifica: D(x) }, 1).tabla;
    const r = retencionGanancias({ ...base({ jubilado: true }), tabla: conEsp(8000000) });
    expect([r.hoja.personales.gni, r.hoja.personales.especial, r.hoja.personales.especifica, r.hoja.sujeta]).toEqual(['0.00', '0.00', '666666.67', '993333.33']);
    // Menor que GNI + especial (500.000 al mes 1): prevalece la mayor
    const m = retencionGanancias({ ...base({ jubilado: true }), tabla: conEsp(3000000) });
    expect([m.hoja.personales.gni, m.hoja.personales.especifica]).toEqual(['100000.00', '0.00']);
    // Sin beneficio no se aplica
    expect(retencionGanancias({ ...base(), tabla: conEsp(8000000) }).hoja.personales.especifica).toBe('0.00');
    // Beneficio sin específica en la tabla: aviso
    const s0 = retencionGanancias(base({ jubilado: true }));
    expect([s0.hoja.personales.especifica, s0.hoja.avisos.includes('Beneficio de jubilado sin deducción específica en la tabla')]).toEqual(['0.00', true]);
  });

  it('devolución', () => {
    const r = retencionGanancias(base({ bruta: D(1500000), aportes: D(255000), brutaRecibo: D(1500000), retenidoAnterior: D(150000), retenidoEmpresa: D(30000) }));
    expect(r.importe.toFixed(2)).toBe('-30000.00');
    // E128: la hoja dice por qué la devolución quedó limitada
    expect(r.hoja.avisos).toContain('La devolución se limita a lo retenido por esta empresa en el año ($ 30.000,00)');
  });

  it('sin retenciones de la empresa en el año no hay devolución, y la hoja lo dice así (revisión E128)', () => {
    const r = retencionGanancias(base({ bruta: D(1500000), aportes: D(255000), brutaRecibo: D(1500000), retenidoAnterior: D(150000), retenidoEmpresa: D(0) }));
    expect(r.importe.toFixed(2)).toBe('0.00');
    expect(r.hoja.avisos).toContain('Esta empresa no retuvo Ganancias en el año: no hay devolución');
    expect(r.hoja.avisos.some((a) => a.startsWith('La devolución se limita'))).toBe(false);
  });

  it('devolución limitada por lo autorretenido: la hoja lo explica (E128)', () => {
    const de_mas = retencionGanancias(base({ autorretenido: D(200000), retenidoEmpresa: D(30000), retenidoAnterior: D(30000) }));
    expect(de_mas.hoja.avisos).toContain('Lo autorretenido por el trabajador no se devuelve: la devolución se limita a lo que retuvo el empleador');
    const sinLimite = retencionGanancias(base({ bruta: D(1500000), aportes: D(255000), brutaRecibo: D(1500000), retenidoAnterior: D(150000), retenidoEmpresa: D(150000) }));
    expect(sinLimite.importe.lt(0)).toBe(true);
    expect(sinLimite.hoja.avisos.filter((a) => a.includes('devolución'))).toEqual([]);
  });

  it('tope del 35 por ciento', () => {
    // Impuesto acumulado alto con un recibo chico: se retiene el 35 % y el resto queda para después
    const r = retencionGanancias(base({ mes: 2, bruta: D(4000000), aportes: D(340000), brutaRecibo: D(1000000) }));
    // GN 3.660.000 − personales 1.000.000 = 2.660.000; tramo 3 con límites ×2/12: 30.000 + 15 % × 2.260.000 = 369.000
    expect(r.hoja.calculado).toBe('369000.00');
    expect([r.importe.toFixed(2), r.hoja.noRetenido]).toEqual(['350000.00', '19000.00']);
  });

  it('revisión: la retención no deja el neto negativo', () => {
    // Otros descuentos dejan un neto de 100.000: aunque el 35 % permita más, se retiene como máximo el neto
    const r = retencionGanancias(base({ mes: 2, bruta: D(4000000), aportes: D(340000), brutaRecibo: D(1000000), netoRecibo: D(100000) }));
    expect([r.importe.toFixed(2), r.hoja.noRetenido]).toEqual(['100000.00', '269000.00']);
  });

  it('pagos a cuenta', () => {
    const r = retencionGanancias(base({ pagosACuenta: D(9000) }));
    expect([r.importe.toFixed(2), r.hoja.pagosACuenta]).toEqual(['150000.00', '9000.00']);
    // Más pagos a cuenta que impuesto: devolución limitada a lo retenido por la empresa (0)
    expect(retencionGanancias(base({ pagosACuenta: D(200000) })).importe.toFixed(2)).toBe('0.00');
  });
});
