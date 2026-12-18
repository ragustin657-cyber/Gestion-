import { zFechaIso } from '../comun/esquemas';
import { z } from 'zod';

export const esquemaConfigCorreo = z.object({
  servidor: z.string().trim().min(1).max(200),
  puerto: z.number().int().refine((p) => [25, 465, 587, 2525].includes(p), 'Puerto de correo inválido: use 25, 465, 587 o 2525').default(587),
  seguro: z.boolean().default(false),
  usuario: z.string().trim().min(1).max(200),
  clave: z.string().max(500).nullish(),
  remitenteNombre: z.string().trim().min(1).max(100),
  remitenteEmail: z.string().trim().email('Email inválido'),
  asunto: z.string().trim().min(1).max(200),
  cuerpo: z.string().trim().min(1).max(5000),
  // E117
  asuntoComprobante: z.string().trim().max(200).nullish(),
  cuerpoComprobante: z.string().trim().max(5000).nullish(),
  asuntoRecibo: z.string().trim().max(200).nullish(),
  cuerpoRecibo: z.string().trim().max(5000).nullish(),
  // E120: sin el campo no se cambia lo guardado
  confirmacionLectura: z.boolean().optional(),
  pausaMasivoSeg: z.number().int().min(0, 'La pausa va de 0 a 10 segundos').max(10, 'La pausa va de 0 a 10 segundos').optional(),
});
export type DatosConfigCorreo = z.infer<typeof esquemaConfigCorreo>;
export const esquemaPrueba = z.object({ destinatario: z.string().trim().email('Email inválido') });
export const esquemaEnviados = z.object({
  tipo: z.enum(['PRUEBA', 'RESUMEN_CUENTA', 'COMPROBANTE', 'RECIBO', 'INFORME']).optional(),
  desde: zFechaIso.optional(), hasta: zFechaIso.optional(),
  pagina: z.coerce.number().int().min(1).default(1),
});
