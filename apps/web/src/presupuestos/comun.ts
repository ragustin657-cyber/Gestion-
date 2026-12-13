export interface LineaGrilla { cuentaContableId: string; codigo: string; nombre: string; tipo: 'INGRESO' | 'EGRESO' | 'ACTIVO' | 'PASIVO' | 'PATRIMONIO_NETO'; centroCostoId: string | null; centroCosto: string | null; importes: Record<string, string>; total: string }
export interface Grilla {
  presupuesto: { id: string; nombre: string; vigente: boolean; ejercicioId?: string; estado?: EstadoPresupuesto; motivoRechazo?: string | null };
  meses: string[];
  /** El ejercicio está cerrado: el presupuesto se muestra solo para lectura. */
  ejercicioCerrado?: boolean;
  lineas: LineaGrilla[];
  totales: { porMes: Record<string, string>; ingresos: string; egresos: string; resultado: string };
}
export interface FilaComparacion { clave: string; nombre: string; tipo: 'INGRESO' | 'EGRESO' | 'RESULTADO'; presupuesto: string; real: string; desvio: string; desvioPct: string | null; favorable: boolean; sinPresupuesto: boolean }
type Total = { presupuesto: string; real: string; desvio: string; desvioPct: string | null };
export interface Comparacion {
  presupuesto: { id: string; nombre: string }; desde: string; hasta: string; agrupar: string; moneda?: 'NOMINAL' | 'HOY'; indiceBase?: string | null;
  filas: FilaComparacion[]; totales: { ingresos: Total; egresos: Total; resultado: Total }; serie: { mes: string; presupuesto: string; real: string }[];
}
export type EstadoPresupuesto = 'BORRADOR' | 'PRESENTADO' | 'APROBADO' | 'RECHAZADO';
export const ESTADOS_PRESUPUESTO: Record<EstadoPresupuesto, [string, string]> = { BORRADOR: ['Borrador', 'gray'], PRESENTADO: ['Presentado', 'blue'], APROBADO: ['Aprobado', 'green'], RECHAZADO: ['Rechazado', 'red'] };
/** Solo se editan los presupuestos en borrador o rechazados (E77). */
export const enBorrador = (e?: EstadoPresupuesto) => !e || e === 'BORRADOR' || e === 'RECHAZADO';
export interface PresupuestoLista { id: string; nombre: string; vigente: boolean; estado: EstadoPresupuesto; motivoRechazo: string | null; observaciones: string | null; ejercicioId: string; totalIngresos: string; totalEgresos: string }

export const mmaaaa = (m: string) => `${m.slice(5, 7)}/${m.slice(0, 4)}`;
export const pctTexto = (p: string | null) => (p === null ? '—' : `${Number(p).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} %`);
