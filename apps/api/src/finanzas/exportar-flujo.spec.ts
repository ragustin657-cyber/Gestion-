import { columnasFlujo, CONCEPTOS_ESCENARIO } from './exportar-flujo';

describe('exportación del flujo (E82)', () => {
  it.each([[[], 12], [['sueldos'], 13], [CONCEPTOS_ESCENARIO, 17]] as [string[], number][])('las columnas entran en el A4 apaisado (%j)', (extra, cantidad) => {
    const { columnas } = columnasFlujo(extra);
    expect(columnas.reduce((s, c) => s + c.ancho, 0)).toBeLessThanOrEqual(782);
    expect(columnas.at(-1)!.titulo).toBe('Saldo');
    expect(columnas.length).toBe(cantidad);
  });
});
