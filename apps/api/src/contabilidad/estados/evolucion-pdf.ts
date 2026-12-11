import type { Columna, Fila } from '../consultas/exportar';
import { D } from '../consultas/saldos';
import type { ColumnaPn, FilaPn } from './evolucion-flujo';

/** Ancho útil del A4 apaisado con márgenes de 30 puntos. */
const UTIL = 782;
const MIN_CONCEPTO = 180;
const MIN_IMPORTE = 80;

/**
 * Tabla del PDF del EEPN. Con pocas cuentas de PN, una columna por cuenta (como en pantalla);
 * si no entran con importes legibles, una fila por cuenta con inicio, movimientos, resultado y cierre.
 */
export function tablaEvolucionPdf(e: { columnas: ColumnaPn[]; filas: FilaPn[] }): { columnas: Columna[]; filas: Fila[] } {
  const titulo = (c: ColumnaPn) => (c.codigo ? `${c.codigo} ${c.nombre}` : c.nombre);
  const k = e.columnas.length + 1;
  if (k * MIN_IMPORTE + MIN_CONCEPTO <= UTIL) {
    const ancho = Math.min(120, Math.floor((UTIL - MIN_CONCEPTO) / k));
    return {
      columnas: [{ titulo: 'Concepto', ancho: UTIL - ancho * k }, ...e.columnas.map((c) => ({ titulo: titulo(c), ancho, importe: true })), { titulo: 'Total', ancho, importe: true }],
      filas: e.filas.map((f) => [f.concepto, ...e.columnas.map((c) => f.importes[c.clave] ?? '0'), f.total]),
    };
  }
  const inicio = e.filas[0];
  const cierre = e.filas[e.filas.length - 1];
  const resultado = e.filas[e.filas.length - 2];
  const movimientos = e.filas.slice(1, -2);
  const fila = (nombre: string, v: (f: FilaPn) => string): Fila => {
    const mov = movimientos.reduce((t, f) => t.plus(v(f)), new D(0));
    return [nombre, v(inicio), mov.toString(), v(resultado), v(cierre)];
  };
  const ancho = 120;
  return {
    columnas: [{ titulo: 'Cuenta', ancho: UTIL - 4 * ancho }, ...['Saldo al inicio', 'Movimientos del período', 'Resultado del período', 'Saldo al cierre'].map((t) => ({ titulo: t, ancho, importe: true }))],
    filas: [...e.columnas.map((c) => fila(titulo(c), (f) => f.importes[c.clave] ?? '0')), fila('Total', (f) => f.total)],
  };
}
