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

/** E150: «1.050» o «1.234.567» (grupos de tres tras un primer dígito distinto de cero, sin coma) es un número con punto de miles. */
const SOLO_MILES = /^-?[1-9]\d{0,2}(\.\d{3})+$/;

/**
 * E150: texto escrito en un campo numérico, llevado a punto decimal mientras se escribe: con coma, los puntos son de miles
 * («1.050,5» → «1050.5»); sin coma queda igual (el punto es decimal hasta salir del campo, ver `milesAlSalir`).
 */
export const decimalEscrito = (v: string) => (v.includes(',') ? v.replace(/\./g, '').replace(',', '.') : v);

/** E150: al salir de un campo de importe, «1.050» se toma como mil cincuenta. */
export const milesAlSalir = (v: string) => (SOLO_MILES.test(v.trim()) ? v.trim().replace(/\./g, '') : v);

/** Revisión E159: una cotización en moneda extranjera escrita de forma que no se puede leer (no se guarda: el API tomaría la del día). */
export const cotizacionIlegible = (moneda: string, cotizacion: string) => moneda !== 'ARS' && !!cotizacion.trim() && Number.isNaN(numeroAR(cotizacion));

/** E158: si un valor con punto se toma como miles («1.125» es mil ciento veinticinco), el texto que lo aclara. */
export function lecturaCotizacion(v: string): string | null {
  if (v.trim() && Number.isNaN(numeroAR(v))) return 'Cotización inválida: escríbala como 1250,50 o 1250.50'; // E159
  return SOLO_MILES.test(v.trim()) ? `Se toma ${numeroAR(v).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 6 })}` : null;
}

/** E143: número escrito a mano, con coma decimal y punto de miles («1.050,5») o con punto decimal («1050.5»). Vacío es 0. E150: «1.050» es mil cincuenta. */
export function numeroAR(s: string | number): number {
  const t = String(s).trim();
  if (t === '') return 0;
  return Number(milesAlSalir(decimalEscrito(t)));
}

/**
 * E140: precio de un renglón de orden de compra llevado a la moneda de la factura (vía pesos).
 * null si la factura es en moneda extranjera y todavía no tiene cotización cargada.
 */
export function precioEnMonedaFactura(precio: string | number, oc: { monedaCodigo: string; cotizacion: string | number }, factura: { monedaCodigo: string; cotizacion: string | number }): string | null {
  if (oc.monedaCodigo === factura.monedaCodigo) return String(Number(precio));
  // Revisión E150: la cotización de la orden viene de la API (punto decimal): sin la regla de miles («215.375» no es 215375)
  // E177: el precio y la cotización de la orden (de la API) se pasan como texto, para redondear sin el ruido de la coma flotante
  const cotOc = oc.monedaCodigo === 'ARS' ? 1 : decimalEscrito(String(oc.cotizacion));
  if (factura.monedaCodigo === 'ARS') return productoCociente4(precio, cotOc, 1);
  const cot = numeroAR(factura.cotizacion);
  return cot > 0 ? productoCociente4(precio, cotOc, cot) : null;
}

