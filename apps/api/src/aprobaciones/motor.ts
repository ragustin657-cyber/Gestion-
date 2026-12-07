import { Prisma } from '@prisma/client';
import { Circuito, NivelCircuito, NivelConfig, TramoConfig } from './tipos';

/** Sin tramos configurados: una firma de cualquiera con el permiso (el monto límite 0 de antes). */
const NIVEL_UNICO: NivelConfig = { nombre: 'Aprobación', rolIds: [] };

/**
 * E68: circuito que le toca a un total en pesos; `null` = se aprueba sola.
 * El tramo es el de mayor "desde" que el total supera; un "desde" 0 toma cualquier total.
 */
export function circuitoPara(tramos: TramoConfig[], totalPesos: Prisma.Decimal): Circuito | null {
  if (!tramos.length) return [{ ...NIVEL_UNICO }];
  const orden = [...tramos].sort((a, b) => new Prisma.Decimal(a.desde).comparedTo(b.desde));
  let elegido: TramoConfig | null = null;
  for (const t of orden) {
    const desde = new Prisma.Decimal(t.desde);
    if (desde.isZero() || totalPesos.gt(desde)) elegido = t;
  }
  return elegido ? elegido.niveles.map((n) => ({ nombre: n.nombre, rolIds: [...n.rolIds] })) : null;
}

/** Índice del primer nivel sin firmar; -1 si están todos firmados. */
export const nivelActual = (c: Circuito): number => c.findIndex((n) => !n.firmadoPor);

/** Usuario activo de la empresa que podría firmar. */
export type Candidato = { usuarioId: string; rolId: string; permisos: string[]; superadmin: boolean };

const cumple = (c: Candidato, nivel: NivelCircuito, permiso: string) =>
  c.superadmin || (c.permisos.includes(permiso) && (!nivel.rolIds.length || nivel.rolIds.includes(c.rolId)));

/**
 * E68: si `usuario` puede firmar el nivel actual. Nadie firma su propia orden ni dos niveles,
 * salvo que no quede nadie más que cumpla el nivel (queda como autoaprobación).
 */
export function puedeFirmar(a: { circuito: Circuito; creadoPor: string; usuario: Candidato; candidatos: Candidato[]; permiso: string }): { puede: boolean; autoaprobacion: boolean; motivo?: string } {
  const i = nivelActual(a.circuito);
  if (i < 0) return { puede: false, autoaprobacion: false, motivo: 'La orden no está pendiente de aprobación' };
  const configurado = a.circuito[i];
  // Si nadie tiene el rol del nivel, vale como nivel sin roles: la orden no queda trabada
  const nivel = a.candidatos.some((c) => cumple(c, configurado, a.permiso)) ? configurado : { ...configurado, rolIds: [] };
  if (!cumple(a.usuario, nivel, a.permiso)) return { puede: false, autoaprobacion: false, motivo: 'No le corresponde firmar este nivel' };
  const firmantes = new Set(a.circuito.map((n) => n.firmadoPor).filter((x): x is string => !!x));
  const excluido = (id: string) => id === a.creadoPor || firmantes.has(id);
  if (!excluido(a.usuario.usuarioId)) return { puede: true, autoaprobacion: false };
  const otros = a.candidatos.some((c) => !excluido(c.usuarioId) && cumple(c, nivel, a.permiso));
  if (!otros) return { puede: true, autoaprobacion: true };
  return {
    puede: false, autoaprobacion: false,
    motivo: a.usuario.usuarioId === a.creadoPor ? 'No puede aprobar una orden creada por usted' : 'Ya firmó otro nivel de esta orden',
  };
}
