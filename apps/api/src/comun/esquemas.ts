import { z } from 'zod';
import { esPermiso, normalizarCuit, validarCuit } from '@gestion/shared';

export const zCuit = z
  .string({ required_error: 'Campo obligatorio' })
  .refine(validarCuit, 'CUIT inválido')
  .transform(normalizarCuit);

export const zPermisos = z.array(z.string()).refine((ps) => ps.every(esPermiso), 'Permiso inexistente');

export const zPassword = z.string().min(8, 'La contraseña debe tener al menos 8 caracteres');

export const zTexto = z.string().trim().min(1);
export const zTextoOpcional = z.string().trim().optional().nullable();

/** Pulido E49: ids que llegan por query sin validar (un texto que no es UUID daría 500 en Postgres). */
export const esUuid = (s: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);

/** E119: fecha 'YYYY-MM-DD' que existe en el calendario (2026-02-30 no pasa). Queda como texto. */
export const zFechaIso = z
  .string({ required_error: 'Campo obligatorio' })
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha inválida')
  .refine((s) => {
    const d = new Date(`${s}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
  }, 'Fecha inválida');

/** E119: true si el texto es una fecha 'YYYY-MM-DD' que existe en el calendario. */
export const esFechaIso = (s: string | undefined | null): s is string => zFechaIso.safeParse(s).success;

/** Fecha 'YYYY-MM-DD' → Date a medianoche UTC. */
export const zFecha = zFechaIso.transform((s) => new Date(`${s}T00:00:00Z`));
