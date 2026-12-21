import ExcelJS from 'exceljs';
import PDFParser from 'pdf2json';
import { Prisma } from '@prisma/client';

type Dec = Prisma.Decimal;
const D = Prisma.Decimal;

export type FormatoFecha = 'DD/MM/AAAA' | 'DD-MM-AAAA' | 'AAAA-MM-DD';

export interface FormatoParseo {
  tipoArchivo: 'CSV' | 'XLSX' | 'PDF';
  separador: string | null;
  hoja: string | null;
  filaInicio: number;
  formatoFecha: FormatoFecha;
  separadorDecimal: ',' | '.';
  columnaFecha: string;
  columnaConcepto: string;
  columnaReferencia: string | null;
  columnaSaldo: string | null;
  modoImporte: 'IMPORTE_CON_SIGNO' | 'DEBITO_CREDITO';
  columnaImporte: string | null;
  columnaDebito: string | null;
  columnaCredito: string | null;
}

export interface LineaParseada {
  fila: number;
  fecha: Date;
  concepto: string;
  referencia: string | null;
  importe: Dec;
  saldo: Dec | null;
}

export interface ResultadoParseo {
  lineas: LineaParseada[];
  errores: { fila: number; mensaje: string }[];
  advertencias: string[];
}

export type Celda = string | number | Date | null;

/** Columna por número ("3") o letra ("C", "AB") → índice desde 0. */
export function indiceColumna(c: string): number {
  const t = c.trim().toUpperCase();
  if (/^\d+$/.test(t)) return Number(t) - 1;
  let n = 0;
  for (const ch of t) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

export function columnaValida(c: string): boolean {
  return /^(\d{1,3}|[A-Za-z]{1,2})$/.test(c.trim()) && indiceColumna(c) >= 0;
}

/** Fecha en el formato indicado → Date UTC, o null si no existe (p. ej. 31/02). */
export function parsearFecha(texto: string, formato: FormatoFecha): Date | null {
  const s = texto.trim();
  const m = formato === 'AAAA-MM-DD' ? /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s) : (formato === 'DD/MM/AAAA' ? /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/ : /^(\d{1,2})-(\d{1,2})-(\d{2,4})$/).exec(s);
  if (!m) return null;
  let [a, mes, d] = formato === 'AAAA-MM-DD' ? [Number(m[1]), Number(m[2]), Number(m[3])] : [Number(m[3]), Number(m[2]), Number(m[1])];
  if (a < 100) a += 2000;
  const f = new Date(Date.UTC(a, mes - 1, d));
  return f.getUTCFullYear() === a && f.getUTCMonth() === mes - 1 && f.getUTCDate() === d ? f : null;
}

/** Importe en texto ("1.234,56", "(1.500,00)", "$ -20") → Decimal, o null si es ilegible. Vacío → null. */
export function parsearImporte(texto: string, separadorDecimal: ',' | '.'): Dec | null {
  let s = texto.trim().replace(/\$|US\$|ARS|USD|\s/g, '');
  if (!s) return null;
  let negativo = false;
  if (/^\(.*\)$/.test(s)) {
    negativo = true;
    s = s.slice(1, -1);
  }
  if (s.endsWith('-')) {
    negativo = !negativo;
    s = s.slice(0, -1);
  }
  if (s.startsWith('-')) {
    negativo = !negativo;
    s = s.slice(1);
  } else if (s.startsWith('+')) s = s.slice(1);
  // Separador de miles: o no se usa, o agrupa de a tres dígitos ("1.234.567,89" / "1,234,567.89")
  const miles = separadorDecimal === ',' ? '.' : ',';
  const m = new RegExp(`^(\\d+|\\d{1,3}(\\${miles}\\d{3})+)(\\${separadorDecimal}\\d+)?$`);
  if (!m.test(s)) return null;
  s = s.split(miles).join('').replace(separadorDecimal, '.');
  const v = new D(s);
  return negativo ? v.neg() : v;
}

/** UTF-8 si es válido; si no, Latin-1 (habitual en los homebanking). */
function decodificar(buf: Buffer): string {
  const utf = buf.toString('utf8');
  return utf.includes('�') ? buf.toString('latin1') : utf.replace(/^﻿/, '');
}

