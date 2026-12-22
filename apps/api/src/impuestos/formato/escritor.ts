import { Prisma } from '@prisma/client';
import type { Campo, Valor } from './campos';

const D = Prisma.Decimal;

export class ErrorFormato extends Error {
  constructor(readonly campo: string, readonly valor: Valor, mensaje: string) {
    super(mensaje);
    this.name = 'ErrorFormato';
  }
}

/** Sin diacríticos y solo ASCII imprimible (lo demás, espacio): lo que aceptan los aplicativos. */
export function sinAcentos(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\x20-\x7e]/g, ' ');
}

type FormatoFecha = 'AAAAMMDD' | 'DD/MM/AAAA' | 'DDMMAAAA';
const fecha = (v: Valor, formato: FormatoFecha) => {
  if (v === null || v === undefined || v === '') return formato === 'DD/MM/AAAA' ? ' '.repeat(10) : '00000000';
  const d = v instanceof Date ? v : new Date(`${String(v).slice(0, 10)}T00:00:00Z`);
  const [a, m, dia] = d.toISOString().slice(0, 10).split('-');
  return formato === 'AAAAMMDD' ? `${a}${m}${dia}` : formato === 'DDMMAAAA' ? `${dia}${m}${a}` : `${dia}/${m}/${a}`;
};

/** Campo de un archivo separado (E65): el largo es opcional; sin largo no se rellena. */
export type CampoSeparado = { [K in Campo['tipo']]: Omit<Extract<Campo, { tipo: K }>, 'largo'> & { largo?: number } }[Campo['tipo']];

/** Valor de un campo. Sin largo (solo en separados) no rellena ni recorta. */
function valorCampo(c: CampoSeparado, v: Valor, registro: number | undefined, advertencias: string[]): string {
  const largo = c.largo;
  const donde = `${registro ? ` del registro ${registro}` : ''}`;
  const desborde = (s: string) => new ErrorFormato(c.nombre, v, `El campo ${c.nombre}${largo !== undefined ? ` (${largo})` : ''}${donde} no admite el valor ${s}`);
  switch (c.tipo) {
    case 'FIJO': {
      // E134: un acento descompuesto (letra + tilde suelta) se compone, para que ocupe una posición y entre en latin1
      const valor = c.valor.normalize('NFC');
      return largo === undefined ? valor : valor.padEnd(largo).slice(0, largo);
    }
    case 'NUM': {
      const s = v === null || v === undefined || v === '' ? '0' : String(v).replace(/\D/g, '') || '0';
      if (largo === undefined) return s;
      if (s.length > largo) throw desborde(s);
      return s.padStart(largo, '0');
    }
    case 'TXT': {
      const s = sinAcentos(v === null || v === undefined ? '' : String(v));
      if (largo === undefined) return s;
      if (s.length > largo) advertencias.push(`El campo ${c.nombre} (${largo})${donde} se recortó`);
      return s.slice(0, largo).padEnd(largo);
    }
    case 'IMPORTE': {
      const n = new D(v === null || v === undefined || v === '' ? 0 : String(v));
      if (n.isNeg() && !c.signo) throw desborde(n.toString());
      const dec = c.decimales ?? 2;
      const fijo = n.abs().toFixed(dec);
      const s = c.separador === '' ? fijo.replace('.', '') : fijo.replace('.', c.separador);
      if (largo === undefined) return (n.isNeg() ? '-' : '') + s;
      // Con signo (E39): el negativo lleva '-' adelante y ocupa una posición
      const disponible = n.isNeg() ? largo - 1 : largo;
      if (s.length > disponible) throw desborde(s);
      return (n.isNeg() ? '-' : '') + s.padStart(disponible, '0');
    }
    case 'FECHA':
      return fecha(v, c.formato);
  }
}

/** Una línea según el diseño. NUM/IMPORTE que no entran lanzan ErrorFormato; TXT largos se recortan con advertencia. */
export function linea(campos: Campo[], valores: Record<string, Valor>, registro?: number): { texto: string; advertencias: string[] } {
  const advertencias: string[] = [];
  const partes = campos.map((c) => valorCampo(c, valores[c.nombre], registro, advertencias));
  const texto = partes.join('');
  const esperado = campos.reduce((s, c) => s + c.largo, 0);
  if (texto.length !== esperado) throw new ErrorFormato('linea', texto.length, `La línea mide ${texto.length} y debería medir ${esperado}`);
  return { texto, advertencias };
}

/** Una línea separada (E65): los textos no pueden contener el separador (se reemplaza por espacio). */
export function lineaSeparada(campos: CampoSeparado[], valores: Record<string, Valor>, separador: string, registro?: number): { texto: string; advertencias: string[] } {
  const advertencias: string[] = [];
  const partes = campos.map((c) => {
    const v = valores[c.nombre];
    const limpio = c.tipo === 'TXT' && typeof v === 'string' ? v.split(separador).join(' ') : v;
    return valorCampo(c, limpio, registro, advertencias);
  });
  return { texto: partes.join(separador), advertencias };
}

/** E124: caracteres fuera de latin1, de a uno (no cambia el largo de los campos fijos). */
const EQUIVALENTES_LATIN1: Record<string, string> = { '‘': "'", '’': "'", '‚': "'", '“': '"', '”': '"', '„': '"', '–': '-', '—': '-', '−': '-', '€': 'E', '…': '.', '•': '*', 'Ł': 'L', 'ł': 'l', 'Đ': 'D', 'đ': 'd', 'ı': 'i' };

/** Lleva un texto a latin1: cada carácter que no entra se cambia por un equivalente (o su letra base, o «?»). */
export function aLatin1(s: string): string {
  return s.replace(/[^\u0000-\u00ff]/gu, (ch) => {
    if (EQUIVALENTES_LATIN1[ch]) return EQUIVALENTES_LATIN1[ch];
    const base = ch.normalize('NFD')[0];
    return base && base.charCodeAt(0) <= 0xff && ch.length === 1 ? base : '?'.repeat(ch.length);
  });
}

/** Archivo latin1 con CRLF entre líneas y al final. */
export function archivo(lineas: string[]): Buffer {
  return Buffer.from(aLatin1(lineas.map((l) => `${l}\r\n`).join('')), 'latin1');
}
