/** E136: importes en formato argentino, en un solo lugar (antes repetido en varios módulos). */
import { centavos } from '@gestion/shared';

type Valor = string | number | { toString(): string } | null | undefined;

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