/** CSV con comillas dobles (RFC 4180) → filas de celdas. */
function leerCsv(texto: string, sep: string): string[][] {
  const filas: string[][] = [];
  let fila: string[] = [];
  let celda = '';
  let comillas = false;
  for (let i = 0; i < texto.length; i++) {
    const ch = texto[i];
    if (comillas) {
      if (ch === '"' && texto[i + 1] === '"') {
        celda += '"';
        i++;
      } else if (ch === '"') comillas = false;
      else celda += ch;
    } else if (ch === '"') comillas = true;
    else if (ch === sep) {
      fila.push(celda);
      celda = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && texto[i + 1] === '\n') i++;
      fila.push(celda);
      filas.push(fila);
      fila = [];
      celda = '';
    } else celda += ch;
  }
  if (celda !== '' || fila.length) {
    fila.push(celda);
    filas.push(fila);
  }
  return filas;
}

function valorExcel(v: ExcelJS.CellValue): Celda {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) return v;
  if (typeof v === 'number' || typeof v === 'string') return v;
  if (typeof v === 'boolean') return String(v);
  if (typeof v === 'object') {
    if ('result' in v) return valorExcel(v.result as ExcelJS.CellValue);
    if ('richText' in v) return v.richText.map((r) => r.text).join('');
    if ('text' in v) return String(v.text);
  }
  return String(v);
}

async function leerXlsx(buf: Buffer, hoja: string | null): Promise<Celda[][]> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf as unknown as ArrayBuffer);
  const ws = hoja && /^\d+$/.test(hoja) ? wb.worksheets[Number(hoja) - 1] : hoja ? wb.getWorksheet(hoja) : wb.worksheets[0];
  if (!ws) throw new Error('hoja');
  const filas: Celda[][] = [];
  ws.eachRow({ includeEmpty: true }, (row, n) => {
    const vals = (row.values as ExcelJS.CellValue[]).slice(1).map(valorExcel);
    // E125: un número con formato de ceros a la izquierda (códigos, referencias) se lee como se ve
    row.eachCell((cell, c) => {
      if (typeof vals[c - 1] === 'number' && Number.isInteger(vals[c - 1]) && (vals[c - 1] as number) >= 0 && /^0{2,}$/.test(cell.numFmt ?? '')) vals[c - 1] = String(vals[c - 1]).padStart(cell.numFmt.length, '0');
    });
    filas[n - 1] = vals;
  });
  for (let i = 0; i < filas.length; i++) filas[i] ??= [];
  return filas;
}

export interface TextoPdf { x: number; fin: number; y: number; t: string }

/** Textos de cada página con su posición (x e y en unidades de página; el ancho viene en puntos, 16 por unidad). */
export function textosPdf(buf: Buffer): Promise<TextoPdf[][]> {
  return new Promise((resolve, reject) => {
    const p = new PDFParser(null, true);
    p.on('pdfParser_dataError', (e) => reject(e instanceof Error ? e : new Error('pdf')));
    p.on('pdfParser_dataReady', (d) => {
      resolve(d.Pages.map((pg) => pg.Texts.map((t) => {
        const txt = t.R.map((r) => { try { return decodeURIComponent(r.T); } catch { return r.T; } }).join('');
        return { x: t.x, fin: t.x + (t.w ?? 0) / 16, y: t.y, t: txt };
      }).filter((t) => t.t.trim() !== '')));
    });
    p.parseBuffer(buf);
  });
}

type CeldaPdf = { x: number; fin: number; t: string };

/** Une los tramos [x, fin] que se superponen (con tolerancia) y devuelve las columnas de izquierda a derecha. */
function columnasPorTramos(tramos: { x: number; fin: number }[]): { x: number; fin: number }[] {
  const orden = [...tramos].sort((a, b) => a.x - b.x);
  const cols: { x: number; fin: number }[] = [];
  for (const t of orden) {
    const u = cols[cols.length - 1];
    if (u && t.x <= u.fin + 0.05) u.fin = Math.max(u.fin, t.fin);
    else cols.push({ x: t.x, fin: t.fin });
  }
  return cols;
}

const solapa = (c: { x: number; fin: number }, k: { x: number; fin: number }) => Math.min(c.fin, k.fin) - Math.max(c.x, k.x);

