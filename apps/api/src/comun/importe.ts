/** E136: importes en formato argentino, en un solo lugar (antes repetido en varios módulos). */
const fmt = (n: number) => n.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** «1.234,56», sin símbolo. */
export const importeAR = (v: string | number | { toString(): string }) => fmt(Number(v.toString()));

/** «$ 1.234,56»; un negativo es «-$ 1.234,56» (igual que la web), nunca «$ -x» ni «-$ 0,00». */
export function pesosAR(v: string | number | { toString(): string }): string {
  const n = Math.round(Number(v.toString()) * 100) / 100;
  return n < 0 ? `-$ ${fmt(-n)}` : `$ ${fmt(n === 0 ? 0 : n)}`;
}

/** Una resta mostrada en una hoja: «-$ x» (antes «- $ x»). */
export const menosAR = (v: string | number | { toString(): string }) => pesosAR(-Number(v.toString()));
