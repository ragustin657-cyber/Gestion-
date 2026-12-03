import { z } from 'zod';
import type { Valor } from '../../impuestos/formato/campos';
import { archivo, CampoSeparado, linea, lineaSeparada } from '../../impuestos/formato/escritor';
import type { Campo } from '../../impuestos/formato/campos';

/** Datos que puede escribir la cabecera o el pie del archivo de pagos (E65). */
export const DATOS_CABECERA = ['CUIT_EMPRESA', 'RAZON_SOCIAL_EMPRESA', 'CBU_ORIGEN', 'CUENTA_ORIGEN', 'FECHA_PAGO', 'NUMERO_LOTE', 'CANTIDAD', 'IMPORTE_TOTAL', 'FECHA_GENERACION', 'FIJO'] as const;
/** Datos que puede escribir cada línea de detalle (una por orden de pago). */
export const DATOS_DETALLE = ['NUMERO_REGISTRO', 'CUIT_PROVEEDOR', 'RAZON_SOCIAL_PROVEEDOR', 'CBU_PROVEEDOR', 'ALIAS_PROVEEDOR', 'IMPORTE', 'NUMERO_OP', 'REFERENCIA', 'FECHA_PAGO', 'EMAIL_PROVEEDOR', 'FIJO'] as const;
export type DatoCabecera = (typeof DATOS_CABECERA)[number];
export type DatoDetalle = (typeof DATOS_DETALLE)[number];
export const SEPARADORES = [';', ',', '|', '\t'] as const;

export interface CampoFormato {
  dato: string;
  tipo: 'NUM' | 'TXT' | 'IMPORTE' | 'FECHA' | 'FIJO';
  largo?: number;
  formato?: 'AAAAMMDD' | 'DD/MM/AAAA' | 'DDMMAAAA';
  decimales?: number;
  separadorDecimal?: '' | ',' | '.';
  valor?: string;
}

export interface FormatoPago {
  tipo: 'ANCHO_FIJO' | 'SEPARADO';
  separador: string | null;
  extension: 'txt' | 'csv';
  cabecera: CampoFormato[];
  detalle: CampoFormato[];
  pie: CampoFormato[];
}

export interface DatosArchivo {
  empresa: { cuit: string; razonSocial: string };
  cuenta: { cbu: string; numero: string };
  fechaPago: Date;
  numeroLote: number;
  generado: Date;
  renglones: { cuit: string; razonSocial: string; cbu: string; alias: string | null; email: string | null; importe: string; numeroOp: number }[];
}

/** Separador decimal efectivo: sin indicar, nada en ancho fijo y coma en separados. */
const separadorDecimal = (f: Pick<FormatoPago, 'tipo'>, c: CampoFormato) => c.separadorDecimal ?? (f.tipo === 'ANCHO_FIJO' ? '' : ',');

const campo = z.object({
  dato: z.string(),
  tipo: z.enum(['NUM', 'TXT', 'IMPORTE', 'FECHA', 'FIJO']),
  largo: z.number().int().min(1, 'El largo debe ser mayor que 0').max(500).optional(),
  formato: z.enum(['AAAAMMDD', 'DD/MM/AAAA', 'DDMMAAAA']).optional(),
  decimales: z.number().int().min(0).max(4).optional(),
  separadorDecimal: z.enum(['', ',', '.']).optional(),
  valor: z.string().max(500).optional(),
});

export const esquemaFormatoPago = z
  .object({
    tipo: z.enum(['ANCHO_FIJO', 'SEPARADO']),
    separador: z.string().nullable().optional().transform((v) => v ?? null),
    extension: z.enum(['txt', 'csv']),
    cabecera: z.array(campo).max(50),
    detalle: z.array(campo).min(1, 'El detalle necesita al menos un campo').max(50),
    pie: z.array(campo).max(50),
  })
  .superRefine((f, ctx) => {
    if (f.tipo === 'SEPARADO' && !SEPARADORES.includes(f.separador as never))
      ctx.addIssue({ code: 'custom', path: ['separador'], message: 'Elija el separador: punto y coma, coma, barra o tabulador' });
    const secciones = [['cabecera', DATOS_CABECERA], ['detalle', DATOS_DETALLE], ['pie', DATOS_CABECERA]] as const;
    for (const [seccion, datos] of secciones)
      f[seccion].forEach((c, i) => {
        const path = [seccion, i];
        if (!(datos as readonly string[]).includes(c.dato)) ctx.addIssue({ code: 'custom', path: [...path, 'dato'], message: `El dato ${c.dato} no se puede usar en ${seccion === 'detalle' ? 'el detalle' : `la ${seccion}`}` });
        if (f.tipo === 'ANCHO_FIJO' && c.largo === undefined) ctx.addIssue({ code: 'custom', path: [...path, 'largo'], message: 'En ancho fijo todos los campos llevan largo' });
        if (c.tipo === 'FIJO' && (c.valor === undefined || c.valor === '')) ctx.addIssue({ code: 'custom', path: [...path, 'valor'], message: 'Indique el valor fijo' });
        if ((c.dato === 'FIJO') !== (c.tipo === 'FIJO')) ctx.addIssue({ code: 'custom', path: [...path, 'tipo'], message: 'El texto fijo usa el tipo FIJO' });
        if (c.tipo === 'IMPORTE' && f.tipo === 'SEPARADO' && separadorDecimal(f, c) === f.separador)
          ctx.addIssue({ code: 'custom', path: [...path, 'separadorDecimal'], message: 'El separador decimal no puede ser el separador del archivo' });
      });
  });

const referencia = (numeroOp: number) => `0001-${String(numeroOp).padStart(8, '0')}`;

