import { z } from 'zod';
import { zFecha, zMotivo, zVersion } from '../../compras/comun';
import { zMonedaCodigo } from '../../monedas/habilitadas';

export const esquemaOP = z.object({
  terceroId: z.string().uuid(),
  fecha: zFecha,
  cotizacion: z.number().positive().nullish(),
  /** E118: moneda de la cotización cuando ningún comprobante la define (por defecto USD). */
  monedaCotizacion: zMonedaCodigo.nullish(),
  observaciones: z.string().trim().nullish(),
  imputaciones: z.array(z.object({ movimientoId: z.string().uuid(), importe: z.number().refine((n) => n !== 0, 'El importe no puede ser cero') })).default([]),
  anticipo: z.object({ monedaCodigo: zMonedaCodigo, importe: z.number().gt(0, 'Debe ser mayor a cero') }).nullish(),
  /** E129: versión leída al editar; si cambió, 409 (opcional para clientes viejos). */
  version: z.number().int().min(0).optional(),
});
export type DatosOP = z.infer<typeof esquemaOP>;
export const esquemaVersion = zVersion;
export const esquemaMotivo = zVersion.extend({ motivo: zMotivo });

export const esquemaPagar = zVersion.extend({
  fechaPago: zFecha,
  medios: z.array(z.object({
    tipo: z.enum(['TRANSFERENCIA', 'CHEQUE', 'EFECTIVO', 'CHEQUE_TERCERO', 'TARJETA_CORPORATIVA']),
    monedaCodigo: zMonedaCodigo.optional(),
    importe: z.number().gt(0, 'Debe ser mayor a cero').optional(),
    chequeId: z.string().uuid().nullish(),
    cuentaBancariaId: z.string().uuid().nullish(),
    cajaId: z.string().uuid().nullish(),
    chequeraId: z.string().uuid().nullish(),
    chequeNumero: z.string().trim().min(1).nullish(),
    chequeFechaPago: zFecha.nullish(),
    referencia: z.string().trim().nullish(),
    tarjetaCorporativaId: z.string().uuid().nullish(),
  }).superRefine((m, ctx) => {
    if (m.tipo === 'CHEQUE_TERCERO') {
      if (!m.chequeId) ctx.addIssue({ code: 'custom', path: ['chequeId'], message: 'Indique el cheque de terceros' });
      return;
    }
    if (!m.monedaCodigo) ctx.addIssue({ code: 'custom', path: ['monedaCodigo'], message: 'Campo obligatorio' });
    if (m.importe == null) ctx.addIssue({ code: 'custom', path: ['importe'], message: 'Campo obligatorio' });
  })).min(1, 'Indique al menos un medio de pago'),
});
export type DatosPagar = z.infer<typeof esquemaPagar>;