/** E176: a × b ÷ c redondeado a 4 decimales (mitad hacia arriba) en aritmética exacta, como el decimal de la API. */
function productoCociente4(x: string | number, y: string | number, z: string | number): string {
  const [a, b, c] = [Number(x), Number(y), Number(z)];
  // Revisión E176: fuera del rango exacto (enorme, infinito o por debajo de 1e-10) se vuelve a la coma flotante, sin romper la página
  const exacto = (n: number) => Number.isFinite(n) && Math.abs(n) < 1e15;
  if (!exacto(a) || !exacto(b) || !exacto(c) || Number(c.toFixed(10)) === 0) return String(Math.round(((a * b) / c) * 10000) / 10000);
  // Cada número con 10 decimales: desde el texto si es un decimal simple (E177), si no desde el número
  const e = (v: string | number, n: number) => {
    const t = typeof v === 'string' ? v.trim() : '';
    const m = /^(-?)(\d+)(?:\.(\d{1,10}))?$/.exec(t);
    return m ? BigInt(`${m[1]}${m[2]}${(m[3] ?? '').padEnd(10, '0')}`) : BigInt(n.toFixed(10).replace('.', ''));
  };
  const num = e(x, a) * e(y, b);
  const den = e(z, c) * 1_000_000n; // (a·1e10)(b·1e10) ÷ (c·1e10) = resultado·1e10 → ÷1e6 para 4 decimales
  const neg = (num < 0n) !== (den < 0n);
  const abs = (v: bigint) => (v < 0n ? -v : v);
  const q = (2n * abs(num) + abs(den)) / (2n * abs(den));
  // E178: el texto sale del entero exacto (con Number se perdían dígitos por encima de unos 9e11)
  const t = q.toString().padStart(5, '0');
  const dec = t.slice(-4).replace(/0+$/, '');
  return `${neg && q !== 0n ? '-' : ''}${t.slice(0, -4)}${dec ? `.${dec}` : ''}`;
}

/** Precio de un renglón traído de una OC o recepción, en su moneda de origen (E142). `convertido` es el último precio calculado. */
/** `sinCotizacionCero` (revisión E158, devoluciones): sin cotización el precio queda en 0 en vez de volver al de origen. */
export interface PrecioOrigen { precio: string; monedaCodigo: string; cotizacion: string; convertido: string; etiqueta: string; sinCotizacionCero?: boolean }

export function etiquetaConvertida(o: PrecioOrigen, monedaFactura: string): string {
  return o.etiqueta + (o.monedaCodigo !== monedaFactura ? ` (precio convertido de ${o.monedaCodigo})` : '');
}

/** E142: al cambiar la moneda o la cotización de la factura, recalcula los precios de origen; un precio editado a mano se respeta. */
export function reconvertir<R extends { precioUnitario: string; etiqueta?: string; precioOrigen?: PrecioOrigen }>(rs: R[], factura: { monedaCodigo: string; cotizacion: string }): R[] {
  return rs.map((r) => {
    const o = r.precioOrigen;
    if (!o) return r;
    if (r.precioUnitario !== o.convertido) {
      // Precio editado a mano: no se pisa, pero la etiqueta avisa si la OC está en otra moneda (revisión E142)
      // E159: una devolución (costo en pesos) no es una orden
      const etiqueta = o.etiqueta + (o.monedaCodigo !== factura.monedaCodigo ? (o.sinCotizacionCero ? ' (precio editado)' : ` (precio editado; la orden está en ${o.monedaCodigo})`) : '');
      return etiqueta === r.etiqueta ? r : { ...r, etiqueta };
    }
    const precio = precioEnMonedaFactura(o.precio, o, factura);
    if (precio === null && o.sinCotizacionCero) {
      const etiqueta = `${o.etiqueta} (cargue la cotización)`;
      return etiqueta === r.etiqueta && r.precioUnitario === '0' ? r : { ...r, etiqueta, precioUnitario: '0', precioOrigen: { ...o, convertido: '0' } };
    }
    if (precio === null) {
      // E143: sin cotización el precio sigue en la moneda de la orden, y la etiqueta lo avisa
      // E144: el precio vuelve al de la orden, así la etiqueta dice la moneda en que está
      const etiqueta = `${o.etiqueta} (precio en ${o.monedaCodigo}: cargue la cotización)`;
      const original = String(Number(o.precio));
      return etiqueta === r.etiqueta && r.precioUnitario === original ? r : { ...r, etiqueta, precioUnitario: original, precioOrigen: { ...o, convertido: original } };
    }
    const etiqueta = etiquetaConvertida(o, factura.monedaCodigo);
    if (precio === r.precioUnitario && etiqueta === r.etiqueta) return r;
    return { ...r, precioUnitario: precio, etiqueta, precioOrigen: { ...o, convertido: precio } };
  });
}
