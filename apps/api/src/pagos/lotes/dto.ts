import { z } from 'zod';
import { zFecha, zMotivo, zVersion } from '../../compras/comun';

export const esquemaGenerarLote = z.object({
  cuentaBancariaId: z.string().uuid('Valor inválido'),
  fechaPago: zFecha,
  ordenes: z
    .array(z.object({ id: z.string().uuid('Valor inválido'), version: z.number().int() }))
    .min(1, 'Elija al menos una orden de pago')
    .max(500)
    .refine((o) => new Set(o.map((x) => x.id)).size === o.length, 'Hay órdenes repetidas'),
});
export type DatosGenerarLote = z.infer<typeof esquemaGenerarLote>;

export const esquemaConfirmarLote = zVersion.extend({
  rechazadas: z
    .array(z.object({ ordenPagoId: z.string().uuid('Valor inválido'), motivo: zMotivo }))
    .default([])
    .refine((r) => new Set(r.map((x) => x.ordenPagoId)).size === r.length, 'Hay órdenes repetidas'),
});
export type DatosConfirmarLote = z.infer<typeof esquemaConfirmarLote>;
