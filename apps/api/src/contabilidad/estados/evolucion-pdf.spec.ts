import { tablaEvolucionPdf } from './evolucion-pdf';

const estado = (n: number) => {
  const columnas = [...Array.from({ length: n }, (_, i) => ({ clave: `c${i}`, codigo: `3.1.0${i}`, nombre: `Cuenta con nombre largo ${i}` })), { clave: 'RESULTADO', codigo: null, nombre: 'Resultado del ejercicio' }];
  const imp = (v: string) => Object.fromEntries(columnas.map((c) => [c.clave, v]));
  return {
    columnas,
    filas: [
      { concepto: 'Saldos al inicio', importes: imp('100'), total: '100' },
      { concepto: '01/03/2026 - Aporte (asiento 1)', importes: imp('120000000'), total: '1' },
      { concepto: 'Resultado del período', importes: imp('5'), total: '5' },
      { concepto: 'Saldos al cierre', importes: imp('120000105'), total: '9' },
    ],
  };
};

describe('PDF del estado de evolución del patrimonio neto (E73 revisión)', () => {
  it.each([1, 4, 6, 8, 15])('con %i cuentas de PN las columnas entran en la página y los importes tienen al menos 80 puntos', (n) => {
    const { columnas, filas } = tablaEvolucionPdf(estado(n));
    expect(columnas.reduce((t, c) => t + c.ancho, 0)).toBeLessThanOrEqual(782);
    for (const c of columnas.filter((x) => x.importe)) expect(c.ancho).toBeGreaterThanOrEqual(80);
    expect(columnas[0].ancho).toBeGreaterThanOrEqual(180);
    for (const f of filas) expect(f.length).toBe(columnas.length);
  });

  it('con muchas cuentas usa una fila por cuenta: inicio, movimientos, resultado y cierre', () => {
    const { columnas, filas } = tablaEvolucionPdf(estado(8));
    expect(columnas.map((c) => c.titulo)).toEqual(['Cuenta', 'Saldo al inicio', 'Movimientos del período', 'Resultado del período', 'Saldo al cierre']);
    expect(filas[0]).toEqual(['3.1.00 Cuenta con nombre largo 0', '100', '120000000', '5', '120000105']);
    expect(filas[filas.length - 1][0]).toBe('Total');
  });
});
