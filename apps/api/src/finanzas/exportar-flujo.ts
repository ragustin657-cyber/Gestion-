import type { Columna } from '../contabilidad/consultas/exportar';

const ING: [string, string][] = [['cheques', 'Cheques'], ['transferencias', 'Transferencias'], ['cobranzas', 'Cobranzas'], ['vencidoACobrar', 'Vencido a cobrar'], ['otrosIngresos', 'Otros ingresos']];
const EGR: [string, string][] = [['chequesPropios', 'Cheques propios'], ['ordenesPago', 'OP'], ['proveedores', 'Proveedores'], ['vencidoAPagar', 'Vencido a pagar'], ['sueldos', 'Sueldos'], ['cargasSociales', 'Cargas sociales'], ['impuestos', 'Impuestos'], ['otrosEgresos', 'Otros egresos']];
export const CONCEPTOS_ESCENARIO = ['otrosIngresos', 'sueldos', 'cargasSociales', 'impuestos', 'otrosEgresos'];
/** Ancho útil del A4 apaisado del PDF. */
const ANCHO_PAGINA = 782;

/**
 * Columnas de la exportación del flujo (E82): las de escenario solo las de `extra` (las que tienen importe),
 * con el ancho de los importes achicado para que todo entre en la página.
 */
export function columnasFlujo(extra: string[]) {
  const usar = ([k]: [string, string]) => !CONCEPTOS_ESCENARIO.includes(k) || extra.includes(k);
  const ing = ING.filter(usar), egr = EGR.filter(usar);
  const n = ing.length + egr.length + 3;
  const ancho = Math.min(62, Math.floor((ANCHO_PAGINA - 90) / n));
  const imp = (titulo: string): Columna => ({ titulo, ancho, importe: true });
  const columnas: Columna[] = [{ titulo: 'Período', ancho: 90 }, ...ing.map(([, t]) => imp(t)), ...egr.map(([, t]) => imp(t)), imp('Total ingresos'), imp('Total egresos'), imp('Saldo')];
  return { ing: ing.map(([k]) => k), egr: egr.map(([k]) => k), columnas };
}
