/**
 * E179: tiempo máximo de las transacciones que calculan un borrador de sueldos o esperan su bloqueo
 * (los 5 s por defecto no alcanzan con un «Calcular» largo en curso).
 */
export const TIEMPO_SUELDOS = { timeout: 60000 };
