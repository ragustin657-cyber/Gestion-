import { filtrarMenu, MENU, NodoMenu } from '../layout/menu';
import { RUTAS_PAGINAS } from '../paginas/rutas';
import { consumoTeorico, cuerpoFormula, cuerpoTerminar, ETIQUETA_ESTADO_ORDEN, insumosDeFormula } from './comun';

describe('producción (web, E63)', () => {
  it('arma el cuerpo de la fórmula', () => {
    expect(cuerpoFormula({ articuloId: 'p', cantidadBase: '2', costoConversion: '', cuentaConversionId: null, renglones: [{ articuloId: 'a', cantidad: '4', mermaPct: '10' }, { articuloId: '', cantidad: '1', mermaPct: '' }] })).toEqual({
      articuloId: 'p', cantidadBase: 2, costoConversion: 0, cuentaConversionId: null, renglones: [{ articuloId: 'a', cantidad: 4, mermaPct: 10 }],
    });
  });

  it('propone los insumos de la fórmula por unidad (con merma) y la cantidad planificada', () => {
    const f = { cantidadBase: '3', renglones: [{ articuloId: 'a', cantidad: '4', mermaPct: '10' }, { articuloId: 'b', cantidad: '3', mermaPct: '0' }] };
    expect(insumosDeFormula(f, 10)).toEqual([{ articuloId: 'a', cantidadPorUnidad: 1.466667, planificada: 14.6667 }, { articuloId: 'b', cantidadPorUnidad: 1, planificada: 10 }]);
  });

  it('arma el cuerpo de Terminar con cantidades reales y lotes', () => {
    expect(cuerpoTerminar({ fecha: '2026-11-06', cantidad: '4', insumos: { a: { cantidad: '8.5', lotes: { lotes: [{ loteId: 'l1', cantidad: 8.5 }] } }, b: { cantidad: '' } }, producto: { lotes: [{ codigo: 'P-1', vencimiento: '2027-06-30', cantidad: 4 }] } })).toEqual({
      fecha: '2026-11-06', cantidad: 4,
      insumos: [{ articuloId: 'a', cantidad: 8.5, lotes: [{ loteId: 'l1', cantidad: 8.5 }] }, { articuloId: 'b' }],
      lotes: [{ codigo: 'P-1', vencimiento: '2027-06-30', cantidad: 4 }],
    });
  });

  it('etiquetas de estado, menú y rutas', () => {
    expect(ETIQUETA_ESTADO_ORDEN.EN_CURSO).toBe('En curso');
    const rutas = (m: NodoMenu[]): string[] => m.flatMap((n) => [n.ruta ?? '', ...rutas(n.hijos ?? [])]);
    expect(rutas(filtrarMenu(MENU, ['stock.ver']))).toEqual(expect.arrayContaining(['/produccion/formulas', '/produccion/ordenes']));
    expect(RUTAS_PAGINAS.map((r) => r.ruta)).toEqual(expect.arrayContaining(['/produccion/formulas', '/produccion/ordenes', '/produccion/ordenes/:id']));
  });
});

describe('consumoTeorico (revisión E63)', () => {
  it('redondea a 4 decimales, como el servidor', () => {
    expect(consumoTeorico('1.466667', 3)).toBe(4.4);
    expect(consumoTeorico('2', 0)).toBe(0);
  });
});
