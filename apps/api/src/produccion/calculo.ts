import { D, type Dec } from '../contabilidad/consultas/saldos';
/** E64: cantidad por unidad de un insumo de la fórmula (con merma, 6 decimales). */
export const porUnidad = (cantidad: Dec | string | number, mermaPct: Dec | string | number, cantidadBase: Dec | string | number) =>
  new D(cantidad).times(new D(1).plus(new D(mermaPct).div(100))).div(cantidadBase).toDecimalPlaces(6);
export const insumoEnCero = (codigo: string) => `El insumo ${codigo} da 0 por unidad: aumente su cantidad o reduzca la cantidad base`;
