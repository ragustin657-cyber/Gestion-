import { z } from 'zod';

const tasa = z.number().refine((n) => Number.isFinite(n) && n > 0 && n <= 100 && Number(n.toFixed(2)) === n, 'Tasa inválida');

export const esquemaConfigIntereses = z.object({
  tasaMensual: tasa,
  descripcion: z.string().trim().min(1).max(100).optional(),
  tramos: z.array(z.object({ desdeDias: z.number().int().min(1).max(3650), tasaMensual: tasa })).max(10, 'Hasta 10 tramos')
    .refine((ts) => new Set(ts.map((t) => t.desdeDias)).size === ts.length, 'Tramos con días repetidos').optional(),
  compuesto: z.boolean().optional(),
  chequesRechazados: z.boolean().optional(),
});
export type DatosConfigIntereses = z.infer<typeof esquemaConfigIntereses>;

export const esquemaLiquidarIntereses = z.object({ anio: z.number().int(), mes: z.number().int().min(1).max(12), excluir: z.array(z.string().uuid()).default([]) });
