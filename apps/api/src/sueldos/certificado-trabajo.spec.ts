import { textoTiempo, tiempoServicios } from './certificado-trabajo';

const f = (s: string) => new Date(`${s}T00:00:00Z`);

describe('certificado de trabajo (E93)', () => {
  it('tiempo de servicios con el día del egreso incluido', () => {
    expect(tiempoServicios(f('2021-03-01'), f('2026-11-15'))).toEqual({ anios: 5, meses: 8, dias: 15 });
    expect(tiempoServicios(f('2025-11-16'), f('2026-11-15'))).toEqual({ anios: 1, meses: 0, dias: 0 });
    expect(tiempoServicios(f('2026-11-15'), f('2026-11-15'))).toEqual({ anios: 0, meses: 0, dias: 1 });
    expect(tiempoServicios(f('2026-01-01'), f('2026-01-31'))).toEqual({ anios: 0, meses: 1, dias: 0 });
  });

  it('a fin de mes, el mismo lapso da el mismo texto', () => {
    expect(tiempoServicios(f('2026-01-31'), f('2026-02-28'))).toEqual({ anios: 0, meses: 0, dias: 29 });
    expect(tiempoServicios(f('2026-01-30'), f('2026-02-27'))).toEqual({ anios: 0, meses: 0, dias: 29 });
    expect(tiempoServicios(f('2026-01-28'), f('2026-02-27'))).toEqual({ anios: 0, meses: 1, dias: 0 });
    expect(tiempoServicios(f('2026-03-31'), f('2026-04-30'))).toEqual({ anios: 0, meses: 1, dias: 0 });
    expect(tiempoServicios(f('2024-02-29'), f('2025-02-28'))).toEqual({ anios: 1, meses: 0, dias: 0 });
  });

  it('texto del tiempo de servicios', () => {
    expect(textoTiempo({ anios: 5, meses: 8, dias: 15 })).toBe('5 años, 8 meses y 15 días');
    expect(textoTiempo({ anios: 1, meses: 0, dias: 0 })).toBe('1 año');
    expect(textoTiempo({ anios: 0, meses: 1, dias: 1 })).toBe('1 mes y 1 día');
  });
});
