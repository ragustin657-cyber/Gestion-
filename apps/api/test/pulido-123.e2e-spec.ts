import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase, otroUsuario, sesion, sesionConPlan } from './helpers';

/** Entrega 123: pulido de contabilidad y administración. */
describe('pulido (123)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  it('no se puede dejar a la empresa sin nadie que administre roles o usuarios', async () => {
    const s = await sesion(app, prisma, { permisos: ['rol.administrar', 'usuario.administrar'] });
    const quitar = await s.http.patch(`/api/roles/${s.rol.id}`, { permisos: ['usuario.administrar'] });
    expect([quitar.status, quitar.body.message]).toEqual([400, 'Ningún usuario activo quedaría con el permiso rol.administrar: asígnelo antes a otro usuario']);
    expect((await prisma.rol.findUniqueOrThrow({ where: { id: s.rol.id } })).permisos).toContain('rol.administrar');
    // con otro administrador activo, sí
    const otro = await otroUsuario(app, prisma, s.empresa.id, ['rol.administrar', 'usuario.administrar']);
    expect((await s.http.patch(`/api/roles/${s.rol.id}`, { permisos: ['usuario.administrar'] })).status).toBe(200);
    // y ese otro no se puede desactivar ni cambiar a un rol sin el permiso
    const rolSin = await prisma.rol.create({ data: { empresaId: s.empresa.id, nombre: 'Sin admin', permisos: [] } });
    const des = await s.http.patch(`/api/usuarios/${otro.usuario.id}`, { activo: false });
    expect([des.status, des.body.message]).toEqual([400, 'Ningún usuario activo quedaría con el permiso rol.administrar: asígnelo antes a otro usuario']);
    expect((await s.http.patch(`/api/usuarios/${otro.usuario.id}`, { rolId: rolSin.id })).status).toBe(400);
    expect((await prisma.usuarioEmpresa.findFirstOrThrow({ where: { usuarioId: otro.usuario.id } })).activo).toBe(true);
  });

  it('dos administradores que se desactivan a la vez no dejan a la empresa sin ninguno', async () => {
    const s = await sesion(app, prisma, { permisos: ['rol.administrar', 'usuario.administrar'] });
    const otro = await otroUsuario(app, prisma, s.empresa.id, ['rol.administrar', 'usuario.administrar']);
    for (let i = 0; i < 5; i++) {
      const [a, b] = await Promise.all([
        s.http.patch(`/api/usuarios/${otro.usuario.id}`, { activo: false }),
        otro.http.patch(`/api/usuarios/${s.usuario.id}`, { activo: false }),
      ]);
      const activos = await prisma.usuarioEmpresa.count({ where: { empresaId: s.empresa.id, activo: true } });
      expect(activos).toBeGreaterThan(0);
      expect([a.status, b.status].filter((x) => x === 200)).toHaveLength(1);
      await prisma.usuarioEmpresa.updateMany({ where: { empresaId: s.empresa.id }, data: { activo: true } });
    }
  });

  it('una cuenta con movimientos o que es cuenta de ajuste no deja de ser imputable', async () => {
    const s = await sesionConPlan(app, prisma);
    const caja = await s.cuenta('1.1.01.001');
    const capital = await s.cuenta('3.1.01');
    await prisma.asiento.create({
      data: {
        empresaId: s.empresaId, numero: 999, fecha: new Date(), descripcion: 'Aporte', origenTipo: 'MANUAL', origenId: 'x', creadoPor: 'test',
        renglones: { create: [{ empresaId: s.empresaId, cuentaContableId: caja, debe: 100 }, { empresaId: s.empresaId, cuentaContableId: capital, haber: 100 }] },
      },
    });
    const r = await s.http.patch(`/api/plan-cuentas/${caja}`, { imputable: false });
    expect([r.status, r.body.message]).toEqual([400, 'La cuenta tiene movimientos: no puede dejar de ser imputable']);
    // la cuenta de ajuste de otra tampoco
    const mercaderias = await s.cuenta('1.2.01.002');
    const ajuste = await s.http.post('/api/plan-cuentas', { codigo: '1.2.01.099', nombre: 'Ajuste', padreId: await s.cuenta('1.2.01'), imputable: true, monetaria: false });
    expect(ajuste.status).toBe(201);
    await prisma.cuentaContable.update({ where: { id: mercaderias }, data: { monetaria: false, cuentaAjusteId: ajuste.body.id } });
    const q = await s.http.patch(`/api/plan-cuentas/${ajuste.body.id}`, { imputable: false });
    expect(q.status).toBe(400);
    expect(q.body.message).toMatch(/^La cuenta es la de ajuste de la cuenta 1\.2\.01\.002: debe ser imputable$/);
  });

  it('se puede crear una cuenta raíz indicando su tipo', async () => {
    const s = await sesionConPlan(app, prisma);
    const r = await s.http.post('/api/plan-cuentas', { codigo: '9', nombre: 'Cuentas de orden', tipo: 'ACTIVO', imputable: false });
    expect([r.status, r.body.tipo, r.body.padreId]).toEqual([201, 'ACTIVO', null]);
  });
});
