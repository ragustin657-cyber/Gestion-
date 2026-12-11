import { z } from 'zod';
import { normalizarCuit, validarCuit } from '@gestion/shared';
import { zFecha, zMotivo } from '../../compras/comun';
import { zTexto, zTextoOpcional } from '../../comun/esquemas';

export const zImporte = z.number({ required_error: 'Campo obligatorio' }).gt(0, 'Debe ser mayor a cero').finite();
export const zId = z.string().uuid('Valor inválido');
export const zIds = z.array(zId);
export const esquemaAnular = z.object({ motivo: zMotivo });

const zCuitOpcional = z
  .string()
  .trim()
  .optional()
  .nullable()
  .refine((s) => !s || validarCuit(s), 'CUIT inválido')
  .transform((s) => (s ? normalizarCuit(s) : ''));

export const esquemaChequeIngreso = z.object({
  tipo: z.enum(['FISICO', 'ECHEQ']),
  banco: zTexto,
  numero: zTexto,
  libradorNombre: zTexto,
  libradorCuit: zCuitOpcional,
  fechaEmision: zFecha,
  fechaPago: zFecha,
  importe: zImporte,
});

export const esquemaIngreso = z.object({
  fecha: zFecha,
  cajaId: zId,
  origen: z.enum(['CLIENTE', 'OTRO']),
  terceroId: zId.nullish(),
  cuentaContableId: zId.nullish(),
  concepto: zTexto,
  efectivo: z.object({ importe: zImporte }).nullish(),
  cheques: z.array(esquemaChequeIngreso).default([]),
  transferencias: z.array(z.object({ cuentaBancariaId: zId, fecha: zFecha, referencia: zTextoOpcional, importe: zImporte })).default([]),
  cupones: z.array(z.object({ tarjetaId: zId, lote: z.string().trim().max(20).nullish(), numero: z.string().trim().max(30).nullish(), cuotas: z.number().int().min(1).max(60).nullish(), importe: zImporte })).default([]),
});
/** Los cupones son opcionales para quien arma el ingreso desde código (recibos, demo). */
export type DatosIngreso = Omit<z.infer<typeof esquemaIngreso>, 'cupones'> & { cupones?: z.infer<typeof esquemaIngreso>['cupones'] };

export const esquemaTraslado = z.object({
  fecha: zFecha,
  cajaOrigenId: zId,
  cajaDestinoId: zId,
  cheques: zIds.default([]),
  efectivo: z.object({ importe: zImporte }).nullish(),
  observaciones: zTextoOpcional,
});
export type DatosTraslado = z.infer<typeof esquemaTraslado>;

export const esquemaRecepcion = z.object({
  fecha: zFecha.optional(),
  items: z.array(z.object({ itemId: zId, aceptado: z.boolean(), motivo: zTextoOpcional })).min(1, 'Indique la decisión de cada ítem'),
});
export type DatosRecepcion = z.infer<typeof esquemaRecepcion>;

export const esquemaDeposito = z.object({
  fecha: zFecha,
  cajaId: zId,
  cuentaBancariaId: zId,
  boleta: zTextoOpcional,
  cheques: zIds.default([]),
  efectivo: z.object({ importe: zImporte }).nullish(),
});
export type DatosDeposito = z.infer<typeof esquemaDeposito>;

export const esquemaAcreditacion = z.object({ fecha: zFecha, cheques: zIds.default([]), transferencias: zIds.default([]) });
export type DatosAcreditacion = z.infer<typeof esquemaAcreditacion>;

export const esquemaRechazo = z.object({
  fecha: zFecha,
  motivo: zMotivo,
  gastos: z.number().min(0, 'No puede ser negativo').finite().nullish(),
});
export type DatosRechazo = z.infer<typeof esquemaRechazo>;

export const esquemaDevolucion = z.object({ fecha: zFecha, observaciones: zTextoOpcional });
export type DatosDevolucion = z.infer<typeof esquemaDevolucion>;

export const esquemaDebito = z.object({ fecha: zFecha, cheques: zIds.min(1, 'Indique los cheques a debitar') });
export type DatosDebito = z.infer<typeof esquemaDebito>;

export const esquemaMovimientoBancario = z.object({
  fecha: zFecha,
  cuentaBancariaId: zId,
  tipo: z.enum(['GASTO', 'INGRESO']),
  cuentaContableId: zId,
  concepto: zTexto,
  importe: zImporte,
});
export type DatosMovimientoBancario = z.infer<typeof esquemaMovimientoBancario>;

const zExtremo = z
  .object({ cuentaBancariaId: zId.nullish(), cajaId: zId.nullish() })
  .refine((e) => !!e.cuentaBancariaId !== !!e.cajaId, 'Indique una cuenta bancaria o una caja');
export const esquemaTransferenciaInterna = z.object({
  fecha: zFecha,
  origen: zExtremo,
  destino: zExtremo,
  importeOrigen: zImporte,
  importeDestino: zImporte,
  concepto: zTextoOpcional,
});
export type DatosTransferenciaInterna = z.infer<typeof esquemaTransferenciaInterna>;

export const esquemaMovimientoCaja = z.object({
  fecha: zFecha,
  cajaId: zId,
  tipo: z.enum(['INGRESO', 'EGRESO']),
  cuentaContableId: zId,
  concepto: zTexto,
  importe: zImporte,
});
export type DatosMovimientoCaja = z.infer<typeof esquemaMovimientoCaja>;

export const esquemaArqueo = z.object({
  fecha: zFecha,
  cajaId: zId,
  contado: z.number({ required_error: 'Campo obligatorio' }).min(0, 'No puede ser negativo').finite(),
  motivo: zTextoOpcional,
  cierra: z.boolean().optional(),
  denominaciones: z.array(z.object({
    valor: z.number().positive('Debe ser mayor a cero').finite(),
    cantidad: z.number().int('Debe ser un número entero').min(0, 'No puede ser negativo'),
  })).max(50).nullish(),
});
export type DatosArqueo = z.infer<typeof esquemaArqueo>;

export const esquemaMotivoReapertura = z.object({ motivo: zMotivo });

export const esquemaRendicion = z.object({
  cajaId: zId,
  fecha: zFecha,
  renglones: z.array(z.object({
    fecha: zFecha,
    cuentaContableId: zId,
    concepto: zTexto,
    proveedor: zTextoOpcional,
    comprobante: zTextoOpcional,
    importe: zImporte,
  })).min(1, 'Cargue al menos un gasto').max(200),
});
export type DatosRendicion = z.infer<typeof esquemaRendicion>;

export const esquemaReposicion = z.object({ fecha: zFecha, origen: zExtremo });
export type DatosReposicion = z.infer<typeof esquemaReposicion>;
