import { z } from 'zod';
import { zFecha } from '../compras/comun';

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