/**
 * Renglones y columnas de un PDF. Las columnas salen de los renglones de movimientos (los que empiezan con una fecha):
 * se proyectan los tramos de sus celdas sobre el eje x y se corta en los huecos que ninguna celda cubre. Así una
 * columna vacía en un renglón, los importes alineados a la derecha, la falta de encabezado o un recuadro de resumen
 * más ancho no corren las columnas. El encabezado inmediato al primer movimiento solo agrega columnas que ningún
 * movimiento ocupa (p. ej. «Referencia» sin datos).
 */
export async function leerPdf(buf: Buffer, formatoFecha: FormatoFecha): Promise<string[][]> {
  const paginas = await textosPdf(buf);
  const renglones: { pagina: number; celdas: CeldaPdf[] }[] = [];
  paginas.forEach((textos, pagina) => {
    const orden = [...textos].sort((a, b) => a.y - b.y || a.x - b.x);
    let actual: TextoPdf[] = [];
    let y = -1;
    const cerrar = () => {
      if (!actual.length) return;
      const celdas: CeldaPdf[] = [];
      for (const t of actual.sort((a, b) => a.x - b.x)) {
        const u = celdas[celdas.length - 1];
        if (u && t.x - u.fin < 0.25) { u.t += ` ${t.t}`; u.fin = Math.max(u.fin, t.fin); } else celdas.push({ x: t.x, fin: t.fin, t: t.t });
      }
      renglones.push({ pagina, celdas });
      actual = [];
    };
    for (const t of orden) {
      if (y >= 0 && Math.abs(t.y - y) > 0.3) cerrar();
      if (!actual.length) y = t.y;
      actual.push(t);
    }
    cerrar();
  });
  if (!renglones.length) return [];
  const esMovimiento = (r: { celdas: CeldaPdf[] }) => !!parsearFecha(r.celdas[0].t, formatoFecha);
  const movimientos = renglones.filter(esMovimiento);
  let cols = columnasPorTramos((movimientos.length ? movimientos : renglones).flatMap((r) => r.celdas));
  const primero = renglones.findIndex(esMovimiento);
  const encabezado = primero > 0 && renglones[primero - 1].pagina === renglones[primero].pagina ? renglones[primero - 1] : null;
  if (encabezado && movimientos.length) {
    const libres = encabezado.celdas.filter((c) => cols.every((k) => solapa(c, k) <= 0));
    if (libres.length) cols = columnasPorTramos([...cols, ...libres]);
  }
  return renglones.map((r) => {
    const fila: string[] = Array(cols.length).fill('');
    for (const c of r.celdas) {
      let mejor = 0;
      let puntaje = -Infinity;
      cols.forEach((k, i) => {
        // Mayor superposición; si no se superpone con ninguna, la más cercana
        const p = solapa(c, k);
        if (p > puntaje) { puntaje = p; mejor = i; }
      });
      fila[mejor] = fila[mejor] ? `${fila[mejor]} ${c.t}` : c.t;
    }
    return fila.map((x) => x.replace(/\s+/g, ' ').trim());
  });
}

export const textoCelda = (c: Celda | undefined): string => (c === null || c === undefined ? '' : c instanceof Date ? c.toISOString().slice(0, 10) : String(c)).trim();

export function fechaCelda(c: Celda | undefined, formato: FormatoFecha): Date | null {
  if (c instanceof Date) return new Date(Date.UTC(c.getUTCFullYear(), c.getUTCMonth(), c.getUTCDate()));
  return parsearFecha(textoCelda(c), formato);
}

export function importeCelda(c: Celda | undefined, sep: ',' | '.'): Dec | null | 'invalido' {
  if (typeof c === 'number') return new D(c).toDecimalPlaces(2);
  const t = textoCelda(c);
  if (!t) return null;
  return parsearImporte(t, sep) ?? 'invalido';
}

