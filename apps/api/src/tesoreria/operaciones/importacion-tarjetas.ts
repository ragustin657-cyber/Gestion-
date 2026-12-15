import { Prisma } from '@prisma/client';
import { Celda, fechaCelda, FormatoFecha, importeCelda, indiceColumna, textoCelda } from '../../conciliacion/interprete';

type Dec = Prisma.Decimal;
const D = Prisma.Decimal;

/** Formato del archivo de liquidación (E114): una fila por cupón; columnas por número o letra. */
export interface FormatoLiquidacion {
  tipoArchivo: 'CSV' | 'XLSX'; separador: string | null; hoja: string | null; filaInicio: number; formatoFecha: FormatoFecha; separadorDecimal: ',' | '.';
  columnaFechaPago: string; columnaReferencia: string | null; columnaLote: string | null; columnaCupon: string; columnaBruto: string;
  columnaArancel: string | null; columnaIvaArancel: string | null; columnaCostoFinanciero: string | null; columnaIvaCostoFinanciero: string | null;
  columnaRetIva: string | null; columnaRetIibb: string | null; columnaRetGanancias: string | null; columnaPercIva: string | null; columnaPercIibb: string | null;
  jurisdiccionIibb: string | null; columnaNeto: string | null;
}

/** Descuentos de una fila o de un grupo (siempre positivos). */
export const DESCUENTOS = ['arancel', 'ivaArancel', 'costoFinanciero', 'ivaCostoFinanciero', 'retIva', 'retIibb', 'retGanancias', 'percIva', 'percIibb'] as const;
export type Descuento = (typeof DESCUENTOS)[number];
const COLUMNA: Record<Descuento, keyof FormatoLiquidacion> = {
  arancel: 'columnaArancel', ivaArancel: 'columnaIvaArancel', costoFinanciero: 'columnaCostoFinanciero', ivaCostoFinanciero: 'columnaIvaCostoFinanciero',
  retIva: 'columnaRetIva', retIibb: 'columnaRetIibb', retGanancias: 'columnaRetGanancias', percIva: 'columnaPercIva', percIibb: 'columnaPercIibb',
};

export interface FilaLiquidacion { fila: number; fecha: string; referencia: string; lote: string | null; cupon: string; bruto: Dec; descuentos: Record<Descuento, Dec>; neto: Dec | null }

/**
 * Modelos por procesadora. Son una estimación del archivo que entrega cada una (Prisma/Payway, Fiserv/First Data, Mercado Pago):
 * hay que verificarlos con un archivo real y ajustarlos en la pantalla de formato.
 */
const base = { hoja: null, filaInicio: 2, columnaCostoFinanciero: null, columnaIvaCostoFinanciero: null, columnaPercIva: null, columnaPercIibb: null, jurisdiccionIibb: null } as const;
export const MODELOS_LIQUIDACION_TARJETA: Record<string, FormatoLiquidacion & { nombre: string }> = {
  PRISMA: {
    ...base, nombre: 'Prisma / Payway (Visa, Mastercard)', tipoArchivo: 'CSV', separador: ';', formatoFecha: 'DD/MM/AAAA', separadorDecimal: ',',
    columnaFechaPago: '1', columnaReferencia: '2', columnaLote: '3', columnaCupon: '4', columnaBruto: '6', columnaArancel: '7', columnaIvaArancel: '8',
    columnaRetIva: '9', columnaRetIibb: '10', columnaRetGanancias: '11', columnaNeto: '12',
  },
  FISERV: {
    ...base, nombre: 'Fiserv / First Data (Mastercard, Cabal)', tipoArchivo: 'CSV', separador: ';', formatoFecha: 'DD/MM/AAAA', separadorDecimal: ',',
    columnaFechaPago: '1', columnaReferencia: '2', columnaLote: '4', columnaCupon: '5', columnaBruto: '7', columnaArancel: '8', columnaIvaArancel: '9',
    columnaRetIva: '10', columnaRetIibb: '11', columnaRetGanancias: '12', columnaNeto: '13',
  },
  MERCADO_PAGO: {
    ...base, nombre: 'Mercado Pago (reporte de liquidaciones)', tipoArchivo: 'CSV', separador: ',', formatoFecha: 'AAAA-MM-DD', separadorDecimal: '.',
    columnaFechaPago: '1', columnaReferencia: '2', columnaLote: null, columnaCupon: '3', columnaBruto: '5', columnaArancel: '6', columnaIvaArancel: '7',
    columnaRetIva: '8', columnaRetIibb: '9', columnaRetGanancias: '10', columnaNeto: '11',
  },
};

/** Interpreta las filas de un archivo de liquidación. No toca la base de datos. */
export interface ErrorFila { fila: number; mensaje: string; clave: string | null }

/** Clave de la liquidación de una fila: fecha de pago + número de liquidación. */
export const claveGrupo = (fecha: string, referencia: string) => `${fecha}|${referencia}`;

export function interpretarLiquidacion(filas: Celda[][], f: FormatoLiquidacion): { filas: FilaLiquidacion[]; errores: ErrorFila[] } {
  const col = (fila: Celda[], c: string | null) => (c ? fila[indiceColumna(c)] : undefined);
  const salida: FilaLiquidacion[] = [];
  const errores: ErrorFila[] = [];
  for (let i = Math.max(0, f.filaInicio - 1); i < filas.length; i++) {
    const fila = filas[i];
    const numero = i + 1;
    if (!fila.some((c) => textoCelda(c) !== '')) continue;
    const fecha = fechaCelda(col(fila, f.columnaFechaPago), f.formatoFecha);
    if (!fecha) { errores.push({ fila: numero, mensaje: 'Fecha de pago inválida', clave: null }); continue; }
    const referencia = textoCelda(col(fila, f.columnaReferencia));
    const clave = claveGrupo(fecha.toISOString().slice(0, 10), referencia);
    const cupon = textoCelda(col(fila, f.columnaCupon)).replace(/^0+(?=\d)/, '');
    if (!cupon) { errores.push({ fila: numero, mensaje: 'Falta el número de cupón', clave }); continue; }
    const importe = (c: string | null): Dec | null | 'invalido' => {
      const v = importeCelda(col(fila, c), f.separadorDecimal);
      return v === 'invalido' || v === null ? v : v.abs();
    };
    const bruto = importe(f.columnaBruto);
    if (bruto === null || bruto === 'invalido' || bruto.isZero()) { errores.push({ fila: numero, mensaje: 'Importe del cupón inválido', clave }); continue; }
    const descuentos = {} as Record<Descuento, Dec>;
    let invalido: string | null = null;
    for (const d of DESCUENTOS) {
      const v = importe(f[COLUMNA[d]] as string | null);
      if (v === 'invalido') invalido = d;
      descuentos[d] = v === 'invalido' || v === null ? new D(0) : v;
    }
    const neto = importe(f.columnaNeto);
    if (invalido || neto === 'invalido') { errores.push({ fila: numero, mensaje: 'Importe inválido', clave }); continue; }
    salida.push({
      fila: numero, fecha: fecha.toISOString().slice(0, 10), referencia, lote: textoCelda(col(fila, f.columnaLote)) || null,
      cupon, bruto, descuentos, neto,
    });
  }
  return { filas: salida, errores };
}
