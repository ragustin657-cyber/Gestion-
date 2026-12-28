import { unAnioAntes } from './fechas';

describe('unAnioAntes', () => {
  it('29/02 pasa al 28/02 del año anterior; el resto, la misma fecha', () => {
    expect(unAnioAntes(new Date('2028-02-29T00:00:00Z')).toISOString().slice(0, 10)).toBe('2027-02-28');
    expect(unAnioAntes(new Date('2026-11-30T00:00:00Z')).toISOString().slice(0, 10)).toBe('2025-11-30');
  });
});

describe('unAnioAntes de un «desde» (E127)', () => {
  it('un «desde» 28/02 no bisiesto queda en 28/02 (no omite ese día del año anterior)', () => {
    expect(unAnioAntes(new Date('2029-02-28T00:00:00Z'), { desde: true }).toISOString().slice(0, 10)).toBe('2028-02-28');
    expect(unAnioAntes(new Date('2029-02-28T00:00:00Z')).toISOString().slice(0, 10)).toBe('2028-02-29');
    // E157: un «desde» 29/02 pasa al 01/03 (el 28/02 ya es el «hasta» del período anterior)
    expect(unAnioAntes(new Date('2028-02-29T00:00:00Z'), { desde: true }).toISOString().slice(0, 10)).toBe('2027-03-01');
  });
});
