import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearEjercicio } from '../src/contabilidad/periodos/ejercicios';
import { crearApp, limpiarBase } from './helpers';
import { prepararTesoreria } from './helpers-tesoreria';

describe('diferencia de cambio de tesorería (entrega 70)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  /** Cuenta y caja en dólares con cuentas contables propias, y USD 1000 comprados a 1000 el 12/11. */
  async function preparar() {
    const t = await prepararTesoreria(app, prisma);
    const padre = await prisma.cuentaContable.findFirstOrThrow({ where: { empresaId: t.empresaId, codigo: '1.1.01' } });
    const crear = (codigo: string, nombre: string) => prisma.cuentaContable.create({ data: { empresaId: t.empresaId, codigo, nombre, padreId: padre.id, imputable: true, tipo: 'ACTIVO' } });
    const bancoUsd = await crear('1.1.01.006', 'Banco en dólares');
    const cajaUsd = await crear('1.1.01.007', 'Caja en dólares');
    expect((await t.http.patch(`/api/tesoreria/cuentas-bancarias/${t.usd.id}`, { cuentaContableId: bancoUsd.id })).status).toBe(200);
    await prisma.caja.update({ where: { id: t.cajaUsd.id }, data: { cuentaContableId: cajaUsd.id } });
    await prisma.cotizacion.create({ data: { empresaId: t.empresaId, monedaCodigo: 'USD', fecha: new Date('2026-11-12T00:00:00Z'), valor: 1000 } });
    const tr = await t.http.post('/api/tesoreria/transferencias-internas', {
      fecha: '2026-11-12', origen: { cuentaBancariaId: t.ars.id }, destino: { cuentaBancariaId: t.usd.id }, importeOrigen: 1000000, importeDestino: 1000, concepto: 'Compra de dólares',
    });
    expect(tr.status).toBe(201);
    const cotizar = (valor: number) => prisma.cotizacion.create({ data: { empresaId: t.empresaId, monedaCodigo: 'USD', fecha: new Date('2026-11-30T00:00:00Z'), valor } });
    return { ...t, cotizar };
  }

  const grupo = (body: { grupos: { cuenta: string }[] }, codigo: string) => body.grupos.find((g) => g.cuenta.startsWith(codigo));

  it('valúa a la cotización del día y genera el asiento de ajuste', async () => {
    const t = await preparar();
    await t.cotizar(1100);
    const v = await t.http.get('/api/tesoreria/diferencia-cambio?fecha=2026-11-30');
    expect(v.status).toBe(200);
    expect(grupo(v.body, '1.1.01.006')).toMatchObject({
      monedaCodigo: 'USD', saldoMoneda: '1000', cotizacion: '1100', valorPesos: '1100000', saldoContable: '1000000', ajuste: '100000', aviso: null,
    });
    expect(grupo(v.body, '1.1.01.007')).toMatchObject({ saldoMoneda: '0', ajuste: '0' });
    const g = await t.http.post('/api/tesoreria/diferencia-cambio', { fecha: '2026-11-30' });
    expect(g.status).toBe(201);
    expect(g.body.numero).toBe(1);
    expect(await t.asiento(g.body.asientoId)).toEqual({ '1.1.01.006': ['100000', '0'], '4.2.01': ['0', '100000'] });
    const despues = await t.http.get('/api/tesoreria/diferencia-cambio?fecha=2026-11-30');
    expect(grupo(despues.body, '1.1.01.006')).toMatchObject({ saldoContable: '1100000', ajuste: '0' });
    const otra = await t.http.post('/api/tesoreria/diferencia-cambio', { fecha: '2026-11-30' });
    expect(otra.status).toBe(400);
    expect(otra.body.message).toBe('No hay diferencias de cambio para registrar');
  });

  it('ajuste negativo contra diferencia de cambio negativa', async () => {
    const t = await preparar();
    await t.cotizar(900);
    const g = await t.http.post('/api/tesoreria/diferencia-cambio', { fecha: '2026-11-30' });
    expect(g.status).toBe(201);
    expect(await t.asiento(g.body.asientoId)).toEqual({ '5.2.03': ['100000', '0'], '1.1.01.006': ['0', '100000'] });
  });

  it('una cuenta contable compartida entre monedas va con aviso y sin ajuste', async () => {
    const t = await prepararTesoreria(app, prisma);
    await prisma.cotizacion.create({ data: { empresaId: t.empresaId, monedaCodigo: 'USD', fecha: new Date('2026-11-12T00:00:00Z'), valor: 1000 } });
    const v = await t.http.get('/api/tesoreria/diferencia-cambio?fecha=2026-11-30');
    expect(v.status).toBe(200);
    const banco = grupo(v.body, '1.1.01.002');
    expect(banco).toMatchObject({ ajuste: null, aviso: 'La cuenta contable la usan cuentas de distinta moneda' });
    const g = await t.http.post('/api/tesoreria/diferencia-cambio', { fecha: '2026-11-30' });
    expect(g.status).toBe(400);
    expect(g.body.message).toBe('No hay diferencias de cambio para registrar');
  });

  it('anular genera el contraasiento una sola vez', async () => {
    const t = await preparar();
    await t.cotizar(1100);
    const g = await t.http.post('/api/tesoreria/diferencia-cambio', { fecha: '2026-11-30' });
    const a = await t.http.post(`/api/tesoreria/diferencia-cambio/ajustes/${g.body.id}/anular`, {});
    expect(a.status).toBe(201);
    expect(a.body.anuladoEn).toBeTruthy();
    expect(await prisma.asiento.count({ where: { anulaAId: g.body.asientoId } })).toBe(1);
    const otra = await t.http.post(`/api/tesoreria/diferencia-cambio/ajustes/${g.body.id}/anular`, {});
    expect(otra.status).toBe(400);
    expect(otra.body.message).toBe('El ajuste ya está anulado');
    const l = await t.http.get('/api/tesoreria/diferencia-cambio/ajustes');
    expect(l.body.total).toBe(1);
    expect(l.body.items[0].anuladoEn).toBeTruthy();
    const v = await t.http.get('/api/tesoreria/diferencia-cambio?fecha=2026-11-30');
    expect(grupo(v.body, '1.1.01.006')).toMatchObject({ ajuste: '100000' });
  });

  it('sin cotización a la fecha: 400', async () => {
    const t = await prepararTesoreria(app, prisma);
    await prisma.cotizacion.deleteMany({ where: { empresaId: t.empresaId } });
    const v = await t.http.get('/api/tesoreria/diferencia-cambio?fecha=2026-11-30');
    expect(v.status).toBe(400);
    expect(v.body.message).toMatch(/^No hay cotización de USD/);
  });

  it('permisos: ver no alcanza para generar', async () => {
    const t = await preparar();
    await t.cotizar(1100);
    const solo = await t.usuario(['tesoreria.ver'], null);
    expect((await solo.get('/api/tesoreria/diferencia-cambio?fecha=2026-11-30')).status).toBe(200);
    expect((await solo.post('/api/tesoreria/diferencia-cambio', { fecha: '2026-11-30' })).status).toBe(403);
  });

  it('revisión E70: en un ejercicio nuevo sin asiento de apertura suma el saldo de los anteriores', async () => {
    const t = await preparar();
    await crearEjercicio(prisma, t.empresaId, new Date('2027-01-01T00:00:00Z'), 2);
    await prisma.cotizacion.create({ data: { empresaId: t.empresaId, monedaCodigo: 'USD', fecha: new Date('2027-01-15T00:00:00Z'), valor: 1100 } });
    const v = await t.http.get('/api/tesoreria/diferencia-cambio?fecha=2027-01-15');
    expect(v.status).toBe(200);
    expect(grupo(v.body, '1.1.01.006')).toMatchObject({ saldoMoneda: '1000', saldoContable: '1000000', ajuste: '100000' });
  });
});
