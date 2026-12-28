import { periodoAnioAntes, unAnioAntes } from './fechas';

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

describe('periodoAnioAntes (revisión E157)', () => {
  const d = (s: string) => new Date(`${s}T00:00:00Z`);
  const f = (x: { desde: Date; hasta: Date }) => [x.desde.toISOString().slice(0, 10), x.hasta.toISOString().slice(0, 10)];
  it('un período de un solo día 29/02 no queda invertido: se compara con el 28/02', () => {
    expect(f(periodoAnioAntes(d('2028-02-29'), d('2028-02-29')))).toEqual(['2027-02-28', '2027-02-28']);
  });
  it('el resto de los períodos queda igual', () => {
    expect(f(periodoAnioAntes(d('2028-02-29'), d('2028-03-31')))).toEqual(['2027-03-01', '2027-03-31']);
    expect(f(periodoAnioAntes(d('2026-01-01'), d('2026-12-31')))).toEqual(['2025-01-01', '2025-12-31']);
  });
});