function aCampo(f: FormatoPago, c: CampoFormato): CampoSeparado {
  const base = { nombre: c.dato, largo: c.largo };
  switch (c.tipo) {
    case 'FIJO':
      return { ...base, tipo: 'FIJO', valor: c.valor ?? '' };
    case 'IMPORTE':
      return { ...base, tipo: 'IMPORTE', decimales: c.decimales ?? 2, separador: separadorDecimal(f, c) };
    case 'FECHA':
      return { ...base, tipo: 'FECHA', formato: c.formato ?? 'AAAAMMDD' };
    default:
      return { ...base, tipo: c.tipo };
  }
}

function escribir(f: FormatoPago, campos: CampoFormato[], valores: Record<string, Valor>, registro: number | undefined, advertencias: string[]) {
  const cs = campos.map((c) => aCampo(f, c));
  const r = f.tipo === 'ANCHO_FIJO' ? linea(cs as Campo[], valores, registro) : lineaSeparada(cs, valores, f.separador!, registro);
  advertencias.push(...r.advertencias);
  return r.texto;
}

/** Arma el archivo de transferencias. ErrorFormato se propaga (nombra el campo y el registro). */
export function armarArchivo(f: FormatoPago, d: DatosArchivo): { contenido: Buffer; advertencias: string[] } {
  const advertencias: string[] = [];
  const total = d.renglones.reduce((s, r) => s + Math.round(Number(r.importe) * 100), 0);
  const generales: Record<string, Valor> = {
    CUIT_EMPRESA: d.empresa.cuit, RAZON_SOCIAL_EMPRESA: d.empresa.razonSocial, CBU_ORIGEN: d.cuenta.cbu, CUENTA_ORIGEN: d.cuenta.numero,
    FECHA_PAGO: d.fechaPago, NUMERO_LOTE: d.numeroLote, CANTIDAD: d.renglones.length, IMPORTE_TOTAL: (total / 100).toFixed(2), FECHA_GENERACION: d.generado,
  };
  const lineas: string[] = [];
  if (f.cabecera.length) lineas.push(escribir(f, f.cabecera, generales, undefined, advertencias));
  d.renglones.forEach((r, i) =>
    lineas.push(
      escribir(f, f.detalle, {
        NUMERO_REGISTRO: i + 1, CUIT_PROVEEDOR: r.cuit, RAZON_SOCIAL_PROVEEDOR: r.razonSocial, CBU_PROVEEDOR: r.cbu, ALIAS_PROVEEDOR: r.alias,
        IMPORTE: r.importe, NUMERO_OP: r.numeroOp, REFERENCIA: referencia(r.numeroOp), FECHA_PAGO: d.fechaPago, EMAIL_PROVEEDOR: r.email,
      }, i + 1, advertencias),
    ),
  );
  if (f.pie.length) lineas.push(escribir(f, f.pie, generales, undefined, advertencias));
  return { contenido: archivo(lineas), advertencias };
}

/** Formato de muestra: no es el de ningún banco; se ajusta al del banco elegido. */
export const FORMATO_EJEMPLO: FormatoPago = {
  tipo: 'ANCHO_FIJO', separador: null, extension: 'txt',
  cabecera: [
    { dato: 'FIJO', tipo: 'FIJO', largo: 1, valor: 'H' },
    { dato: 'CUIT_EMPRESA', tipo: 'NUM', largo: 11 },
    { dato: 'CBU_ORIGEN', tipo: 'NUM', largo: 22 },
    { dato: 'FECHA_PAGO', tipo: 'FECHA', largo: 8, formato: 'AAAAMMDD' },
    { dato: 'NUMERO_LOTE', tipo: 'NUM', largo: 6 },
  ],
  detalle: [
    { dato: 'FIJO', tipo: 'FIJO', largo: 1, valor: 'D' },
    { dato: 'NUMERO_REGISTRO', tipo: 'NUM', largo: 6 },
    { dato: 'CBU_PROVEEDOR', tipo: 'NUM', largo: 22 },
    { dato: 'CUIT_PROVEEDOR', tipo: 'NUM', largo: 11 },
    { dato: 'RAZON_SOCIAL_PROVEEDOR', tipo: 'TXT', largo: 30 },
    { dato: 'IMPORTE', tipo: 'IMPORTE', largo: 15, decimales: 2, separadorDecimal: '' },
    { dato: 'REFERENCIA', tipo: 'TXT', largo: 13 },
  ],
  pie: [
    { dato: 'FIJO', tipo: 'FIJO', largo: 1, valor: 'T' },
    { dato: 'CANTIDAD', tipo: 'NUM', largo: 6 },
    { dato: 'IMPORTE_TOTAL', tipo: 'IMPORTE', largo: 17, decimales: 2, separadorDecimal: '' },
  ],
};

/** Dos órdenes inventadas para la vista previa del formato. */
export const DATOS_EJEMPLO: DatosArchivo = {
  empresa: { cuit: '30712345678', razonSocial: 'Empresa de ejemplo SA' },
  cuenta: { cbu: '2850590940090418135201', numero: '123/4' },
  fechaPago: new Date('2026-12-05T00:00:00Z'),
  numeroLote: 1,
  generado: new Date('2026-12-04T00:00:00Z'),
  renglones: [
    { cuit: '20123456786', razonSocial: 'Proveedor Uno SRL', cbu: '0170099220000067797370', alias: 'PROVEEDOR.UNO', email: null, importe: '98000.00', numeroOp: 120 },
    { cuit: '27234567891', razonSocial: 'Proveedora Dos', cbu: '0720000788000035522648', alias: null, email: null, importe: '15430.50', numeroOp: 121 },
  ],
};
