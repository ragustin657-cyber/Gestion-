import { Prisma } from '@prisma/client';
import { liquidarQuincena, diasHabiles, diasVacacionesCorresponden, aniosIndemnizables, antiguedadAnios, antiguedadDetalle, calcularContribuciones, DatosFinal, liquidarFinal, remuneracionMesCompleto, ConceptoCalc, ContribucionCalc, diasTrabajados, EmpleadoCalc, liquidarMes, liquidarSac, validarConcepto } from './calculo';

const D = (n: number) => new Prisma.Decimal(n);
const f = (s: string) => new Date(`${s}T00:00:00Z`);
let n = 0;
const c = (codigo: string, nombre: string, clase: ConceptoCalc['clase'], tipo: ConceptoCalc['tipo'], parametros: Record<string, unknown> = {}, soloAfiliados = false): ConceptoCalc =>
  ({ id: `c${codigo}`, codigo, nombre, clase, tipo, parametros, orden: Number(codigo) + ++n * 0, soloAfiliados });

/** Conceptos precargados de Comercio (spec §4). */
export const COMERCIO: ConceptoCalc[] = [
  c('100', 'Sueldo básico', 'REMUNERATIVO', 'BASICO'),
  c('110', 'Antigüedad', 'REMUNERATIVO', 'ANTIGUEDAD', { pctPorAnio: 1 }),
  c('120', 'Presentismo', 'REMUNERATIVO', 'PORCENTAJE', { pct: 8.33, base: 'BASICO_MAS_ANTIGUEDAD', pierdeConAusencia: true }),
  c('130', 'Horas extra 50 %', 'REMUNERATIVO', 'HORAS_EXTRA', { recargoPct: 50 }),
  c('131', 'Horas extra 100 %', 'REMUNERATIVO', 'HORAS_EXTRA', { recargoPct: 100 }),
  c('140', 'Ausencias injustificadas', 'REMUNERATIVO', 'AUSENCIA'),
  c('500', 'Jubilación', 'DESCUENTO', 'DESCUENTO_LEY', { pct: 11, base: 'REMUNERATIVO' }),
  c('510', 'Ley 19.032', 'DESCUENTO', 'DESCUENTO_LEY', { pct: 3, base: 'REMUNERATIVO' }),
  c('520', 'Obra social', 'DESCUENTO', 'DESCUENTO_LEY', { pct: 3, base: 'REMUNERATIVO_MAS_NO_REMUNERATIVO' }),
  c('530', 'FAECYS', 'DESCUENTO', 'DESCUENTO_LEY', { pct: 0.5, base: 'REMUNERATIVO_MAS_NO_REMUNERATIVO' }),
  c('540', 'Sindicato', 'DESCUENTO', 'DESCUENTO_LEY', { pct: 2, base: 'REMUNERATIVO_MAS_NO_REMUNERATIVO' }, true),
];
const empleado = (o: Partial<EmpleadoCalc> = {}): EmpleadoCalc => ({ fechaIngreso: f('2021-03-01'), fechaEgreso: null, afiliadoSindicato: true, basicoMensual: D(1000000), horasMensuales: 200, ...o });
const mapa = (r: ReturnType<typeof liquidarMes>) => Object.fromEntries(r.renglones.map((x) => [x.codigo, x.importe.toFixed(2)]));

