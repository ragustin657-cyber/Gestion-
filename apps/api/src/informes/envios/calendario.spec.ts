import { periodoDe, primerEnvio, proximoEnvio } from './calendario';

describe('calendario de envíos programados (E80)', () => {
  it('diaria, semanal y mensual', () => {
    expect(proximoEnvio('2026-12-13', 'DIARIA', null)).toBe('2026-12-14');
    // 14/12/2026 es lunes
    expect(proximoEnvio('2026-12-14', 'SEMANAL', 1)).toBe('2026-12-21');
    expect(proximoEnvio('2026-12-13', 'SEMANAL', 7)).toBe('2026-12-20');
    expect(proximoEnvio('2026-12-28', 'MENSUAL', 28)).toBe('2027-01-28');
    expect(proximoEnvio('2027-01-28', 'MENSUAL', 28)).toBe('2027-02-28');
    expect(proximoEnvio('2026-12-31', 'MENSUAL', 1)).toBe('2027-01-01');
  });

  it('el primer envío es hoy si hoy es día programado', () => {
    expect(primerEnvio('2026-12-14', 'SEMANAL', 1)).toBe('2026-12-14');
    expect(primerEnvio('2026-12-13', 'MENSUAL', 1)).toBe('2027-01-01');
    expect(primerEnvio('2026-12-13', 'DIARIA', null)).toBe('2026-12-13');
  });

  it('períodos relativos al día del envío', () => {
    expect(periodoDe('MES_ANTERIOR', '2027-01-01')).toEqual({ desde: '2026-12-01', hasta: '2026-12-31' });
    expect(periodoDe('MES_ANTERIOR', '2026-03-15')).toEqual({ desde: '2026-02-01', hasta: '2026-02-28' });
    // Revisión E80: días completos, hasta ayer (el envío sale apenas empieza el día)
    expect(periodoDe('MES_ACTUAL', '2026-12-13')).toEqual({ desde: '2026-12-01', hasta: '2026-12-12' });
    expect(periodoDe('MES_ACTUAL', '2026-12-01')).toEqual({ desde: '2026-11-01', hasta: '2026-11-30' });
    expect(periodoDe('ULTIMOS_7', '2026-12-13')).toEqual({ desde: '2026-12-06', hasta: '2026-12-12' });
    expect(periodoDe('ULTIMOS_30', '2026-12-13')).toEqual({ desde: '2026-11-13', hasta: '2026-12-12' });
  });
});
