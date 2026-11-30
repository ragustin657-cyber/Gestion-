import { zLotesSalida, zSeries } from '../../stock/documentos/dto';
import { z } from 'zod';
import { zFecha } from '../../compras/comun';
import { esquemaTraslado } from './cot/traslado';

export const esquemaRemito = z.object({
  terceroId: z.string().uuid('Valor inválido'),
  puntoVentaId: z.string().uuid('Indique el punto de venta'),
  fecha: zFecha,
  depositoId: z.string().uuid().nullish(),
  observaciones: z.string().trim().max(1000).nullish(),
  traslado: esquemaTraslado.nullish(),
  renglones: z.array(z.object({
    pedidoRenglonId: z.string().uuid().nullish(),
    articuloId: z.string().uuid().nullish(),
    descripcion: z.string().trim().min(1).nullish(),
    cantidad: z.number().gt(0, 'Debe ser mayor a cero'),
    // E61: lotes o números de serie (sin lotes: la propuesta FEFO)
    lotes: zLotesSalida,
    series: zSeries,
  })).min(1, 'El remito debe tener al menos un renglón'),
}).superRefine((d, ctx) => d.renglones.forEach((r, i) => {
  if (!r.pedidoRenglonId && !r.descripcion) ctx.addIssue({ code: 'custom', path: ['renglones', i, 'descripcion'], message: 'Campo obligatorio' });
}));
export type DatosRemito = z.infer<typeof esquemaRemito>;
export const esquemaAnulacionRemito = z.object({ motivo: z.string().trim().min(1, 'Indique el motivo') });

/** E54: remito de devolución desde renglones de remitos de entrega del cliente. */
export const esquemaDevolucion = z.object({
  terceroId: z.string().uuid('Valor inválido'),
  puntoVentaId: z.string().uuid('Indique el punto de venta'),
  fecha: zFecha,
  observaciones: z.string().trim().max(1000).nullish(),
  traslado: esquemaTraslado.nullish(),
  renglones: z.array(z.object({ remitoRenglonOrigenId: z.string().uuid('Valor inválido'), cantidad: z.number().gt(0, 'Debe ser mayor a cero'), lotes: zLotesSalida, series: zSeries })).min(1, 'La devolución debe tener al menos un renglón'),
});
export type DatosDevolucion = z.infer<typeof esquemaDevolucion>;
