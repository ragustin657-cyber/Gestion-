import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, facturaPendiente, limpiarBase } from './helpers';
import { prepararPagos } from './helpers-pagos';
import { prepararTesoreria } from './helpers-tesoreria';

/** E150: diferidos de E146 y E149 (fecha de pago de la OP, mensaje de la caja, rendición aprobada). */
describe('pulido de diferidos de E146 y E149 (E150)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  it('una orden de pago no se paga con fecha anterior a la de la orden', async () => {
    const p = await prepararPagos(app, prisma, {});
    const f = await facturaPendiente(p.http, prisma, { proveedorId: p.proveedorId, neto: 100 });
    const op = await p.opAprobada([{ movimientoId: f.movimientoId, importe: 121 }]); // fecha 10/11/2026
    const medios = [{ tipo: 'TRANSFERENCIA', monedaCodigo: 'ARS', importe: 121, cuentaBancariaId: p.ars.id }];
    const r = await p.pagar(op, medios, '2026-11-09');
    expect([r.status, r.body.message]).toEqual([400, 'La fecha de pago no puede ser anterior a la de la orden (10/11/2026)']);
    expect((await p.pagar(op, medios, '2026-11-10')).status).toBe(200);
  });

  it('con traslados en tránsito, cambiar moneda y sucursal a la vez nombra las dos', async () => {
    const t = await prepararTesoreria(app, prisma);
    await t.ingresar({ efectivo: 1000 });
    const nueva = (await t.http.post('/api/tesoreria/cajas', { nombre: 'Caja nueva', monedaCodigo: 'ARS', cuentaContableId: await t.cuenta('1.1.01.001'), sucursalId: t.cen.id })).body as { id: string };
    expect((await t.http.post('/api/tesoreria/traslados', { fecha: '2026-11-11', cajaOrigenId: t.cajaCen.id, cajaDestinoId: nueva.id, efectivo: { importe: 400 } })).status).toBe(201);
    const m = await t.http.patch(`/api/tesoreria/cajas/${nueva.id}`, { monedaCodigo: 'USD', sucursalId: t.ros.id });
    expect([m.status, m.body.message]).toEqual([400, 'La caja tiene traslados en tránsito: no se puede cambiar la moneda ni la sucursal']);
  });

  it('una rendición rechazada por saldo a su fecha se aprueba con una fecha posterior al ingreso del fondo', async () => {
    const t = await prepararTesoreria(app, prisma);
    expect((await t.http.patch(`/api/tesoreria/cajas/${t.cajaCen.id}`, { fondoFijo: true, montoFondo: 10000 })).status).toBe(200);
    await t.ingresar({ efectivo: 10000 }); // 10/11
    const aprobador = await t.usuario(['tesoreria.ver', 'tesoreria.operar', 'tesoreria.aceptar'], null);
    const R = '/api/tesoreria/fondos-fijos/rendiciones';
    const renglones = async () => [{ fecha: '2026-11-03', cuentaContableId: await t.cuenta('5.2.02'), concepto: 'Taxi', importe: 1500 }];
    const c = await t.http.post(R, { cajaId: t.cajaCen.id, fecha: '2026-11-05', renglones: await renglones() });
    await t.http.post(`${R}/${c.body.id}/presentar`, {});
    expect((await aprobador.post(`${R}/${c.body.id}/aprobar`, {})).status).toBe(400);
    expect((await aprobador.post(`${R}/${c.body.id}/rechazar`, { motivo: 'Fecha anterior al fondo' })).status).toBeLessThan(300);
    const e = await t.http.put(`${R}/${c.body.id}`, { cajaId: t.cajaCen.id, fecha: '2026-11-12', renglones: await renglones() });
    expect(e.status).toBe(200);
    await t.http.post(`${R}/${c.body.id}/presentar`, {});
    const a = await aprobador.post(`${R}/${c.body.id}/aprobar`, {});
    expect(a.status).toBeLessThan(300);
    expect((await prisma.rendicionFondo.findUniqueOrThrow({ where: { id: c.body.id } })).estado).toBe('APROBADA');
  });
});
