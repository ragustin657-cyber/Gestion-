/** La misma fecha un año antes; el 29/02 pasa al 28/02 (no al 01/03). E127: un «desde» conserva el día (no salta al último). */
export function unAnioAntes(d: Date, opciones: { desde?: boolean } = {}): Date {
  const anio = d.getUTCFullYear() - 1, mes = d.getUTCMonth();
  const ultimo = new Date(Date.UTC(anio, mes + 1, 0)).getUTCDate();
  // E123: el último día del mes va al último día del mismo mes (28/02/2029 → 29/02/2028)
  const esUltimo = !opciones.desde && d.getUTCDate() === new Date(Date.UTC(d.getUTCFullYear(), mes + 1, 0)).getUTCDate();
  return new Date(Date.UTC(anio, mes, esUltimo ? ultimo : Math.min(d.getUTCDate(), ultimo)));
}
