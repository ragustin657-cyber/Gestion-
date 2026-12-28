import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase, otroUsuario, sesion } from './helpers';

/** Entrega 158: pruebas que faltaban de la entrega 123 (empresa administrada solo por superadmin y reactivación). */
describe('usuarios: administradores (E158)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  it('una empresa administrada solo por un superadmin admite cambiar y desactivar a sus usuarios', async () => {
    const s = await sesion(app, prisma, { superadmin: true, permisos: ['rol.administrar', 'usuario.administrar'] });
    const otro = await otroUsuario(app, prisma, s.empresa.id, []);
    const rolSin = await prisma.rol.create({ data: { empresaId: s.empresa.id, nombre: 'Sin admin', permisos: [] } });
    // nadie que no sea superadmin administraba antes: el cambio no deja «sin administradores» lo que ya no tenía
    expect((await s.http.patch(`/api/usuarios/${otro.usuario.id}`, { rolId: rolSin.id })).status).toBe(200);
    expect((await s.http.patch(`/api/usuarios/${otro.usuario.id}`, { activo: false })).status).toBe(200);
    // el superadmin no cuenta como administrador: el único usuario común con el permiso no se desactiva
    const admin = await otroUsuario(app, prisma, s.empresa.id, ['usuario.administrar']);
    const des = await s.http.patch(`/api/usuarios/${admin.usuario.id}`, { activo: false });
    expect([des.status, des.body.message]).toEqual([400, 'Ningún usuario activo quedaría con el permiso usuario.administrar: asígnelo antes a otro usuario']);
  });

  it('el último administrador no se desactiva, pero un usuario desactivado se reactiva', async () => {
    const s = await sesion(app, prisma, { permisos: ['rol.administrar', 'usuario.administrar'] });
    const otro = await otroUsuario(app, prisma, s.empresa.id, ['rol.administrar', 'usuario.administrar']);
    expect((await s.http.patch(`/api/usuarios/${otro.usuario.id}`, { activo: false })).status).toBe(200);
    const yo = await s.http.patch(`/api/usuarios/${s.usuario.id}`, { activo: false });
    expect([yo.status, yo.body.message]).toEqual([400, 'Ningún usuario activo quedaría con el permiso rol.administrar: asígnelo antes a otro usuario']);
    const re = await s.http.patch(`/api/usuarios/${otro.usuario.id}`, { activo: true });
    expect([re.status, re.body.activo]).toEqual([200, true]);
    // con el otro reactivado ya se puede desactivar el primero
    expect((await s.http.patch(`/api/usuarios/${s.usuario.id}`, { activo: false })).status).toBe(200);
  });
});
