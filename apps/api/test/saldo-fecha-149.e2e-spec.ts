import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, facturaPendiente, limpiarBase } from './helpers';
import { prepararPagos } from './helpers-pagos';
import { prepararSueldos } from './helpers-sueldos';
import { prepararTesoreria } from './helpers-tesoreria';

/** E149 (diferidos de E147): el saldo de caja desde la fecha en pagos de OP, sueldos y rendiciones. */
describe('saldo de caja desde la fecha en pagos y rendiciones (E149)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  const mov = (empresaId: string, cajaId: string, monedaCodigo: string) => (fecha: string, tipo: 'INGRESO' | 'EGRESO', importe: number) =>
    prisma.movimientoTesoreria.create({ data: { empresaId, fecha: new Date(`${fecha}T00:00:00Z`), tipo, cajaId, monedaCodigo, importe, origenTipo: 'PRUEBA', origenId: cajaId } });

  it('pago de OP en efectivo con fecha anterior a un egreso que dejaría la caja en negativo', async () => {
    const p = await prepararPagos(app, prisma, {});
    const m = mov(p.empresaId, p.cajaUsd.id, 'USD'); // la caja USD tiene 10.000 desde el 01/11
    await m('2026-11-04', 'EGRESO', 9950);
    await m('2026-11-10', 'INGRESO', 9950);
    const f = await facturaPendiente(p.http, prisma, { proveedorId: p.proveedorId, neto: 100, moneda: 'USD', cotizacion: 1000 });
    const op = await p.opAprobada([{ movimientoId: f.movimientoId, importe: 121 }], { cotizacion: 1100, fecha: '2026-11-01' });
    const medios = [{ tipo: 'EFECTIVO', monedaCodigo: 'USD', importe: 121, cajaId: p.cajaUsd.id }];
    // Hoy hay 10.000 y el 02/11 había 10.000, pero el 04/11 quedaría en -71
    const r = await p.pagar(op, medios, '2026-11-02');
    expect([r.status, r.body.message]).toEqual([400, 'Saldo insuficiente en la caja']);
    expect((await p.pagar(op, medios, '2026-11-10')).status).toBe(200);
  });

  it('pago de sueldos desde caja: un egreso intermedio lo impide aunque haya saldo a la fecha y hoy', async () => {
    const s = await prepararSueldos(app, prisma);
    await s.escala('Vendedor B', '2026-11', 1000000);
    await s.empleado();
    const l = (await s.http.post('/api/sueldos/liquidaciones', { tipo: 'MENSUAL', anio: 2026, mes: 11, fechaPago: '2026-11-30' })).body as { id: string };
    await s.http.post(`/api/sueldos/liquidaciones/${l.id}/cerrar`);
    const suc = (await s.http.get('/api/tesoreria/sucursales')).body[0];
    const caja = (await s.http.post('/api/tesoreria/cajas', { nombre: 'Caja', monedaCodigo: 'ARS', cuentaContableId: await s.cuenta('1.1.01.001'), sucursalId: suc.id })).body as { id: string };
    const m = mov(s.empresaId, caja.id, 'ARS');
    await m('2026-11-01', 'INGRESO', 10000000);
    await m('2026-11-04', 'EGRESO', 9950000);
    await m('2026-11-10', 'INGRESO', 10000000);
    const r = await s.http.post(`/api/sueldos/liquidaciones/${l.id}/pagos`, { fecha: '2026-11-02', cajaId: caja.id });
    expect([r.status, r.body.message]).toEqual([400, 'Saldo insuficiente en la caja']);
    expect((await s.http.post(`/api/sueldos/liquidaciones/${l.id}/pagos`, { fecha: '2026-11-10', cajaId: caja.id })).status).toBe(201);
  });

  it('aprobar una rendición con fecha anterior al ingreso del fondo: saldo insuficiente', async () => {
    const t = await prepararTesoreria(app, prisma);
    expect((await t.http.patch(`/api/tesoreria/cajas/${t.cajaCen.id}`, { fondoFijo: true, montoFondo: 10000 })).status).toBe(200);
    await t.ingresar({ efectivo: 10000 }); // 10/11
    const aprobador = await t.usuario(['tesoreria.ver', 'tesoreria.operar', 'tesoreria.aceptar'], null);
    const R = '/api/tesoreria/fondos-fijos/rendiciones';
    const c = await t.http.post(R, { cajaId: t.cajaCen.id, fecha: '2026-11-05', renglones: [{ fecha: '2026-11-03', cuentaContableId: await t.cuenta('5.2.02'), concepto: 'Taxi', importe: 1500 }] });
    expect(c.status).toBe(201);
    await t.http.post(`${R}/${c.body.id}/presentar`, {});
    const a = await aprobador.post(`${R}/${c.body.id}/aprobar`, {});
    expect([a.status, a.body.message]).toEqual([400, 'Saldo insuficiente en la caja']);
  });
});
