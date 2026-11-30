import { z } from 'zod';
import { zFecha } from '../../compras/comun';

const cantidad = z.number().positive('La cantidad debe ser mayor que cero');
// E61: lotes o números de serie del renglón
export const zLotesEntrada = z.array(z.object({ codigo: z.string().trim().min(1, 'Indique el lote').max(60), vencimiento: zFecha.nullish(), cantidad })).nullish();
export const zLotesSalida = z.array(z.object({ loteId: z.string().uuid('Valor inválido'), cantidad })).nullish();
export const zSeries = z.array(z.string().trim().min(1).max(80)).nullish();
const base = { fecha: zFecha, depositoId: z.string().uuid('Indique el depósito'), observaciones: z.string().trim().max(500).nullish() };

export const esquemaDocumento = z.discriminatedUnion('tipo', [
  z.object({ tipo: z.literal('TRANSFERENCIA'), ...base, depositoDestinoId: z.string().uuid('Indique el depósito de destino'), renglones: z.array(z.object({ articuloId: z.string().uuid(), cantidad, lotes: zLotesSalida, series: zSeries })).min(1) }),
  z.object({
    tipo: z.literal('INVENTARIO'), ...base,
    renglones: z.array(z.object({
      articuloId: z.string().uuid(), cantidadContada: z.number().min(0),
      // E61b: lotes contados (existentes por id o nuevos por código) o series contadas
      lotes: z.array(z.object({ loteId: z.string().uuid().nullish(), codigo: z.string().trim().min(1).max(60).nullish(), vencimiento: zFecha.nullish(), cantidadContada: z.number().min(0) })).nullish(),
      series: zSeries,
    })).min(1),
  }),
  z.object({
    tipo: z.literal('INICIAL'), ...base, conAsiento: z.boolean().default(true), cuentaContableId: z.string().uuid().nullish(),
    renglones: z.array(z.object({ articuloId: z.string().uuid(), cantidad, costoUnitario: z.number().min(0), lotes: zLotesEntrada, series: zSeries })).min(1),
  }),
  z.object({ tipo: z.literal('SALIDA'), ...base, cuentaContableId: z.string().uuid().nullish(), renglones: z.array(z.object({ articuloId: z.string().uuid(), cantidad, lotes: zLotesSalida, series: zSeries })).min(1) }),
]);
export type DatosDocumento = z.infer<typeof esquemaDocumento>;
export const esquemaAnulacion = z.object({ motivo: z.string().trim().min(1, 'Indique el motivo') });
