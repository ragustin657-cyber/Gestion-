/** E138: redondeo a centavos compartido por la API y la web (antes copiado en las dos).
 *  Medio centavo se aleja del cero, también en negativos; null/undefined son 0; nunca -0; un valor inválido sigue NaN. */
export function centavos(v: string | number | { toString(): string } | null | undefined): number {
  const n = Number(v == null ? 0 : v.toString());
  if (Number.isNaN(n)) return n;
  const r = (Math.sign(n) * Math.round(Math.abs(n) * 100 + 1e-9)) / 100;
  return r === 0 ? 0 : r;
}
