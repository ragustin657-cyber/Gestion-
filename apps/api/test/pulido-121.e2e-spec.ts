import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase } from './helpers';
import { prepararTesoreria } from './helpers-tesoreria';

/** Entrega 121: pulido de compras y tesorería. */
describe('pulido tesorería (121)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  it('un tercero no puede quedar sin ser proveedor ni cliente', async () => {
    const t = await prepararTesoreria(app, prisma);
    await prisma.tercero.update({ where: { id: t.proveedorId }, data: { esProveedor: true, esCliente: false } });
    const r = await t.http.patch(`/api/terceros/${t.proveedorId}`, { esProveedor: false });
    expect([r.status, r.body.message]).toEqual([400, 'Debe ser proveedor, cliente o ambos']);
    expect((await t.http.patch(`/api/terceros/${t.proveedorId}`, { esProveedor: false, esCliente: true })).status).toBe(200);
  });

  it('una caja con efectivo o cheques no cambia de moneda ni de sucursal', async () => {
    const t = await prepararTesoreria(app, prisma);
    await t.ingresar({ efectivo: 1000 });
    const m = await t.http.patch(`/api/tesoreria/cajas/${t.cajaCen.id}`, { monedaCodigo: 'USD' });
    expect([m.status, m.body.message]).toEqual([400, 'La caja tiene movimientos: no se puede cambiar la moneda']);
    const s = await t.http.patch(`/api/tesoreria/cajas/${t.cajaCen.id}`, { sucursalId: t.ros.id });
    expect([s.status, s.body.message]).toEqual([400, 'La caja tiene efectivo o cheques: no se puede cambiar de sucursal']);
    expect((await t.http.patch(`/api/tesoreria/cajas/${t.cajaCen.id}`, { nombre: 'Caja principal' })).status).toBe(200);
  });

  it('no se arquea una caja inactiva', async () => {
    const t = await prepararTesoreria(app, prisma);
    await prisma.caja.update({ where: { id: t.cajaCen.id }, data: { activa: false } });
    const r = await t.http.post('/api/tesoreria/arqueos', { fecha: '2026-11-10', cajaId: t.cajaCen.id, contado: 0 });
    expect([r.status, r.body.message]).toEqual([400, 'La caja está inactiva']);
  });

  it('cambiar el código de un régimen de Ganancias arrastra a sus proveedores', async () => {
    const t = await prepararTesoreria(app, prisma);
    const reg = (await t.http.get('/api/pagos/config/regimenes')).body.find((r: { codigo: string }) => r.codigo === '94') as { id: string };
    await prisma.tercero.update({ where: { id: t.proveedorId }, data: { regimenGanancias: '94' } });
    expect((await t.http.patch(`/api/pagos/config/regimenes/${reg.id}`, { codigo: '994' })).status).toBe(200);
    expect((await prisma.tercero.findUniqueOrThrow({ where: { id: t.proveedorId } })).regimenGanancias).toBe('994');
  });
});
