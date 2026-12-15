import { z } from 'zod';

export const esquemaVendedor = z.object({
  nombre: z.string().trim().min(1).max(80),
  tipo: z.enum(['EMPLEADO', 'EXTERNO']),
  porcentaje: z.number().min(0, 'El porcentaje debe estar entre 0 y 100').max(100, 'El porcentaje debe estar entre 0 y 100'),
  baseComision: z.enum(['NETO', 'MARGEN']).optional(),
  momentoComision: z.enum(['COBRADO', 'FACTURADO']).optional(),
  /** E109: tramos de la escala; si no viene, se conservan los que tenía */
  escalas: z.array(z.object({ desde: z.number(), porcentaje: z.number() })).max(20).optional(),
  empleadoId: z.string().uuid().nullish(),
  proveedorId: z.string().uuid().nullish(),
  activo: z.boolean().optional(),
});
export type DatosVendedor = z.infer<typeof esquemaVendedor>;

export const esquemaObjetivo = z.object({
  vendedorId: z.string().uuid(),
  anio: z.number().int().min(2000),
  mes: z.number().int().min(1).max(12),
  monto: z.number().positive('El monto del objetivo debe ser mayor que cero'),
  premio: z.number().positive('El premio debe ser mayor que cero'),
});
export type DatosObjetivo = z.infer<typeof esquemaObjetivo>;
