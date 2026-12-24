/** E136: importes en formato argentino, en un solo lugar (antes repetido en varios módulos). */
type Valor = string | number | { toString(): string } | null | undefined;

/** E137: redondeo a centavos simétrico (medio centavo se aleja del cero, también en negativos); null es 0; nunca -0. */
const centavos = (v: Valor): number => {
  const n = Number(v == null ? 0 : v.toString());
  const r = Math.sign(n) * Math.round(Math.abs(n) * 100 + 1e-9) / 100;
  return r === 0 ? 0 : r;
};
const fmt = (n: number) => n.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** «1.234,56», sin símbolo. */
export const importeAR = (v: Valor) => fmt(centavos(v));

/** «$ 1.234,56»; un negativo es «-$ 1.234,56» (igual que la web), nunca «$ -x» ni «-$ 0,00». */
export function pesosAR(v: Valor): string {
  const n = centavos(v);
  return n < 0 ? `-$ ${fmt(-n)}` : `$ ${fmt(n)}`;
}

/** Una resta mostrada en una hoja: «-$ x» (antes «- $ x»). */
export const menosAR = (v: Valor) => pesosAR(-centavos(v));
