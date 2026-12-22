import { afterEach, describe, expect, it, vi } from 'vitest';
import { hoy, hoyAnioMes } from './compras/formato';
import { adicionalesParaEnviar } from './ventas/ComisionesPages';
import { mesAnteriorAR } from './impuestos/PosicionIvaPage';

describe('pulido (134)', () => {
  afterEach(() => vi.useRealTimers());

  it('el año y el mes por defecto salen de la hora argentina, no de la del navegador', () => {
    // 31/12/2026 23:30 en Argentina = 01/01/2027 02:30 UTC
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2027-01-01T02:30:00Z'));
    expect(hoy()).toBe('2026-12-31');
    expect(hoyAnioMes()).toEqual({ anio: 2026, mes: 12 });
    expect(mesAnteriorAR()).toEqual({ anio: 2026, mes: 11 });
  });

  it('un vendedor adicional con participación 0 o con espacios pide la participación', () => {
    for (const participacion of [0, '0', '0.00', '  '])
      expect(() => adicionalesParaEnviar([{ vendedorId: 'v1', participacion }])).toThrow('Indique la participación de cada vendedor adicional');
  });
});
