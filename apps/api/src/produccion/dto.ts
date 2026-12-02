import { z } from 'zod';
import { zFecha } from '../compras/comun';
import { zLotesEntrada, zLotesSalida, zSeries } from '../stock/documentos/dto';

const positivo = (msj: string) => z.number().positive(msj);

/** E63: fórmula (spec §2). */
export const esquemaFormula = z.object({
  articuloId: z.string().uuid('Indique el producto'),
  cantidadBase: positivo('La cantidad base debe ser mayor que cero').default(1),
  costoConversion: z.number().min(0, 'No puede ser negativo').default(0),
  cuentaConversionId: z.string().uuid('Valor inválido').nullish(),
  observaciones: z.string().trim().max(500).nullish(),
  renglones: z.array(z.object({
    articuloId: z.string().uuid('Indique el insumo'),
    cantidad: positivo('La cantidad debe ser mayor que cero'),
    mermaPct: z.number().min(0, 'No puede ser negativo').max(1000).default(0),
  })).min(1, 'La fórmula debe tener al menos un insumo'),
});
export type DatosFormula = z.infer<typeof esquemaFormula>;
export const esquemaActiva = z.object({ activa: z.boolean() });

/** E63: orden de producción (spec §3). */
export const esquemaOrden = z.object({
  articuloId: z.string().uuid('Indique el producto'),
  cantidad: positivo('La cantidad debe ser mayor que cero'),
  fecha: zFecha,
  depositoInsumosId: z.string().uuid('Indique el depósito de los insumos'),
  depositoProductoId: z.string().uuid('Valor inválido').nullish(),
  observaciones: z.string().trim().max(500).nullish(),
  renglones: z.array(z.object({ articuloId: z.string().uuid('Indique el insumo'), cantidadPorUnidad: positivo('La cantidad debe ser mayor que cero') })).nullish(),
});
export type DatosOrden = z.infer<typeof esquemaOrden>;
export const esquemaMotivo = z.object({ motivo: z.string().trim().min(1, 'Indique el motivo') });

/** E63: terminación de una parte (spec §3). */
export const esquemaTerminar = z.object({
  fecha: zFecha,
  cantidad: positivo('La cantidad debe ser mayor que cero'),
  insumos: z.array(z.object({ articuloId: z.string().uuid('Valor inválido'), cantidad: z.number().min(0).nullish(), lotes: zLotesSalida, series: zSeries })).nullish(),
  lotes: zLotesEntrada,
  series: zSeries,
});
export type DatosTerminar = z.infer<typeof esquemaTerminar>;
