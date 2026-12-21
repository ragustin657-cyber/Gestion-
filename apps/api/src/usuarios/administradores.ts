import { BadRequestException } from '@nestjs/common';

/** E123: permisos que no pueden quedar sin ningún usuario activo que los tenga (si no, nadie podría devolverlos). */
export const PERMISOS_ADMINISTRACION = ['rol.administrar', 'usuario.administrar'] as const;

type TxUsuarios = { usuarioEmpresa: { count(args: { where: object }): Promise<number> }; $queryRawUnsafe(q: string, ...v: unknown[]): Promise<unknown> };

/** Cuántos usuarios activos (no superadmin) de la empresa tienen cada permiso de administración. */
export async function contarAdministradores(tx: TxUsuarios, empresaId: string): Promise<Record<string, number>> {
  // Revisión E123: bloquea la empresa para que dos cambios simultáneos no la dejen sin administradores
  await tx.$queryRawUnsafe('SELECT id FROM "Empresa" WHERE id = $1::uuid FOR UPDATE', empresaId);
  const r: Record<string, number> = {};
  for (const p of PERMISOS_ADMINISTRACION) {
    r[p] = await tx.usuarioEmpresa.count({
      where: { empresaId, activo: true, usuario: { activo: true, superadmin: false }, rol: { permisos: { has: p } } },
    });
  }
  return r;
}

/** Rechaza el cambio si un permiso de administración que algún usuario tenía queda sin nadie. */
export async function verificarAdministradores(tx: TxUsuarios, empresaId: string, antes: Record<string, number>) {
  const despues = await contarAdministradores(tx, empresaId);
  for (const p of PERMISOS_ADMINISTRACION) {
    if (antes[p] > 0 && despues[p] === 0) {
      throw new BadRequestException(`Ningún usuario activo quedaría con el permiso ${p}: asígnelo antes a otro usuario`);
    }
  }
}
