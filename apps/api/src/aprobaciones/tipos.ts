import { z } from 'zod';
import { zTexto } from '../comun/esquemas';

/** E68: nivel de firma de un tramo; sin roles lo firma cualquiera con el permiso de aprobar. */
export type NivelConfig = { nombre: string; rolIds: string[] };
export type TramoConfig = { desde: string; niveles: NivelConfig[] };
/** Nivel del circuito de una orden, con su firma si ya la tiene. */
export type NivelCircuito = NivelConfig & { firmadoPor?: string; firmadoEn?: string; autoaprobacion?: boolean };
export type Circuito = NivelCircuito[];

export const esquemaTramos = z.object({
  tramos: z.array(z.object({
    desde: z.number().min(0, 'No puede ser negativo'),
    niveles: z.array(z.object({ nombre: zTexto, rolIds: z.array(z.string().uuid('Rol inválido')) })).min(1, 'Cada tramo necesita al menos un nivel'),
  })),
});
export type DatosTramos = z.infer<typeof esquemaTramos>;
