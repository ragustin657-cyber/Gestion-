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

  it('E131: una caja desactivada que todavía tiene efectivo se puede arquear para dejarla en cero', async () => {
    const t = await prepararTesoreria(app, prisma);
    await t.ingresar({ efectivo: 1000 });
    await prisma.caja.update({ where: { id: t.cajaCen.id }, data: { activa: false } });
    const r = await t.http.post('/api/tesoreria/arqueos', { fecha: '2026-11-10', cajaId: t.cajaCen.id, contado: 0, motivo: 'Faltante al cerrar la caja' });
    expect(r.status).toBe(201);
    const otra = await t.http.post('/api/tesoreria/arqueos', { fecha: '2026-11-11', cajaId: t.cajaCen.id, contado: 0 });
    expect([otra.status, otra.body.message]).toEqual([400, 'La caja está inactiva']);
  });

  it('revisión E131: una caja desactivada ya en cero no se vuelve a arquear con una fecha anterior', async () => {
    const t = await prepararTesoreria(app, prisma);
    await t.ingresar({ efectivo: 1000 });
    await prisma.caja.update({ where: { id: t.cajaCen.id }, data: { activa: false } });
    expect((await t.http.post('/api/tesoreria/arqueos', { fecha: '2026-11-20', cajaId: t.cajaCen.id, contado: 0, motivo: 'Faltante' })).status).toBe(201);
    const atras = await t.http.post('/api/tesoreria/arqueos', { fecha: '2026-11-10', cajaId: t.cajaCen.id, contado: 0, motivo: 'Faltante' });
    expect([atras.status, atras.body.message]).toEqual([400, 'La caja está inactiva']);
  });

  it('cambiar el código de un régimen de Ganancias arrastra a sus proveedores', async () => {
    const t = await prepararTesoreria(app, prisma);
    const reg = (await t.http.get('/api/pagos/config/regimenes')).body.find((r: { codigo: string }) => r.codigo === '94') as { id: string };
    await prisma.tercero.update({ where: { id: t.proveedorId }, data: { regimenGanancias: '94' } });
    expect((await t.http.patch(`/api/pagos/config/regimenes/${reg.id}`, { codigo: '994' })).status).toBe(200);
    expect((await prisma.tercero.findUniqueOrThrow({ where: { id: t.proveedorId } })).regimenGanancias).toBe('994');
  });

  it('revisión E121: un régimen con retenciones no cambia de código', async () => {
    const t = await prepararTesoreria(app, prisma);
    const reg = (await t.http.get('/api/pagos/config/regimenes')).body.find((r: { codigo: string }) => r.codigo === '94') as { id: string };
    const op = await prisma.ordenPago.create({ data: { empresaId: t.empresaId, terceroId: t.proveedorId, fecha: new Date('2026-11-10'), creadoPor: 'x' } });
    await prisma.ordenPagoRetencion.create({ data: { empresaId: t.empresaId, ordenPagoId: op.id, impuesto: 'GANANCIAS', regimen: '94', base: 1000, alicuota: '2', importe: 20, detalle: {} } });
    const r = await t.http.patch(`/api/pagos/config/regimenes/${reg.id}`, { codigo: '994' });
    expect([r.status, r.body.message]).toEqual([400, 'El régimen ya tiene retenciones: no se puede cambiar el código (cree un régimen nuevo)']);
    expect((await t.http.patch(`/api/pagos/config/regimenes/${reg.id}`, { descripcion: 'Otra descripción' })).status).toBe(200);
  });
});