describe('cálculo de sueldos', () => {
  it('ejemplo del spec', () => {
    const r = liquidarMes(empleado(), COMERCIO, [{ tipo: 'HORAS_EXTRA_50', cantidad: D(4) }], 2026, 11);
    expect(mapa(r)).toEqual({ '100': '1000000.00', '110': '50000.00', '120': '87465.00', '130': '31500.00', '500': '128586.15', '510': '35068.95', '520': '35068.95', '530': '5844.83', '540': '23379.30' });
    expect([r.totalRemunerativo.toFixed(2), r.totalDescuentos.toFixed(2), r.neto.toFixed(2)]).toEqual(['1168965.00', '227948.18', '941016.82']);
    expect([r.diasTrabajados, r.antiguedadAnios]).toEqual([30, 5]);
  });

  it('dos importes del mismo concepto fijo se suman (comisiones y manual, E24)', () => {
    const comisiones = c('210', 'Comisiones', 'NO_REMUNERATIVO', 'FIJO');
    const r = liquidarMes(empleado(), [...COMERCIO, comisiones], [{ tipo: 'IMPORTE', conceptoId: 'c210', importe: D(30) }, { tipo: 'IMPORTE', conceptoId: 'c210', importe: D(100) }], 2026, 11);
    expect(mapa(r)['210']).toBe('130.00');
  });

  it('ausencia injustificada', () => {
    const r = liquidarMes(empleado(), COMERCIO, [{ tipo: 'HORAS_EXTRA_50', cantidad: D(4) }, { tipo: 'AUSENCIA_INJUSTIFICADA', cantidad: D(1) }], 2026, 11);
    expect(mapa(r)['140']).toBe('-35000.00');
    expect(mapa(r)['120']).toBeUndefined();
    expect(r.totalRemunerativo.toFixed(2)).toBe('1046500.00');
  });

  it('no afiliado', () => {
    expect(mapa(liquidarMes(empleado({ afiliadoSindicato: false }), COMERCIO, [], 2026, 11))['540']).toBeUndefined();
  });

  it('ingreso a mitad de mes', () => {
    const r = liquidarMes(empleado({ fechaIngreso: f('2026-11-16') }), COMERCIO, [{ tipo: 'HORAS_EXTRA_50', cantidad: D(2) }], 2026, 11);
    expect(r.diasTrabajados).toBe(15);
    const m = mapa(r);
    expect([m['100'], m['110'], m['120'], m['130']]).toEqual(['500000.00', undefined, '41650.00', '15000.00']);
  });

  it('antigüedad en el aniversario', () => {
    expect(antiguedadAnios(f('2021-11-30'), f('2026-11-30'))).toBe(5);
    expect(antiguedadAnios(f('2021-12-01'), f('2026-11-30'))).toBe(4);
    expect(diasTrabajados(f('2020-01-01'), f('2026-11-10'), 2026, 11)).toBe(10);
    expect(diasTrabajados(f('2026-02-01'), null, 2026, 2)).toBe(30);
  });

  it('base remunerativo + no remunerativo', () => {
    const conceptos = [...COMERCIO, c('300', 'Suma no remunerativa', 'NO_REMUNERATIVO', 'FIJO', { importe: 100000 })];
    const m = mapa(liquidarMes(empleado(), conceptos, [], 2026, 11));
    // remunerativo 1.137.465: jubilación sin cambio; obra social sobre 1.237.465
    expect([m['300'], m['500'], m['520']]).toEqual(['100000.00', '125121.15', '37123.95']);
  });

  it('SAC', () => {
    expect(liquidarSac(empleado(), COMERCIO, D(1168965), 2026, 2).renglones[0]).toMatchObject({ codigo: '200' });
    expect(liquidarSac(empleado(), COMERCIO, D(1168965), 2026, 2).renglones[0].importe.toFixed(2)).toBe('584482.50');
    expect(liquidarSac(empleado({ fechaIngreso: f('2026-10-01') }), COMERCIO, D(1168965), 2026, 2).renglones[0].importe.toFixed(2)).toBe('292241.25');
  });

  describe('contribuciones', () => {
    const k = (codigo: string, destino: ContribucionCalc['destino'], alicuota: number, importeFijo: number, aplicaDetraccion: boolean): ContribucionCalc =>
      ({ codigo, nombre: codigo, destino, alicuota: D(alicuota), importeFijo: D(importeFijo), aplicaDetraccion, cuentaContableId: 'cta' });
    const PRECARGA = [k('SIPA', 'SEGURIDAD_SOCIAL', 10.77, 0, true), k('PAMI', 'SEGURIDAD_SOCIAL', 1.59, 0, true), k('FNE', 'SEGURIDAD_SOCIAL', 0.94, 0, true), k('AAFF', 'SEGURIDAD_SOCIAL', 4.7, 0, true),
      k('OS', 'OBRA_SOCIAL', 6, 0, false), k('ART', 'ART', 2.5, 1500, false), k('SCVO', 'SEGURO_VIDA', 0, 1000, false)];
    const m = (r: ReturnType<typeof calcularContribuciones>) => Object.fromEntries(r.map((x) => [x.codigo, x.importe.toFixed(2)]));
    const det = new Prisma.Decimal('7003.68');

    it('contribuciones del ejemplo', () => {
      const r = calcularContribuciones(new Prisma.Decimal('1168965.00'), 30, 'MENSUAL', PRECARGA, det);
      expect(m(r)).toEqual({ SIPA: '125143.23', PAMI: '18475.18', FNE: '10922.44', AAFF: '54612.18', OS: '70137.90', ART: '30724.13', SCVO: '1000.00' });
      expect(r.reduce((s, x) => s.plus(x.importe), D(0)).toFixed(2)).toBe('311015.06');
      expect(r[0].base.toFixed(2)).toBe('1161961.32');
    });

    it('mes parcial y SAC', () => {
      const p = calcularContribuciones(new Prisma.Decimal('500000.00'), 15, 'MENSUAL', PRECARGA, det);
      expect(p[0].base.toFixed(2)).toBe('496498.16');
      expect(m(p).ART).toBe('14000.00');
      expect(m(p).SCVO).toBe('1000.00');
      const s = calcularContribuciones(new Prisma.Decimal('584482.50'), 184, 'SAC', PRECARGA, det);
      expect(s[0].base.toFixed(2)).toBe('580980.66');
      expect(m(s).SCVO).toBeUndefined();
      expect(m(s).ART).toBe('14612.06');
    });

    it('sin días y detracción mayor que la base', () => {
      expect(calcularContribuciones(new Prisma.Decimal('1000.00'), 0, 'MENSUAL', PRECARGA, det)).toEqual([]);
      const r = calcularContribuciones(new Prisma.Decimal('5000.00'), 30, 'MENSUAL', PRECARGA, det);
      expect(m(r).SIPA).toBeUndefined();
      expect(m(r).OS).toBe('300.00');
      expect(r.every((x) => x.base.gte(0))).toBe(true);
    });

    it('tope BASE_MAXIMA', () => {
      const conTope = COMERCIO.map((x) => (x.codigo === '500' ? { ...x, parametros: { pct: 11, tope: 'BASE_MAXIMA' } } : x));
      const r = liquidarMes(empleado(), conTope, [{ tipo: 'HORAS_EXTRA_50', cantidad: D(4) }], 2026, 11, D(1000000));
      expect(mapa(r)['500']).toBe('110000.00');
      expect(mapa(liquidarMes(empleado(), conTope, [{ tipo: 'HORAS_EXTRA_50', cantidad: D(4) }], 2026, 11, null))['500']).toBe('128586.15');
      const s = liquidarSac(empleado(), conTope, D(1168965), 2026, 2, D(1000000));
      expect(s.renglones.find((x) => x.codigo === '500')!.importe.toFixed(2)).toBe('55000.00');
      expect(validarConcepto('DESCUENTO_LEY', 'DESCUENTO', { pct: 11, tope: 'BASE_MAXIMA' })).toBeNull();
      expect(validarConcepto('DESCUENTO_LEY', 'DESCUENTO', { pct: 11, tope: 'OTRO' })).toBe('Parámetro tope inválido');
      // E169: descuenta es verdadero o falso; cualquier otro valor se leía distinto en el cálculo y en el código ARCA
      expect(validarConcepto('VACACIONES', 'REMUNERATIVO', { divisor: 30, descuenta: true })).toBeNull();
      expect(validarConcepto('VACACIONES', 'REMUNERATIVO', { divisor: 30 })).toBeNull();
      expect(validarConcepto('VACACIONES', 'REMUNERATIVO', { divisor: 30, descuenta: 'si' })).toBe('Parámetro descuenta: debe ser verdadero o falso');
      expect(validarConcepto('VACACIONES', 'REMUNERATIVO', { divisor: 30, descuenta: null })).toBeNull(); // E170: null vale como no
    });
  });

  describe('liquidación final', () => {
    const egreso = f('2026-11-15');
    const d = (o: Partial<DatosFinal> = {}): DatosFinal => ({ causa: 'DESPIDO_SIN_CAUSA', fechaEgreso: egreso, preavisoOtorgado: false, mejorRemuneracion: D(1137465), mejorRemuneracionSemestre: D(1137465), topeIndemnizatorio: null, baseMaxima: null, gratificacion: D(0), ...o });
    const fin = (o: Partial<DatosFinal> = {}, emp: Partial<EmpleadoCalc> = {}) => { const x = d(o); return liquidarFinal(empleado({ fechaEgreso: x.fechaEgreso, ...emp }), COMERCIO, [], x); };

    it('final del ejemplo', () => {
      expect(remuneracionMesCompleto(empleado(), COMERCIO, 2026, 11).toFixed(2)).toBe('1137465.00');
      const r = fin();
      expect(mapa(r)).toEqual({ '100': '500000.00', '110': '25000.00', '120': '43732.50', '200': '426549.38', '300': '6824790.00', '310': '2274930.00', '311': '189577.50', '320': '568732.50', '321': '47394.38',
        '330': '835055.13', '331': '69587.93', '500': '109481.01', '510': '29858.46', '520': '29858.46', '530': '4976.41', '540': '19905.64' });
      expect([r.totalRemunerativo.toFixed(2), r.totalNoRemunerativo.toFixed(2), r.totalDescuentos.toFixed(2), r.neto.toFixed(2), r.diasTrabajados]).toEqual(['995281.88', '10810067.44', '194079.98', '11611269.34', 15]);
      expect(r.renglones.find((x) => x.codigo === '300')!.clase).toBe('NO_REMUNERATIVO');
      expect(r.renglones.find((x) => x.codigo === '200')!.clase).toBe('REMUNERATIVO');
    });

    it('fallecimiento: 50 % de la indemnización del 245, sin preaviso ni integración (E91)', () => {
      const m = mapa(fin({ causa: 'FALLECIMIENTO' }));
      expect(m['300']).toBe('3412395.00');
      expect(['310', '311', '320', '321'].filter((k) => m[k])).toEqual([]);
      expect(fin({ causa: 'FALLECIMIENTO' }).renglones.find((x) => x.codigo === '300')!.nombre).toBe('Indemnización por fallecimiento (art. 248)');
      // Con tope: la mitad de la base topeada (o del piso de Vizzoti)
      expect(mapa(fin({ causa: 'FALLECIMIENTO', topeIndemnizatorio: D(500000) }))['300']).toBe((Math.round(1137465 * 0.67 * 6 / 2 * 100) / 100).toFixed(2));
    });

    it('jubilación: sin indemnización ni preaviso (E91)', () => {
      const m = mapa(fin({ causa: 'JUBILACION' }));
      expect(['300', '310', '320'].filter((k) => m[k])).toEqual([]);
      expect(m['330']).toBe('835055.13');
    });

    it('renuncia con descuento por falta de preaviso: 15 días, nunca más que el neto (E91)', () => {
      const sin = fin({ causa: 'RENUNCIA' });
      const con = fin({ causa: 'RENUNCIA', descontarPreaviso: true });
      const r = con.renglones.find((x) => x.codigo === '350')!;
      expect([r.nombre, r.clase, r.importe.toFixed(2), r.cantidad!.toString()]).toEqual(['Descuento por falta de preaviso', 'DESCUENTO', '568732.50', '15']);
      expect(con.neto.toFixed(2)).toBe(sin.neto.minus(568732.5).toFixed(2));
      expect(con.totalDescuentos.toFixed(2)).toBe(sin.totalDescuentos.plus(568732.5).toFixed(2));
      expect(fin({ causa: 'DESPIDO_CON_CAUSA', descontarPreaviso: true }).renglones.some((x) => x.codigo === '350')).toBe(false);
      const chico = fin({ causa: 'RENUNCIA', descontarPreaviso: true, mejorRemuneracion: D(100000000) }, {});
      expect(chico.neto.gte(0)).toBe(true);
    });

    it('el descuento por falta de preaviso no toma las asignaciones familiares (revisión E91)', () => {
      const asig: ConceptoCalc = { id: 'asig', codigo: '700', nombre: 'Asignación', clase: 'NO_REMUNERATIVO', tipo: 'FIJO', parametros: { importe: 3000000 }, orden: 700, soloAfiliados: false, asignacion: true };
      const x = d({ causa: 'RENUNCIA', descontarPreaviso: true, fechaEgreso: f('2026-01-10'), mejorRemuneracion: D(100000000) });
      const r = liquidarFinal(empleado({ fechaEgreso: x.fechaEgreso }), [...COMERCIO, asig], [], x);
      expect(r.neto.toFixed(2)).toBe('3000000.00');
    });

    it('indemnizaciones agravadas y otros importes (E92)', () => {
      const r = fin({ agravantes: [{ tipo: 'MATERNIDAD_MATRIMONIO' }, { tipo: 'OTRO', descripcion: 'Acuerdo homologado', importe: 1000 }, { tipo: 'OTRO', descripcion: 'Multa art. 80', importe: 2500.5 }] });
      const g = r.renglones.filter((x) => Number(x.codigo) >= 360 && Number(x.codigo) < 370).map((x) => [x.codigo, x.nombre, x.clase, x.importe.toFixed(2)]);
      expect(g).toEqual([
        ['360', 'Indemnización agravada (art. 182)', 'NO_REMUNERATIVO', (1137465 * 13).toFixed(2)],
        ['362', 'Acuerdo homologado', 'NO_REMUNERATIVO', '1000.00'],
        ['362', 'Multa art. 80', 'NO_REMUNERATIVO', '2500.50'],
      ]);
      const base = fin();
      expect(r.totalNoRemunerativo.minus(base.totalNoRemunerativo).toFixed(2)).toBe((1137465 * 13 + 3500.5).toFixed(2));
      expect(r.totalDescuentos.toFixed(2)).toBe(base.totalDescuentos.toFixed(2));
      // Discriminatorio: porcentaje de la indemnización del 300 (con tope aplicado)
      const d75 = fin({ topeIndemnizatorio: D(500000), agravantes: [{ tipo: 'DISCRIMINATORIO', porcentaje: 75 }] });
      const i300 = d75.renglones.find((x) => x.codigo === '300')!.importe;
      expect(d75.renglones.find((x) => x.codigo === '361')).toMatchObject({ nombre: 'Agravamiento por despido discriminatorio (art. 245 bis)' });
      expect(d75.renglones.find((x) => x.codigo === '361')!.importe.toFixed(2)).toBe(i300.times(0.75).toDecimalPlaces(2).toFixed(2));
      // Sin despido sin causa solo cuentan los OTRO
      expect(fin({ causa: 'RENUNCIA', agravantes: [{ tipo: 'MATERNIDAD_MATRIMONIO' }, { tipo: 'OTRO', descripcion: 'X', importe: 10 }] }).renglones.filter((x) => Number(x.codigo) >= 360 && Number(x.codigo) < 370).map((x) => x.codigo)).toEqual(['362']);
    });

    it('tope y Vizzoti', () => {
      expect(mapa(fin({ topeIndemnizatorio: D(900000) }))['300']).toBe('5400000.00');
      expect(mapa(fin({ topeIndemnizatorio: D(500000) }))['300']).toBe('4572609.30');
    });

    it('renuncia y despido con causa', () => {
      for (const causa of ['RENUNCIA', 'DESPIDO_CON_CAUSA'] as const) {
        const r = fin({ causa });
        for (const c of ['300', '310', '311', '320', '321']) expect(mapa(r)[c]).toBeUndefined();
        expect(r.neto.toFixed(2)).toBe('1705844.96');
      }
    });

    it('mutuo acuerdo con gratificación', () => {
      const r = fin({ causa: 'MUTUO_ACUERDO', gratificacion: D(1000000) });
      expect(mapa(r)['340']).toBe('1000000.00');
      expect(r.renglones.find((x) => x.codigo === '340')!.clase).toBe('NO_REMUNERATIVO');
      expect(r.totalDescuentos.toFixed(2)).toBe('194079.98');
      expect(mapa(r)['300']).toBeUndefined();
    });

    it('despido con preaviso otorgado', () => {
      const m = mapa(fin({ preavisoOtorgado: true }));
      for (const c of ['310', '311', '320', '321']) expect(m[c]).toBeUndefined();
      expect(m['300']).toBe('6824790.00');
    });

    it('bordes', () => {
      expect(mapa(fin({ fechaEgreso: f('2026-11-30') }))['320']).toBeUndefined();
      const corto = fin({}, { fechaIngreso: f('2026-09-01') });
      expect(aniosIndemnizables(f('2026-09-01'), egreso)).toBe(1);
      expect(antiguedadDetalle(f('2026-09-01'), egreso)).toEqual({ anios: 0, meses: 2, dias: 14 });
      expect(mapa(corto)['310']).toBe('568732.50');
      expect(mapa(corto)['330']).toBe((1137465 / 25 * 14 * 76 / 365).toFixed(2));
      const mismoDia = fin({}, { fechaIngreso: egreso });
      expect(mismoDia.diasTrabajados).toBe(1);
      expect(aniosIndemnizables(egreso, egreso)).toBe(1);
      expect(mapa(mismoDia)['300']).toBe('1137465.00');
    });

    it('fracción de 3 meses', () => {
      expect(aniosIndemnizables(f('2021-03-01'), f('2026-06-01'))).toBe(5);
      expect(aniosIndemnizables(f('2021-03-01'), f('2026-06-02'))).toBe(6);
      expect(antiguedadDetalle(f('2021-03-01'), egreso)).toEqual({ anios: 5, meses: 8, dias: 14 });
    });
  });

  describe('vacaciones', () => {
    const VAC = [...COMERCIO, c('150', 'Vacaciones', 'REMUNERATIVO', 'VACACIONES', { divisor: 25 }), c('151', 'Descuento días de vacaciones', 'REMUNERATIVO', 'VACACIONES', { divisor: 30, descuenta: true })];

    it('vacaciones en la mensual', () => {
      const r = liquidarMes(empleado(), VAC, [], 2026, 11, null, [{ periodoId: 'p1', dias: 14 }]);
      const m = mapa(r);
      expect([m['150'], m['151'], m['120']]).toEqual(['588000.00', '-490000.00', '87465.00']);
      expect([r.totalRemunerativo.toFixed(2), r.totalDescuentos.toFixed(2), r.neto.toFixed(2)]).toEqual(['1235465.00', '240915.68', '994549.32']);
      expect(r.renglones.find((x) => x.codigo === '150')!.vacacionPeriodoId).toBe('p1');
    });

    it('dos períodos en el mes', () => {
      const r = liquidarMes(empleado(), VAC, [], 2026, 11, null, [{ periodoId: 'a', dias: 5 }, { periodoId: 'b', dias: 9 }]);
      expect(r.renglones.filter((x) => x.codigo === '150').map((x) => x.importe.toFixed(2))).toEqual(['210000.00', '378000.00']);
      expect(r.renglones.filter((x) => x.codigo === '151')).toHaveLength(2);
    });

    it('sin conceptos de vacaciones no liquida', () => {
      const r = liquidarMes(empleado(), COMERCIO, [], 2026, 11, null, [{ periodoId: 'p1', dias: 14 }]);
      expect(r.renglones.some((x) => x.codigo === '150' || x.codigo === '151')).toBe(false);
    });

    it('días que corresponden', () => {
      expect(diasVacacionesCorresponden(f('2021-03-01'), null, 2025)).toBe(14);
      expect(diasVacacionesCorresponden(f('2021-03-01'), null, 2026)).toBe(21);
      expect(diasVacacionesCorresponden(f('2016-01-01'), null, 2026)).toBe(28);
      expect(diasVacacionesCorresponden(f('2000-01-01'), null, 2026)).toBe(35);
      expect(diasVacacionesCorresponden(f('2026-09-01'), null, 2026)).toBe(6);
      expect(diasVacacionesCorresponden(f('2027-01-10'), null, 2026)).toBe(0);
      expect(diasVacacionesCorresponden(f('2021-03-01'), f('2026-03-31'), 2026)).toBe(4);
    });

    it('final con vacaciones tomadas', () => {
      const x = { causa: 'DESPIDO_SIN_CAUSA' as const, fechaEgreso: f('2026-11-15'), preavisoOtorgado: false, mejorRemuneracion: D(1137465), mejorRemuneracionSemestre: D(1137465), topeIndemnizatorio: null, baseMaxima: null, gratificacion: D(0) };
      const fin = (o: Record<string, unknown>) => mapa(liquidarFinal(empleado({ fechaEgreso: x.fechaEgreso }), COMERCIO, [], { ...x, ...o }));
      expect([fin({ diasVacacionesTomadosAnio: 14 })['330'], fin({ diasVacacionesTomadosAnio: 14 })['331']]).toEqual(['198074.73', '16506.23']);
      expect(fin({})['330']).toBe('835055.13');
      const esperado = new Prisma.Decimal(1137465).div(25).times(new Prisma.Decimal(21).times(319).div(365).plus(10)).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP).toFixed(2);
      expect(fin({ diasVacacionesPendientesAnteriores: 10 })['330']).toBe(esperado);
    });

    it('validar concepto de vacaciones', () => {
      expect(validarConcepto('VACACIONES', 'REMUNERATIVO', { divisor: 25 })).toBeNull();
      expect(validarConcepto('VACACIONES', 'DESCUENTO', { divisor: 25 })).toBe('El cálculo Vacaciones no admite la clase Descuento');
    });
  });

  it('ingreso un 29/02', () => {
    expect(antiguedadDetalle(f('2024-02-29'), f('2025-03-01'))).toEqual({ anios: 1, meses: 0, dias: 0 });
    expect(aniosIndemnizables(f('2024-02-29'), f('2025-06-01'))).toBe(1);
  });

  describe('vacaciones en días hábiles y adicionales por convenio (E94)', () => {
    it('días hábiles sin fines de semana ni feriados', () => {
      expect(diasHabiles(f('2026-12-07'), f('2026-12-13'), new Set(['2026-12-08']))).toBe(4);
      expect(diasHabiles(f('2026-12-12'), f('2026-12-13'), new Set())).toBe(0);
      expect(diasHabiles(f('2026-12-01'), f('2026-12-31'), new Set(['2026-12-08', '2026-12-25']))).toBe(21);
    });
    it('los adicionales se suman a la escala, no al proporcional de 1 cada 20', () => {
      expect(diasVacacionesCorresponden(f('2021-03-01'), null, 2026, 3)).toBe(24);
      expect(diasVacacionesCorresponden(f('2026-09-01'), null, 2026, 3)).toBe(6);
    });
    it('la final suma los adicionales a las vacaciones no gozadas', () => {
      const x: DatosFinal = { causa: 'RENUNCIA', fechaEgreso: f('2026-11-15'), preavisoOtorgado: false, mejorRemuneracion: D(1137465), mejorRemuneracionSemestre: D(1137465), topeIndemnizatorio: null, baseMaxima: null, gratificacion: D(0) };
      const dias = (o: Partial<DatosFinal>) => Number(liquidarFinal(empleado({ fechaEgreso: x.fechaEgreso }), COMERCIO, [], { ...x, ...o }).renglones.find((r) => r.codigo === '330')!.cantidad);
      // 21 días por año → 24: proporcional de 319 días del año
      expect(dias({})).toBe(18.35);
      expect(dias({ diasVacacionesAdicionales: 3 })).toBe(20.98);
      // Con menos de 183 días trabajados en el año no se suman los adicionales
      const marzo = (o: Partial<DatosFinal>) => Number(liquidarFinal(empleado({ fechaEgreso: f('2026-03-31') }), COMERCIO, [], { ...x, fechaEgreso: f('2026-03-31'), ...o }).renglones.find((r) => r.codigo === '330')!.cantidad);
      expect(marzo({ diasVacacionesAdicionales: 3 })).toBe(marzo({}));
    });
  });
  describe('licencias sin goce (E95)', () => {
    it('la mensual resta los días sin goce del básico, sin bajar de cero', () => {
      const r = liquidarMes(empleado({ diasSinGoce: 10 }), COMERCIO, [], 2026, 11);
      expect(r.diasTrabajados).toBe(20);
      expect(r.renglones.find((x) => x.codigo === '100')!.importe.toFixed(2)).toBe(liquidarMes(empleado(), COMERCIO, [], 2026, 11).renglones.find((x) => x.codigo === '100')!.importe.times(20).div(30).toFixed(2));
      expect(liquidarMes(empleado({ diasSinGoce: 40 }), COMERCIO, [], 2026, 11).diasTrabajados).toBe(0);
    });
    it('febrero completo sin goce no paga días; un día trabajado en un mes de 31 paga uno', () => {
      expect(liquidarMes(empleado({ diasSinGoce: 28 }), COMERCIO, [], 2026, 2).diasTrabajados).toBe(0);
      expect(liquidarMes(empleado({ diasSinGoce: 30 }), COMERCIO, [], 2026, 3).diasTrabajados).toBe(1);
      expect(liquidarMes(empleado({ diasSinGoce: 14 }), COMERCIO, [], 2026, 2).diasTrabajados).toBe(16);
    });
    it('el SAC resta los días sin goce del semestre', () => {
      const s = liquidarSac(empleado({ diasSinGoce: 18 }), COMERCIO, D(1168965), 2026, 2);
      expect(s.diasTrabajados).toBe(166);
      expect(s.renglones[0].importe.toFixed(2)).toBe(D(1168965).div(2).times(166).div(184).toFixed(2));
    });
    it('la remuneración del mes completo no considera los días sin goce', () => {
      expect(remuneracionMesCompleto(empleado({ diasSinGoce: 10 }), COMERCIO, 2026, 11).toFixed(2)).toBe(remuneracionMesCompleto(empleado(), COMERCIO, 2026, 11).toFixed(2));
    });
  });
  describe('jornalizados por día u hora (E97)', () => {
    const VAC = [c('150', 'Vacaciones', 'REMUNERATIVO', 'VACACIONES', { divisor: 25 }), c('151', 'Descuento días de vacaciones', 'REMUNERATIVO', 'VACACIONES', { divisor: 30, descuenta: true })];
    const jornal = (o: Partial<EmpleadoCalc> = {}) => empleado({ remuneracion: 'DIARIA', basicoMensual: D(10000), ...o });
    it('por día: básico = jornal × días cargados; antigüedad sobre ese básico; horas extra con el mensual equivalente', () => {
      const r = liquidarMes(jornal(), COMERCIO, [{ tipo: 'DIAS_TRABAJADOS', cantidad: D(20) }, { tipo: 'HORAS_EXTRA_50', cantidad: D(4) }], 2026, 11);
      expect(mapa(r)).toMatchObject({ '100': '200000.00', '110': '10000.00', '120': '17493.00', '130': '7875.00' });
      expect(r.renglones.find((x) => x.codigo === '100')!.cantidad!.toNumber()).toBe(20);
      expect(r.diasTrabajados).toBe(30);
    });
    it('por día: la ausencia no descuenta (el día no trabajado no se carga) pero hace perder el presentismo', () => {
      const m = mapa(liquidarMes(jornal(), COMERCIO, [{ tipo: 'DIAS_TRABAJADOS', cantidad: D(20) }, { tipo: 'AUSENCIA_INJUSTIFICADA', cantidad: D(1) }], 2026, 11));
      expect(m['140']).toBeUndefined();
      expect(m['120']).toBeUndefined();
      expect(m['100']).toBe('200000.00');
    });
    it('por hora: básico = valor hora × horas cargadas', () => {
      const r = liquidarMes(empleado({ remuneracion: 'HORARIA', basicoMensual: D(1500) }), COMERCIO, [{ tipo: 'HORAS_TRABAJADAS', cantidad: D(160) }, { tipo: 'HORAS_EXTRA_100', cantidad: D(2) }], 2026, 11);
      // valor hora con antigüedad: 1500 × 1,05 = 1575; extra 100 %: 1575 × 2 × 2
      expect(mapa(r)).toMatchObject({ '100': '240000.00', '110': '12000.00', '131': '6300.00' });
    });
    it('sin días u horas cargados el básico es cero; las novedades del otro tipo se ignoran', () => {
      expect(mapa(liquidarMes(jornal(), COMERCIO, [], 2026, 11))['100']).toBeUndefined();
      expect(mapa(liquidarMes(jornal(), COMERCIO, [{ tipo: 'HORAS_TRABAJADAS', cantidad: D(100) }], 2026, 11))['100']).toBeUndefined();
      expect(mapa(liquidarMes(empleado(), COMERCIO, [{ tipo: 'DIAS_TRABAJADOS', cantidad: D(10) }], 2026, 11))['100']).toBe('1000000.00');
    });
    it('vacaciones: jornal con antigüedad × días, sin descuento de días', () => {
      const m = mapa(liquidarMes(jornal(), [...COMERCIO, ...VAC], [{ tipo: 'DIAS_TRABAJADOS', cantidad: D(15) }], 2026, 11, null, [{ periodoId: 'p1', dias: 10 }]));
      expect(m['150']).toBe('105000.00');
      expect(m['151']).toBeUndefined();
    });
    it('remuneración del mes completo: mensual equivalente (25 jornales u horas mensuales)', () => {
      const eq = remuneracionMesCompleto(empleado({ basicoMensual: D(250000) }), COMERCIO, 2026, 11).toFixed(2);
      expect(remuneracionMesCompleto(jornal(), COMERCIO, 2026, 11).toFixed(2)).toBe(eq);
      expect(remuneracionMesCompleto(empleado({ remuneracion: 'HORARIA', basicoMensual: D(1250) }), COMERCIO, 2026, 11).toFixed(2)).toBe(eq);
    });
  });
  describe('primera quincena (E98)', () => {
    it('mensualizado: la mitad del básico y la antigüedad, con aportes estimados; sin presentismo ni horas extra', () => {
      const r = liquidarQuincena(empleado(), COMERCIO, [{ tipo: 'HORAS_EXTRA_50', cantidad: D(4) }], 2026, 11, 15);
      expect(mapa(r)).toEqual({ '100': '500000.00', '110': '25000.00', '500': '57750.00', '510': '15750.00', '520': '15750.00', '530': '2625.00', '540': '10500.00' });
      expect([r.totalRemunerativo.toFixed(2), r.neto.toFixed(2), r.diasTrabajados]).toEqual(['525000.00', '422625.00', 15]);
    });
    it('mensualizado con menos días: proporcional', () => {
      expect(mapa(liquidarQuincena(empleado(), COMERCIO, [], 2026, 11, 6))['100']).toBe('200000.00');
    });
    it('jornalizado: valor × días u horas cargados en la quincena', () => {
      const r = liquidarQuincena(empleado({ remuneracion: 'DIARIA', basicoMensual: D(10000) }), COMERCIO, [{ tipo: 'DIAS_TRABAJADOS', cantidad: D(8) }, { tipo: 'AUSENCIA_INJUSTIFICADA', cantidad: D(1) }], 2026, 11, 15);
      expect(mapa(r)).toMatchObject({ '100': '80000.00', '110': '4000.00' });
      expect(r.diasTrabajados).toBe(15);
      expect(mapa(liquidarQuincena(empleado({ remuneracion: 'HORARIA', basicoMensual: D(1000) }), COMERCIO, [{ tipo: 'HORAS_TRABAJADAS', cantidad: D(40) }], 2026, 11, 15))['100']).toBe('40000.00');
    });
  });
});