/** Interpreta un extracto bancario según el formato. No toca la base de datos. */
export async function parsearExtracto(archivo: Buffer, f: FormatoParseo): Promise<ResultadoParseo> {
  let filas: Celda[][];
  const esPdf = f.tipoArchivo === 'PDF';
  if (f.tipoArchivo === 'CSV') filas = leerCsv(decodificar(archivo), f.separador ?? ';');
  else if (esPdf) {
    try {
      filas = await leerPdf(archivo, f.formatoFecha);
    } catch {
      return { lineas: [], errores: [{ fila: 0, mensaje: 'No se pudo leer el archivo PDF' }], advertencias: [] };
    }
    if (!filas.length) return { lineas: [], errores: [{ fila: 0, mensaje: 'El PDF no tiene texto: puede ser una imagen escaneada' }], advertencias: [] };
  } else {
    try {
      filas = await leerXlsx(archivo, f.hoja);
    } catch {
      return { lineas: [], errores: [{ fila: 0, mensaje: 'No se pudo leer el archivo Excel o la hoja indicada' }], advertencias: [] };
    }
  }
  const col = (fila: Celda[], c: string | null) => (c ? fila[indiceColumna(c)] : undefined);
  const lineas: LineaParseada[] = [];
  const errores: ResultadoParseo['errores'] = [];
  const advertencias: string[] = [];
  let omitidas = 0;
  let sinFecha = 0;
  for (let i = esPdf ? 0 : Math.max(0, f.filaInicio - 1); i < filas.length; i++) {
    const fila = filas[i];
    const numero = i + 1;
    if (!fila.some((c) => textoCelda(c) !== '')) continue;
    // PDF: encabezados, pies, «Saldo anterior» y totales no tienen fecha; se omiten (se avisan los que traen importe)
    if (esPdf && !fechaCelda(col(fila, f.columnaFecha), f.formatoFecha)) {
      const montos = f.modoImporte === 'IMPORTE_CON_SIGNO' ? [col(fila, f.columnaImporte)] : [col(fila, f.columnaDebito), col(fila, f.columnaCredito)];
      if (montos.some((m) => { const v = importeCelda(m, f.separadorDecimal); return v !== null && v !== 'invalido' && !v.isZero(); })) sinFecha++;
      continue;
    }
    let importe: Dec | null;
    if (f.modoImporte === 'IMPORTE_CON_SIGNO') {
      const v = importeCelda(col(fila, f.columnaImporte), f.separadorDecimal);
      if (v === 'invalido') {
        errores.push({ fila: numero, mensaje: 'Importe inválido' });
        continue;
      }
      importe = v;
    } else {
      const deb = importeCelda(col(fila, f.columnaDebito), f.separadorDecimal);
      const cred = importeCelda(col(fila, f.columnaCredito), f.separadorDecimal);
      if (deb === 'invalido' || cred === 'invalido') {
        errores.push({ fila: numero, mensaje: 'Importe inválido' });
        continue;
      }
      importe = deb === null && cred === null ? null : (cred ?? new D(0)).minus((deb ?? new D(0)).abs());
    }
    // Sin importe: fila de título o de pie ("Total", "Saldo final"); se omite sin validar la fecha
    if (importe === null || importe.isZero()) {
      omitidas++;
      continue;
    }
    const fecha = fechaCelda(col(fila, f.columnaFecha), f.formatoFecha);
    if (!fecha) {
      errores.push({ fila: numero, mensaje: 'Fecha inválida' });
      continue;
    }
    let saldo: Dec | null = null;
    if (f.columnaSaldo) {
      const s = importeCelda(col(fila, f.columnaSaldo), f.separadorDecimal);
      saldo = s === 'invalido' ? null : s;
    }
    lineas.push({
      fila: numero, fecha, concepto: textoCelda(col(fila, f.columnaConcepto)).replace(/\s+/g, ' '),
      referencia: textoCelda(col(fila, f.columnaReferencia)) || null, importe, saldo,
    });
  }
  if (f.columnaSaldo)
    for (let i = 1; i < lineas.length; i++) {
      const a = lineas[i - 1];
      const b = lineas[i];
      if (a.saldo && b.saldo && !a.saldo.plus(b.importe).eq(b.saldo)) {
        advertencias.push(`El saldo de la fila ${b.fila} no coincide: revise el formato`);
        break;
      }
    }
  if (omitidas) advertencias.push(`Se omitieron ${omitidas} filas vacías o con importe cero`);
  if (sinFecha) advertencias.push(`Se omitieron ${sinFecha} renglones del PDF sin fecha`);
  return { lineas, errores, advertencias };
}

/** Filas crudas de un CSV o XLSX (E114: también para los archivos de liquidación de tarjeta). */
export async function leerFilas(archivo: Buffer, tipoArchivo: 'CSV' | 'XLSX', separador: string | null, hoja: string | null): Promise<Celda[][]> {
  return tipoArchivo === 'CSV' ? leerCsv(decodificar(archivo), separador ?? ';') : leerXlsx(archivo, hoja);
}
