import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase } from './helpers';
import { prepararVentas } from './helpers-ventas';

interface Renglon { comprobanteId: string; comprobante: string; saldo: string; dias: number; interes: string; alicuota: string; tasa: string; origenTipo: string }
interface Grupo { terceroId: string; total: string; renglones: Renglon[] }

/** Entrega 113: tasa por cliente, tramos, interés compuesto e intereses sobre cheques rechazados. */
describe('intereses: tasas, compuesto y cheques (113)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  const escenario = async (config: Record<string, unknown> = {}) => {
    const v = await prepararVentas(app, prisma);
    const c = await v.http.put('/api/ventas/intereses/configuracion', { tasaMensual: 5, ...config });
    if (c.status !== 200) throw new Error(JSON.stringify(c.body));
    const calcular = async (mes = 10) => {
      const r = await v.http.get(`/api/ventas/intereses?anio=2026&mes=${mes}`);
      if (r.status !== 200) throw new Error(JSON.stringify(r.body));
      return (r.body.grupos as Grupo[]).flatMap((g) => g.renglones);
    };
    return { ...v, calcular };
  };

  it('tasa propia del cliente', async () => {
    const x = await escenario();
    expect((await x.http.patch(`/api/terceros/${x.clienteRI.id}`, { tasaInteresMensual: 3 })).status).toBe(200);
    expect((await x.http.get(`/api/terceros/${x.clienteRI.id}`)).body.tasaInteresMensual).toBe('3');
    await x.factura({ fecha: '2026-10-01', fechaVencimiento: '2026-10-10' });
    const [r] = await x.calcular();
    expect([r.dias, r.tasa, r.interes]).toEqual([21, '3.00', '25.41']);
    expect((await x.http.patch(`/api/terceros/${x.clienteRI.id}`, { tasaInteresMensual: 0 })).status).toBe(400);
    expect((await x.http.patch(`/api/terceros/${x.clienteRI.id}`, { tasaInteresMensual: null })).status).toBe(200);
    expect((await x.calcular())[0].tasa).toBe('5.00');
  });

  it('tasa por tramo de días de mora', async () => {
    const x = await escenario({ tramos: [{ desdeDias: 30, tasaMensual: 8 }] });
    expect((await x.http.get('/api/ventas/intereses/configuracion')).body).toMatchObject({ tasaMensual: '5.00', tramos: [{ desdeDias: 30, tasaMensual: '8.00' }], compuesto: false, chequesRechazados: false });
    // Guardar sin tramos (pantalla vieja) no los borra
    await x.http.put('/api/ventas/intereses/configuracion', { tasaMensual: 5 });
    expect((await x.http.get('/api/ventas/intereses/configuracion')).body.tramos).toHaveLength(1);
    await x.factura({ fecha: '2026-09-01', fechaVencimiento: '2026-09-15' }); // 46 días de mora al 31/10
    await x.factura({ fecha: '2026-10-01', fechaVencimiento: '2026-10-10' }); // 21 días
    const rs = (await x.calcular()).sort((a, b) => b.dias - a.dias);
    expect(rs.map((r) => [r.dias, r.tasa, r.interes])).toEqual([[31, '8.00', '100.03'], [21, '5.00', '42.35']]);
    const rep = await x.http.put('/api/ventas/intereses/configuracion', { tasaMensual: 5, tramos: [{ desdeDias: 30, tasaMensual: 8 }, { desdeDias: 30, tasaMensual: 9 }] });
    expect([rep.status, rep.body.message]).toEqual([400, 'Tramos con días repetidos']);
  });

  it('interés compuesto: las ND de intereses impagas generan intereses', async () => {
    const x = await escenario();
    await x.factura({ fecha: '2026-08-01', fechaVencimiento: '2026-08-20' });
    const l = await x.http.post('/api/ventas/intereses', { anio: 2026, mes: 8 });
    expect(l.status).toBe(201);
    const nd = l.body.notas[0].id as string;
    // La ND venció antes de octubre (fecha forzada: la liquidación la emite con la fecha de hoy)
    await prisma.comprobanteVenta.update({ where: { id: nd }, data: { fechaVencimiento: new Date('2026-10-05') } });
    await prisma.movimientoCuentaCorriente.updateMany({ where: { origenId: nd }, data: { fechaVencimiento: new Date('2026-10-05') } });
    expect((await x.calcular()).map((r) => r.comprobanteId)).not.toContain(nd);
    await x.http.put('/api/ventas/intereses/configuracion', { tasaMensual: 5, compuesto: true });
    const r = (await x.calcular()).find((y) => y.comprobanteId === nd);
    expect(r?.dias).toBe(26);
  });

  it('cheque rechazado del cliente', async () => {
    const x = await escenario();
    const fc = await x.factura({ fecha: '2026-10-01', fechaVencimiento: '2026-10-10' });
    const banco = (await x.http.post('/api/tesoreria/bancos', { nombre: 'Banco Nación' })).body;
    const cuenta = (await x.http.post('/api/tesoreria/cuentas-bancarias', { bancoId: banco.id, numero: '1', monedaCodigo: 'ARS', cuentaContableId: await x.cuenta('1.1.01.002') })).body as { id: string };
    const cheque = { tipo: 'FISICO', banco: 'Galicia', numero: '88001', libradorNombre: 'Librador SA', libradorCuit: '30500010912', fechaEmision: '2026-10-05', fechaPago: '2026-10-12', importe: 1210 };
    const rec = await x.http.post('/api/ventas/recibos', { terceroId: x.clienteRI.id, fecha: '2026-10-05', puntoVentaId: x.puntoVenta.id, cajaId: x.caja.id, efectivo: null, cheques: [cheque], transferencias: [], retenciones: [], aplicaciones: [{ comprobanteId: fc.id, importe: 1210 }] });
    expect(rec.status).toBe(201);
    const ch = await prisma.chequeTercero.findFirstOrThrow({ where: { empresaId: x.empresaId, numero: '88001' } });
    expect((await x.http.post('/api/tesoreria/depositos', { fecha: '2026-10-13', cajaId: x.caja.id, cuentaBancariaId: cuenta.id, cheques: [ch.id] })).status).toBe(201);
    expect((await x.http.post(`/api/tesoreria/cheques/${ch.id}/rechazar`, { fecha: '2026-10-15', motivo: 'Sin fondos' })).status).toBe(200);
    expect(await x.calcular()).toEqual([]);
    await x.http.put('/api/ventas/intereses/configuracion', { tasaMensual: 5, chequesRechazados: true });
    const [r] = await x.calcular();
    expect([r.comprobanteId, r.comprobante, r.dias, r.interes, r.alicuota, r.origenTipo]).toEqual([ch.id, 'Cheque rechazado N° 88001 Galicia', 16, '32.27', '21', 'CHEQUE_RECHAZADO_CLIENTE']);
    // Revisión: una factura más nueva que es FCE no se usa como asociada de la nota de un cheque
    const fce = await x.factura({ fecha: '2026-10-20', fechaVencimiento: '2026-11-30' });
    await prisma.comprobanteVenta.update({ where: { id: fce.id }, data: { fce: true } });
    const l = await x.http.post('/api/ventas/intereses', { anio: 2026, mes: 10 });
    expect(l.status).toBe(201);
    expect(l.body.notas.map((n: { estado: string }) => n.estado)).toEqual(['AUTORIZADO']);
    const nd = await prisma.comprobanteVenta.findUniqueOrThrow({ where: { id: l.body.notas[0].id } });
    expect(nd.comprobanteAsociadoId).toBe(fc.id);
    // Ya liquidado: no vuelve a salir en el mes
    expect(await x.calcular()).toEqual([]);
  });

  /** Factura de octubre cobrada con un cheque de 1.210 rechazado el 15/10 (E163). */
  const conChequeRechazado = async (x: Awaited<ReturnType<typeof escenario>>) => {
    const fc = await x.factura({ fecha: '2026-10-01', fechaVencimiento: '2026-10-10' });
    const banco = (await x.http.post('/api/tesoreria/bancos', { nombre: 'Banco Nación' })).body;
    const cuenta = (await x.http.post('/api/tesoreria/cuentas-bancarias', { bancoId: banco.id, numero: '1', monedaCodigo: 'ARS', cuentaContableId: await x.cuenta('1.1.01.002') })).body as { id: string };
    const cheque = { tipo: 'FISICO', banco: 'Galicia', numero: '88001', libradorNombre: 'Librador SA', libradorCuit: '30500010912', fechaEmision: '2026-10-05', fechaPago: '2026-10-12', importe: 1210 };
    const rec = await x.http.post('/api/ventas/recibos', { terceroId: x.clienteRI.id, fecha: '2026-10-05', puntoVentaId: x.puntoVenta.id, cajaId: x.caja.id, efectivo: null, cheques: [cheque], transferencias: [], retenciones: [], aplicaciones: [{ comprobanteId: fc.id, importe: 1210 }] });
    if (rec.status !== 201) throw new Error(JSON.stringify(rec.body));
    const ch = await prisma.chequeTercero.findFirstOrThrow({ where: { empresaId: x.empresaId, numero: '88001' } });
    expect((await x.http.post('/api/tesoreria/depositos', { fecha: '2026-10-13', cajaId: x.caja.id, cuentaBancariaId: cuenta.id, cheques: [ch.id] })).status).toBe(201);
    expect((await x.http.post(`/api/tesoreria/cheques/${ch.id}/rechazar`, { fecha: '2026-10-15', motivo: 'Sin fondos' })).status).toBe(200);
    const mov = await prisma.movimientoCuentaCorriente.findFirstOrThrow({ where: { origenTipo: 'CHEQUE_RECHAZADO_CLIENTE', origenId: ch.id } });
    return { fc, ch, mov };
  };

  it('E163: pagos parciales del cheque rechazado: lo cobrado en el mes resta, lo cobrado después no', async () => {
    const x = await escenario({ chequesRechazados: true });
    const { ch, mov } = await conChequeRechazado(x);
    const aplicar = async (importe: number, fecha: string) => {
      const { mov: credito } = await x.cobro(importe, fecha);
      const r = await x.http.post('/api/ventas/aplicaciones', { terceroId: x.clienteRI.id, fecha, items: [{ creditoMovId: credito.id, debitoMovId: mov.id, importe }] });
      expect(r.status).toBe(201);
    };
    await aplicar(300, '2026-10-20');
    await aplicar(500, '2026-11-05');
    // Saldo al 31/10: 1.210 − 300 = 910 (los 500 de noviembre vuelven a sumar); 910 × 5 % × 16 / 30 = 24,27
    const [r] = await x.calcular();
    expect([r.comprobanteId, r.saldo, r.dias, r.interes]).toEqual([ch.id, '910.00', 16, '24.27']);
  });

  it('E163: un cliente sin intereses no liquida su cheque rechazado', async () => {
    const x = await escenario({ chequesRechazados: true });
    await conChequeRechazado(x);
    expect((await x.calcular()).length).toBe(1);
    await prisma.tercero.update({ where: { id: x.clienteRI.id }, data: { sinIntereses: true } });
    expect(await x.calcular()).toEqual([]);
  });

  it('E163: un grupo de solo cheques sin una factura común para asociar no se liquida y nombra al cliente', async () => {
    const x = await escenario({ chequesRechazados: true });
    const { fc } = await conChequeRechazado(x);
    await prisma.comprobanteVenta.update({ where: { id: fc.id }, data: { fce: true } });
    const nombre = (await prisma.tercero.findUniqueOrThrow({ where: { id: x.clienteRI.id } })).razonSocial;
    const l = await x.http.post('/api/ventas/intereses', { anio: 2026, mes: 10 });
    expect([l.status, l.body.message]).toEqual([400, `${nombre}: No hay una factura para asociar la nota de débito`]);
    expect(await prisma.liquidacionIntereses.count()).toBe(0);
  });

  it('E163: un grupo con factura vencida y cheque rechazado asocia la nota a la factura vencida más vieja del grupo', async () => {
    const x = await escenario({ chequesRechazados: true });
    // E165: otra factura vencida del grupo, más nueva: la nota no se asocia a ella
    // E172: se carga antes que la vieja (número menor), para que la prueba dependa del orden por fecha y no del de carga
    const otraVencida = await x.factura({ fecha: '2026-09-20', fechaVencimiento: '2026-09-30' });
    const vieja = await x.factura({ fecha: '2026-09-01', fechaVencimiento: '2026-09-15' });
    const { ch } = await conChequeRechazado(x);
    await x.factura({ fecha: '2026-10-20', fechaVencimiento: '2026-11-30' });
    expect((await x.calcular()).map((r) => r.comprobanteId).sort()).toEqual([ch.id, vieja.id, otraVencida.id].sort());
    const l = await x.http.post('/api/ventas/intereses', { anio: 2026, mes: 10 });
    expect(l.status).toBe(201);
    expect(l.body.notas.map((n: { estado: string }) => n.estado)).toEqual(['AUTORIZADO']);
    expect((await prisma.comprobanteVenta.findUniqueOrThrow({ where: { id: l.body.notas[0].id } })).comprobanteAsociadoId).toBe(vieja.id);
  });
});
