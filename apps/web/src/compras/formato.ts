import { centavos, hoyEn, simboloMoneda, ZONA_ARGENTINA } from '@gestion/shared';

/** "$ 1.234,56", "US$ 1.234,56" o "EUR 1.234,56" (E118) a partir de un importe en texto o número. */
export function formatoMoneda(importe: string | number | null | undefined, moneda = 'ARS'): string {
  // E137: se redondea antes del signo: un negativo menor a medio centavo no muestra «-$ 0,00»
  // E137/E138: redondeo compartido con la API; un valor inválido sigue a la vista («NaN»), no como un cero
  const n = centavos(importe);
  const s = Math.abs(n).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${n < 0 ? '-' : ''}${simboloMoneda(moneda)} ${s}`;
}

/** E136: una resta mostrada como «-$ x» (antes «- $ x» en la hoja de Ganancias). */
export const restaMoneda = (importe: string | number, moneda = 'ARS') => formatoMoneda(-Number(importe) || 0, moneda);

/** '2026-11-05' (o ISO completo) → '05/11/2026'. */
export function formatoFecha(f: string | null | undefined): string {
  if (!f) return '';
  return f.slice(0, 10).split('-').reverse().join('/');
}

/** Punto de venta y número → '00001-00001234'. */
export const formatoNumero = (pv: number, n: number) => `${String(pv).padStart(5, '0')}-${String(n).padStart(8, '0')}`;

/** Número de OC/IR (punto de venta 1, 4 dígitos) o '—' si no tiene. */
export const numeroInterno = (n: number | null | undefined) => (n ? `0001-${String(n).padStart(8, '0')}` : '—');

/** Fecha de hoy en la zona horaria del navegador (no en UTC). */
/** Fecha de hoy en la hora argentina, la misma que usa la API (no la del navegador). */
export const hoy = () => hoyEn(ZONA_ARGENTINA);

/** E134: año y mes (1 a 12) de hoy en la hora argentina, para los valores por defecto de los formularios. */
export const hoyAnioMes = () => { const [anio, mes] = hoy().split('-').map(Number); return { anio, mes }; };

export const ESTADOS_OC: Record<string, { etiqueta: string; color: string }> = {
  BORRADOR: { etiqueta: 'Borrador', color: 'gray' },
  PENDIENTE_APROBACION: { etiqueta: 'Pendiente de aprobación', color: 'yellow' },
  APROBADA: { etiqueta: 'Aprobada', color: 'blue' },
  PARCIALMENTE_RECIBIDA: { etiqueta: 'Parcialmente recibida', color: 'cyan' },
  CUMPLIDA: { etiqueta: 'Cumplida', color: 'green' },
  ANULADA: { etiqueta: 'Anulada', color: 'red' },
};

/**
 * E140: precio de un renglón de orden de compra llevado a la moneda de la factura (vía pesos).
 * null si la factura es en moneda extranjera y todavía no tiene cotización cargada.
 */
export function precioEnMonedaFactura(precio: string | number, oc: { monedaCodigo: string; cotizacion: string | number }, factura: { monedaCodigo: string; cotizacion: string | number }): string | null {
  if (oc.monedaCodigo === factura.monedaCodigo) return String(Number(precio));
  const pesos = Number(precio) * (oc.monedaCodigo === 'ARS' ? 1 : Number(oc.cotizacion));
  if (factura.monedaCodigo === 'ARS') return String(Math.round(pesos * 10000) / 10000);
  const cot = Number(factura.cotizacion);
  return cot > 0 ? String(Math.round((pesos / cot) * 10000) / 10000) : null;
}
