import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase } from './helpers';
import { prepararTesoreria } from './helpers-tesoreria';

describe('saldo de caja a la fecha del movimiento (E147)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  it('un egreso con fecha anterior al ingreso que lo cubre no deja la caja en negativo ese día', async () => {
    const t = await prepararTesoreria(app, prisma);
    await t.ingresar({ efectivo: 1000 }); // 10/11
    const base = { cajaId: t.cajaCen.id, tipo: 'EGRESO', cuentaContableId: await t.cuenta('5.2.01'), concepto: 'Viáticos' };
    const antes = await t.http.post('/api/tesoreria/movimientos-caja', { ...base, fecha: '2026-11-05', importe: 800 });
    expect([antes.status, antes.body.message]).toEqual([400, 'Saldo insuficiente en la caja']);
    expect((await t.http.post('/api/tesoreria/movimientos-caja', { ...base, fecha: '2026-11-10', importe: 800 })).status).toBe(201);
  });

  it('un egreso intermedio no puede dejar negativo un día posterior', async () => {
    const t = await prepararTesoreria(app, prisma);
    const base = { cajaId: t.cajaCen.id, cuentaContableId: await t.cuenta('5.2.01'), concepto: 'x' };
    expect((await t.http.post('/api/tesoreria/movimientos-caja', { ...base, tipo: 'INGRESO', cuentaContableId: await t.cuenta('4.2.01'), fecha: '2026-11-01', importe: 1000 })).status).toBe(201);
    expect((await t.http.post('/api/tesoreria/movimientos-caja', { ...base, tipo: 'INGRESO', cuentaContableId: await t.cuenta('4.2.01'), fecha: '2026-11-20', importe: 1000 })).status).toBe(201);
    expect((await t.http.post('/api/tesoreria/movimientos-caja', { ...base, tipo: 'EGRESO', fecha: '2026-11-10', importe: 700 })).status).toBe(201);
    // Hoy hay 1.300 y el 05/11 había 1.000, pero el 10/11 quedaría en -200
    const r = await t.http.post('/api/tesoreria/movimientos-caja', { ...base, tipo: 'EGRESO', fecha: '2026-11-05', importe: 500 });
    expect([r.status, r.body.message]).toEqual([400, 'Saldo insuficiente en la caja']);
    expect((await t.http.post('/api/tesoreria/movimientos-caja', { ...base, tipo: 'EGRESO', fecha: '2026-11-05', importe: 300 })).status).toBe(201);
  });

  it('traslado y depósito con fecha anterior al ingreso: saldo insuficiente', async () => {
    const t = await prepararTesoreria(app, prisma);
    await t.ingresar({ efectivo: 1000 }); // 10/11
    const tr = await t.http.post('/api/tesoreria/traslados', { fecha: '2026-11-05', cajaOrigenId: t.cajaCen.id, cajaDestinoId: t.cajaRos.id, efectivo: { importe: 500 } });
    expect([tr.status, tr.body.message]).toEqual([400, 'Saldo insuficiente en la caja']);
    const dep = await t.http.post('/api/tesoreria/depositos', { fecha: '2026-11-05', cajaId: t.cajaCen.id, cuentaBancariaId: t.ars.id, cheques: [], efectivo: { importe: 500 } });
    expect([dep.status, dep.body.message]).toEqual([400, 'Saldo insuficiente en la caja']);
  });

  it('transferencia interna desde una caja con fecha anterior al ingreso: saldo insuficiente', async () => {
    const t = await prepararTesoreria(app, prisma);
    await t.ingresar({ efectivo: 1000 }); // 10/11
    const d = { origen: { cajaId: t.cajaCen.id }, destino: { cuentaBancariaId: t.ars.id }, importeOrigen: 500, importeDestino: 500, concepto: 'Depósito' };
    const r = await t.http.post('/api/tesoreria/transferencias-internas', { ...d, fecha: '2026-11-05' });
    expect([r.status, r.body.message]).toEqual([400, 'Saldo insuficiente en la caja']);
    expect((await t.http.post('/api/tesoreria/transferencias-internas', { ...d, fecha: '2026-11-10' })).status).toBe(201);
  });

  it('no se anula un ingreso cuyo efectivo cubrió un egreso intermedio aunque hoy haya saldo', async () => {
    const t = await prepararTesoreria(app, prisma);
    const ing = await t.ingresar({ efectivo: 1000 }); // 10/11
    const base = { cajaId: t.cajaCen.id, concepto: 'x' };
    expect((await t.http.post('/api/tesoreria/movimientos-caja', { ...base, tipo: 'EGRESO', cuentaContableId: await t.cuenta('5.2.01'), fecha: '2026-11-15', importe: 800 })).status).toBe(201);
    expect((await t.http.post('/api/tesoreria/movimientos-caja', { ...base, tipo: 'INGRESO', cuentaContableId: await t.cuenta('4.2.01'), fecha: '2026-11-20', importe: 2000 })).status).toBe(201);
    // Hoy hay 2.200, pero sin el ingreso el 15/11 quedaría en -800
    const r = await t.http.post(`/api/tesoreria/ingresos/${ing.id}/anular`, { motivo: 'error' });
    expect([r.status, r.body.message]).toEqual([400, 'Hay valores de este ingreso que ya se movieron']);
  });
});
