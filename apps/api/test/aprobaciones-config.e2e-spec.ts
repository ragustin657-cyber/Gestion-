import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase, sesion, sesionConPlan } from './helpers';

describe('configuración de tramos de aprobación (E68)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  const admin = (prisma: PrismaService, empresaId: string) => prisma.rol.findFirstOrThrow({ where: { empresaId, nombre: 'Administrador' } });

  it('E68: PUT y GET de tramos de OC, ordenados por desde', async () => {
    const { http, empresaId } = await sesionConPlan(app, prisma);
    const rol = await admin(prisma, empresaId);
    const tramos = [
      { desde: 20000000, niveles: [{ nombre: 'Jefe', rolIds: [rol.id] }, { nombre: 'Director', rolIds: [] }] },
      { desde: 0, niveles: [{ nombre: 'Jefe', rolIds: [rol.id] }] },
    ];
    const r = await http.put('/api/compras/config/aprobacion', { tramos });
    expect(r.status).toBe(200);
    const g = await http.get('/api/compras/config/aprobacion');
    expect(g.status).toBe(200);
    expect(g.body.tramos).toEqual([
      { desde: '0', niveles: [{ nombre: 'Jefe', rolIds: [rol.id] }] },
      { desde: '20000000', niveles: [{ nombre: 'Jefe', rolIds: [rol.id] }, { nombre: 'Director', rolIds: [] }] },
    ]);
  });

  it('E68: desde repetido → 400 "Hay dos tramos con el mismo monto desde"', async () => {
    const { http } = await sesionConPlan(app, prisma);
    const n = [{ nombre: 'A', rolIds: [] }];
    const r = await http.put('/api/compras/config/aprobacion', { tramos: [{ desde: 5, niveles: n }, { desde: 5, niveles: n }] });
    expect(r.status).toBe(400);
    expect(r.body.message).toBe('Hay dos tramos con el mismo monto desde');
  });

  it('E68: tramo sin niveles → 400 "Cada tramo necesita al menos un nivel"', async () => {
    const { http } = await sesionConPlan(app, prisma);
    const r = await http.put('/api/compras/config/aprobacion', { tramos: [{ desde: 0, niveles: [] }] });
    expect(r.status).toBe(400);
    expect(JSON.stringify(r.body.message)).toContain('Cada tramo necesita al menos un nivel');
  });

  it('E68: rol de otra empresa → 400 "Rol inválido"', async () => {
    const { http } = await sesionConPlan(app, prisma);
    const otra = await sesionConPlan(app, prisma);
    const rolAjeno = await admin(prisma, otra.empresaId);
    const r = await http.put('/api/compras/config/aprobacion', { tramos: [{ desde: 0, niveles: [{ nombre: 'A', rolIds: [rolAjeno.id] }] }] });
    expect(r.status).toBe(400);
    expect(r.body.message).toBe('Rol inválido');
  });

  it('E68: desde negativo → 400', async () => {
    const { http } = await sesionConPlan(app, prisma);
    const r = await http.put('/api/compras/config/aprobacion', { tramos: [{ desde: -1, niveles: [{ nombre: 'A', rolIds: [] }] }] });
    expect(r.status).toBe(400);
  });

  it('E68: los tramos de OP son aparte de los de OC', async () => {
    const { http } = await sesionConPlan(app, prisma);
    await http.put('/api/compras/config/aprobacion', { tramos: [{ desde: 100, niveles: [{ nombre: 'A', rolIds: [] }] }] });
    const r = await http.put('/api/pagos/config/aprobacion', { tramos: [{ desde: 7, niveles: [{ nombre: 'B', rolIds: [] }] }] });
    expect(r.status).toBe(200);
    expect((await http.get('/api/pagos/config/aprobacion')).body.tramos).toEqual([{ desde: '7', niveles: [{ nombre: 'B', rolIds: [] }] }]);
    expect((await http.get('/api/compras/config/aprobacion')).body.tramos).toEqual([{ desde: '100', niveles: [{ nombre: 'A', rolIds: [] }] }]);
  });

  it('E68: sin permiso de configuración → 403', async () => {
    const { http } = await sesion(app, prisma, { permisos: ['oc.ver', 'op.ver'] });
    expect((await http.put('/api/compras/config/aprobacion', { tramos: [] })).status).toBe(403);
    expect((await http.put('/api/pagos/config/aprobacion', { tramos: [] })).status).toBe(403);
  });
  it('E68 fix: quien solo configura compras o pagos puede listar los roles para armar los niveles', async () => {
    for (const permiso of ['compras.config', 'retenciones.config'] as const) {
      await limpiarBase(prisma);
      const { http } = await sesion(app, prisma, { permisos: [permiso] });
      const r = await http.get('/api/roles');
      expect(r.status).toBe(200);
    }
  });
});
