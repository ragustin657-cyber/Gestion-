import { tablaPlanilla } from './planilla.controller';

describe('planilla anexa: columnas del PDF (revisión E85)', () => {
  it('entran en la hoja apaisada y los importes de miles de millones no se cortan', () => {
    const cero = { origenInicio: '0.00', altas: '0.00', revaluos: '0.00', bajas: '0.00', origenCierre: '0.00', amortInicio: '0.00', amortBajas: '0.00', amortEjercicio: '0.00', amortCierre: '0.00', neto: '0.00' };
    const { columnas } = tablaPlanilla({ filas: [], totales: cero } as never);
    expect(columnas.reduce((s, c) => s + c.ancho, 0)).toBeLessThanOrEqual(782);
    // "-1.234.567.890,12" mide unos 65pt en Helvetica 8 (más 4 de margen)
    expect(Math.min(...columnas.filter((c) => c.importe).map((c) => c.ancho))).toBeGreaterThanOrEqual(68);
  });
});
