/** Reemplaza las {variables} conocidas de una plantilla; las desconocidas quedan igual (spec E28 §3). */
export function reemplazar(texto: string, valores: Record<string, string>): string {
  return texto.replace(/\{(\w+)\}/g, (todo, nombre: string) => (nombre in valores ? valores[nombre] : todo));
}

export const ASUNTO_POR_DEFECTO = 'Resumen de cuenta - {empresa}';
export const CUERPO_POR_DEFECTO =
  'Estimado/a {cliente}:\n\nLe enviamos adjunto su resumen de cuenta. Registra un saldo vencido de {vencido} con {diasAtraso} días de atraso, y {porVencer} por vencer.\n\nSi ya realizó el pago, por favor desestime este mensaje.\n\nSaludos,\n{empresa}';

/** E117: plantillas de fábrica de comprobantes y recibos. */
export const ASUNTO_COMPROBANTE = '{comprobante} - {empresa}';
export const CUERPO_COMPROBANTE = 'Estimado/a {cliente}:\n\nLe enviamos adjunto el comprobante {comprobante} por {total}.\n\nSaludos,\n{empresa}';
export const ASUNTO_RECIBO = '{recibo} - {empresa}';
export const CUERPO_RECIBO = 'Estimado/a {cliente}:\n\nLe enviamos adjunto el {recibo} por {total}. Gracias por su pago.\n\nSaludos,\n{empresa}';

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
/** Texto del mail como HTML (escapado, con saltos de línea) más el píxel de lectura. */
export function htmlConPixel(texto: string, urlPixel: string): string {
  const cuerpo = texto.replace(/[&<>"']/g, (c) => ESCAPES[c]).replace(/\n/g, '<br>');
  return `<div style="font-family:sans-serif;font-size:14px">${cuerpo}</div><img src="${urlPixel}" width="1" height="1" alt="" style="display:none">`;
}
