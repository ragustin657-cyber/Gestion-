import { CondicionIva } from '../condicion-iva';
import type { AlicuotaIva } from '../iva';
import type { LetraVenta, TipoVenta } from './letra';

const CBTE: Record<TipoVenta, Record<LetraVenta, number>> = {
  FACTURA: { A: 1, B: 6, C: 11, E: 19 },
  NOTA_DEBITO: { A: 2, B: 7, C: 12, E: 20 },
  NOTA_CREDITO: { A: 3, B: 8, C: 13, E: 21 },
};
/** Con `fce` (E50), el código de la factura de crédito electrónica MiPyME: 201…213. */
export const cbteTipo = (tipo: TipoVenta, letra: LetraVenta, fce = false): number => CBTE[tipo][letra] + (fce ? 200 : 0);

/** Condición frente al IVA del receptor (RG 5616). NO_RESPONSABLE → 15 "IVA No Alcanzado": a verificar por el contador. */
const RECEPTOR: Record<CondicionIva, number> = {
  [CondicionIva.RESPONSABLE_INSCRIPTO]: 1,
  [CondicionIva.EXENTO]: 4,
  [CondicionIva.CONSUMIDOR_FINAL]: 5,
  [CondicionIva.MONOTRIBUTO]: 6,
  [CondicionIva.NO_RESPONSABLE]: 15,
};
export const condicionIvaReceptorArca = (c: CondicionIva | `${CondicionIva}`): number => RECEPTOR[c as CondicionIva];

const ALICUOTA: Record<string, number> = { '0': 3, '2.5': 9, '5': 8, '10.5': 4, '21': 5, '27': 6 };
export const alicuotaArca = (a: AlicuotaIva): number => ALICUOTA[String(a)];

export const docTipoArca = (t: 'CUIT' | 'DNI' | 'OTRO'): number => ({ CUIT: 80, DNI: 96, OTRO: 99 })[t];
/** E118: códigos de moneda de ARCA (FEParamGetTiposMonedas); los mismos del catálogo `Moneda`. */
export const MONEDAS_ARCA: Record<string, string> = {
  ARS: 'PES', USD: 'DOL', EUR: '060', BRL: '012', UYU: '011', CLP: '033', PYG: '029', BOB: '031', MXN: '010', CAD: '018', GBP: '021', CHF: '009', JPY: '019', CNY: '064',
};
export const monedaArca = (codigo: string): string => {
  const c = MONEDAS_ARCA[codigo];
  if (!c) throw new Error(`La moneda ${codigo} no tiene código de ARCA`);
  return c;
};
/** E136: moneda del catálogo para un código de ARCA (p. ej. el de una FCE recibida); desconocido, null. */
export const monedaDesdeArca = (codigoArca: string): string | null => Object.entries(MONEDAS_ARCA).find(([, c]) => c === codigoArca)?.[0] ?? null;
const NOMBRES_DOCUMENTO: Record<string, string> = {
  ARS: 'Pesos', USD: 'Dólares', EUR: 'Euros', BRL: 'Reales', UYU: 'Pesos uruguayos', CLP: 'Pesos chilenos', PYG: 'Guaraníes', BOB: 'Bolivianos', MXN: 'Pesos mexicanos',
  CAD: 'Dólares canadienses', GBP: 'Libras esterlinas', CHF: 'Francos suizos', JPY: 'Yenes', CNY: 'Yuanes',
};
/** Revisión E118: nombre de la moneda en los PDF ("Pesos", "Dólares", "Euros"…); sin nombre, el código. */
export const nombreMonedaDocumento = (codigo: string): string => NOMBRES_DOCUMENTO[codigo] ?? codigo;
/** E118: símbolo para mostrar importes ($, US$ o el código de la moneda). */
export const simboloMoneda = (codigo: string | null | undefined): string => (!codigo || codigo === 'ARS' ? '$' : codigo === 'USD' ? 'US$' : codigo);
