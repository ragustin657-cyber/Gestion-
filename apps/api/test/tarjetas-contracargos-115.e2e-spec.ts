import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase } from './helpers';
import { prepararTesoreria } from './helpers-tesoreria';

/** Entrega 115: contracargos de cupones y planes de cuotas con tasa a cargo del comercio. */
describe('tarjetas: contracargos y cuotas (115)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  const escenario = async () => {
    const t = await prepararTesoreria(app, prisma);
    const visa = (await t.http.post('/api/tesoreria/tarjetas', { nombre: 'Visa crédito', tipo: 'CREDITO', cuentaBancariaId: t.ars.id })).body as { id: string; cuentaContableId: string };
    const ing = await t.http.post('/api/tesoreria/ingresos', {
      fecha: '2026-11-05', cajaId: t.cajaCen.id, origen: 'CLIENTE', terceroId: t.clienteId, concepto: 'Cobranza',
      cupones: [{ tarjetaId: visa.id, numero: '1001', importe: 100000 }, { tarjetaId: visa.id, numero: '1002', cuotas: 6, importe: 50000 }, { tarjetaId: visa.id, numero: '1003', cuotas: 3, importe: 30000 }],
    });
    if (ing.status !== 201) throw new Error(JSON.stringify(ing.body));
    const cupon = async (numero: string) => prisma.cuponTarjeta.findFirstOrThrow({ where: { tarjetaId: visa.id, numero } });
    const contracargo = async (numero: string, o: Record<string, unknown> = {}) => t.http.post(`/api/tesoreria/cupones/${(await cupon(numero)).id}/contracargo`, { fecha: '2026-11-10', motivo: 'Desconocido por el titular', ...o });
    return { ...t, visa, cupon, contracargo };
  };

  it('contracargo de un cupón pendiente: el cliente vuelve a deberlo', async () => {
    const x = await escenario();
    expect((await x.contracargo('1001', { fecha: '2026-11-04' })).body.message).toBe('La fecha del contracargo no puede ser anterior al cupón ni a su liquidación');
    const r = await x.contracargo('1001');
    expect(r.status).toBe(201);
    expect((await x.cupon('1001')).estado).toBe('CONTRACARGO');
    expect(await x.asiento(r.body.asientoId)).toEqual({ '1.1.02.001': ['100000', '0'], '1.1.02.003': ['0', '100000'] });
    const mov = await prisma.movimientoCuentaCorriente.findFirstOrThrow({ where: { origenTipo: 'CONTRACARGO_TARJETA_CLIENTE' } });
    expect([mov.terceroId, mov.saldo.toFixed(2)]).toEqual([x.clienteId, '100000.00']);
    expect(await prisma.movimientoTesoreria.count({ where: { origenTipo: 'CONTRACARGO_TARJETA' } })).toBe(0);
    const pend = (await x.http.get(`/api/ventas/clientes/${x.clienteId}/pendientes`)).body as { debitos: { descripcion: string; saldo: string }[] };
    expect(pend.debitos.map((d) => d.descripcion)).toContain('Contracargo Visa crédito cupón 1001');
    // Revisión: la cuenta corriente y el filtro de cupones lo muestran
    const cc = (await x.http.get(`/api/ventas/clientes/${x.clienteId}/cuenta-corriente`)).body as { movimientos: { comprobante: string }[]; pendientes: { comprobante: string }[] };
    expect(cc.movimientos.map((m) => m.comprobante)).toContain('Contracargo Visa crédito cupón 1001');
    expect(cc.pendientes.map((m) => m.comprobante)).toContain('Contracargo Visa crédito cupón 1001');
    const filtro = (await x.http.get('/api/tesoreria/cupones').query({ estado: 'CONTRACARGO' })).body as { cupones: { numero: string }[] };
    expect(filtro.cupones.map((c) => c.numero)).toEqual(['1001']);
    // Revisión: el cobro con un cupón con contracargo no se anula
    const ingreso = await prisma.cuponTarjeta.findFirstOrThrow({ where: { numero: '1001' } });
    const an = await x.http.post(`/api/tesoreria/ingresos/${ingreso.ingresoId}/anular`, { motivo: 'Error' });
    expect([an.status, an.body.message]).toEqual([400, 'El cupón 1001 tiene un contracargo: no se puede anular el cobro']);
    const otra = await x.contracargo('1001');
    expect([otra.status, otra.body.message]).toEqual([400, 'El cupón no admite contracargo']);
  });

  it('contracargo de un cupón liquidado: débito en el banco y la liquidación no se anula', async () => {
    const x = await escenario();
    const c = await x.cupon('1002');
    const l = await x.http.post('/api/tesoreria/liquidaciones-tarjeta', { tarjetaId: x.visa.id, fecha: '2026-11-06', cuponIds: [c.id], arancel: 0, ivaArancel: 0, impuestos: [], neto: 50000 });
    expect(l.status).toBe(201);
    expect((await x.contracargo('1002', { fecha: '2026-11-05' })).status).toBe(400);
    const r = await x.contracargo('1002', { fecha: '2026-11-12' });
    expect(r.status).toBe(201);
    expect(await x.asiento(r.body.asientoId)).toEqual({ '1.1.02.001': ['50000', '0'], '1.1.01.002': ['0', '50000'] });
    const m = await prisma.movimientoTesoreria.findFirstOrThrow({ where: { origenTipo: 'CONTRACARGO_TARJETA' } });
    expect([m.tipo, m.importe.toFixed(2), m.cuentaBancariaId]).toEqual(['EGRESO', '50000.00', x.ars.id]);
    const an = await x.http.post(`/api/tesoreria/liquidaciones-tarjeta/${l.body.id}/anular`, { motivo: 'Error' });
    expect([an.status, an.body.message]).toEqual([400, 'Tiene cupones con contracargo']);
  });

  it('contracargo y anulación de la liquidación en paralelo: nunca quedan los dos', async () => {
    for (let i = 0; i < 4; i++) {
      await limpiarBase(prisma);
      const x = await escenario();
      const c = await x.cupon('1002');
      const l = await x.http.post('/api/tesoreria/liquidaciones-tarjeta', { tarjetaId: x.visa.id, fecha: '2026-11-06', cuponIds: [c.id], arancel: 0, ivaArancel: 0, impuestos: [], neto: 50000 });
      const [cc, an] = await Promise.all([x.contracargo('1002', { fecha: '2026-11-12' }), x.http.post(`/api/tesoreria/liquidaciones-tarjeta/${l.body.id}/anular`, { motivo: 'Error' })]);
      // Si ganó la anulación, el contracargo es de un cupón pendiente (sin débito en el banco); nunca queda el cupón liberado con contracargo
      if (cc.status === 201 && an.status === 201) expect((await prisma.contracargoTarjeta.findFirstOrThrow()).cuentaBancariaId).toBeNull();
      if (cc.status === 201) expect((await x.cupon('1002')).estado).toBe('CONTRACARGO');
      expect(cc.status === 201 || an.status === 201).toBe(true);
    }
  });

  it('E162: un contracargo con fecha en un mes cerrado no deja nada; en un mes abierto se registra', async () => {
    const x = await escenario();
    await prisma.periodoContable.updateMany({ where: { empresaId: x.empresaId, anio: 2026, mes: 11 }, data: { estado: 'CERRADO' } });
    const r = await x.contracargo('1001');
    expect([r.status, r.body.message]).toEqual([400, 'El período 11/2026 está cerrado']);
    expect((await x.cupon('1001')).estado).toBe('PENDIENTE');
    expect(await prisma.contracargoTarjeta.count()).toBe(0);
    expect(await prisma.movimientoCuentaCorriente.count({ where: { origenTipo: 'CONTRACARGO_TARJETA_CLIENTE' } })).toBe(0);
    const ok = await x.contracargo('1001', { fecha: '2026-12-02' });
    expect(ok.status).toBe(201);
    expect((await x.cupon('1001')).estado).toBe('CONTRACARGO');
  });

  it('E166: el contracargo de un cupón liquidado con fecha en un mes cerrado no debita el banco ni toca el cupón', async () => {
    const x = await escenario();
    const c = await x.cupon('1002');
    const l = await x.http.post('/api/tesoreria/liquidaciones-tarjeta', { tarjetaId: x.visa.id, fecha: '2026-11-06', cuponIds: [c.id], arancel: 0, ivaArancel: 0, impuestos: [], neto: 50000 });
    expect(l.status).toBe(201);
    // E167: precondición explícita: el cupón está liquidado
    expect((await x.cupon('1002')).estado).toBe('LIQUIDADO');
    await prisma.periodoContable.updateMany({ where: { empresaId: x.empresaId, anio: 2026, mes: 11 }, data: { estado: 'CERRADO' } });
    const r = await x.contracargo('1002', { fecha: '2026-11-12' });
    expect([r.status, r.body.message]).toEqual([400, 'El período 11/2026 está cerrado']);
    expect((await x.cupon('1002')).estado).toBe('LIQUIDADO');
    expect(await prisma.contracargoTarjeta.count()).toBe(0);
    expect(await prisma.movimientoTesoreria.count({ where: { origenTipo: 'CONTRACARGO_TARJETA' } })).toBe(0);
    expect(await prisma.movimientoCuentaCorriente.count({ where: { origenTipo: 'CONTRACARGO_TARJETA_CLIENTE' } })).toBe(0);
    // En un mes abierto el mismo contracargo sí debita el banco
    const ok = await x.contracargo('1002', { fecha: '2026-12-02' });
    expect(ok.status).toBe(201);
    expect(await prisma.movimientoTesoreria.count({ where: { origenTipo: 'CONTRACARGO_TARJETA' } })).toBe(1);
  });

  it('E162: un recibo posterior se aplica al débito del contracargo y lo cancela', async () => {
    const x = await escenario();
    expect((await x.contracargo('1003')).status).toBe(201);
    const debito = await prisma.movimientoCuentaCorriente.findFirstOrThrow({ where: { origenTipo: 'CONTRACARGO_TARJETA_CLIENTE' } });
    const ing = await x.ingresar({ efectivo: 30000 });
    const credito = await prisma.movimientoCuentaCorriente.findFirstOrThrow({ where: { origenTipo: 'COBRO', origenId: ing.id } });
    const ap = await x.http.post('/api/ventas/aplicaciones', { terceroId: x.clienteId, fecha: '2026-11-12', items: [{ creditoMovId: credito.id, debitoMovId: debito.id, importe: 30000 }] });
    expect(ap.status).toBe(201);
    const saldo = async (id: string) => (await prisma.movimientoCuentaCorriente.findUniqueOrThrow({ where: { id } })).saldo.toFixed(2);
    expect([await saldo(debito.id), await saldo(credito.id)]).toEqual(['0.00', '0.00']);
    const pend = (await x.http.get(`/api/ventas/clientes/${x.clienteId}/pendientes`)).body as { debitos: { descripcion: string }[] };
    expect(pend.debitos.map((d) => d.descripcion)).not.toContain('Contracargo Visa crédito cupón 1003');
    // Deshacer la aplicación vuelve a dejar el contracargo adeudado
    expect((await x.http.post(`/api/ventas/aplicaciones/${ap.body.id}/anular`, {})).status).toBe(200);
    expect(await saldo(debito.id)).toBe('30000.00');
  });

  it('E166: un recibo de ventas (no un cobro de Tesorería) se aplica al débito del contracargo y lo cancela', async () => {
    const x = await escenario();
    expect((await x.contracargo('1003')).status).toBe(201);
    const debito = await prisma.movimientoCuentaCorriente.findFirstOrThrow({ where: { origenTipo: 'CONTRACARGO_TARJETA_CLIENTE' } });
    const pv = (await x.http.post('/api/empresas/actual/puntos-venta', { numero: 1, descripcion: 'Electrónico' })).body as { id: string };
    const rec = await x.http.post('/api/ventas/recibos', { terceroId: x.clienteId, fecha: '2026-11-12', puntoVentaId: pv.id, cajaId: x.cajaCen.id, efectivo: { importe: 30000 }, cheques: [], transferencias: [], retenciones: [], aplicaciones: [] });
    expect(rec.status).toBe(201);
    const credito = await prisma.movimientoCuentaCorriente.findFirstOrThrow({ where: { origenTipo: 'RECIBO', origenId: rec.body.id } });
    const ap = await x.http.post('/api/ventas/aplicaciones', { terceroId: x.clienteId, fecha: '2026-11-12', items: [{ creditoMovId: credito.id, debitoMovId: debito.id, importe: 30000 }] });
    expect(ap.status).toBe(201);
    const saldo = async (id: string) => (await prisma.movimientoCuentaCorriente.findUniqueOrThrow({ where: { id } })).saldo.toFixed(2);
    expect([await saldo(debito.id), await saldo(credito.id)]).toEqual(['0.00', '0.00']);
    // El recibo aplicado no se anula; deshecha la aplicación, el contracargo vuelve a quedar adeudado y el recibo se anula
    const an = await x.http.post(`/api/ventas/recibos/${rec.body.id}/anular`, { motivo: 'Error' });
    expect([an.status, an.body.message]).toEqual([400, 'El saldo del recibo fue aplicado: deshaga primero la aplicación']);
    expect((await x.http.post(`/api/ventas/aplicaciones/${ap.body.id}/anular`, {})).status).toBe(200);
    expect(await saldo(debito.id)).toBe('30000.00');
    expect((await x.http.post(`/api/ventas/recibos/${rec.body.id}/anular`, { motivo: 'Error' })).status).toBe(200);
    expect(await prisma.movimientoCuentaCorriente.count({ where: { origenTipo: 'RECIBO', origenId: rec.body.id, anulado: false } })).toBe(0);
  });

  it('cupón de un ingreso sin cliente', async () => {
    const x = await escenario();
    const ing = await x.http.post('/api/tesoreria/ingresos', {
      fecha: '2026-11-05', cajaId: x.cajaCen.id, origen: 'OTRO', concepto: 'Venta mostrador', cuentaContableId: await x.cuenta('4.2.01'), cheques: [], transferencias: [],
      cupones: [{ tarjetaId: x.visa.id, numero: '7777', importe: 1000 }],
    });
    expect(ing.status).toBe(201);
    const r = await x.contracargo('7777');
    expect([r.status, r.body.message]).toEqual([400, 'El cupón no es de un cliente: registre el ajuste a mano']);
  });

  it('planes de cuotas: propuesta de costo financiero y aviso en la importación', async () => {
    const x = await escenario();
    const base = { nombre: 'Visa crédito', tipo: 'CREDITO', cuentaBancariaId: x.ars.id };
    const rep = await x.http.put(`/api/tesoreria/tarjetas/${x.visa.id}`, { ...base, planesCuotas: [{ cuotas: 3, tasa: 5 }, { cuotas: 3, tasa: 6 }] });
    expect([rep.status, rep.body.message]).toEqual([400, 'Planes de cuotas repetidos']);
    const ok = await x.http.put(`/api/tesoreria/tarjetas/${x.visa.id}`, { ...base, planesCuotas: [{ cuotas: 6, tasa: 9.5 }, { cuotas: 3, tasa: 5 }], alicuotaIvaCostoFinanciero: 10.5 });
    expect(ok.status).toBe(200);
    // Guardar sin planes (pantalla vieja) no los borra
    expect((await x.http.put(`/api/tesoreria/tarjetas/${x.visa.id}`, base)).status).toBe(200);
    const t = (await x.http.get('/api/tesoreria/tarjetas')).body.find((y: { id: string }) => y.id === x.visa.id);
    expect([t.planesCuotas, t.alicuotaIvaCostoFinanciero]).toEqual([[{ cuotas: 3, tasa: 5 }, { cuotas: 6, tasa: 9.5 }], '10.5']);
    const ids = await Promise.all(['1001', '1002', '1003'].map(async (n) => (await x.cupon(n)).id));
    const p = await x.http.get('/api/tesoreria/liquidaciones-tarjeta/propuesta').query({ cuponIds: ids.join(',') });
    expect(p.body).toEqual({ costoFinanciero: '6250.00', ivaCostoFinanciero: '656.25' });

    await x.http.put(`/api/tesoreria/tarjetas/${x.visa.id}/formato-liquidacion`, {
      tipoArchivo: 'CSV', separador: ';', filaInicio: 2, formatoFecha: 'DD/MM/AAAA', separadorDecimal: ',',
      columnaFechaPago: '1', columnaReferencia: '2', columnaCupon: '3', columnaBruto: '4', columnaCostoFinanciero: '5', columnaNeto: '6',
    });
    const archivo = ['encabezado', '06/11/2026;L-9;1003;30.000,00;1.000,00;29.000,00'].join('\n');
    const prev = await request(app.getHttpServer()).post('/api/tesoreria/liquidaciones-tarjeta/importar').set('Authorization', `Bearer ${x.token}`)
      .field('tarjetaId', x.visa.id).attach('archivo', Buffer.from(archivo, 'utf8'), 'l.csv');
    expect(prev.body.grupos[0]).toMatchObject({ liquidable: true, aviso: 'Costo financiero distinto del plan (esperado $ 1.500,00)' });
  });
  it('E174: una tarjeta sin planes de cuotas no avisa costo financiero distinto al importar', async () => {
    const x = await escenario();
    await x.cupon('1003');
    await x.http.put(`/api/tesoreria/tarjetas/${x.visa.id}/formato-liquidacion`, {
      tipoArchivo: 'CSV', separador: ';', filaInicio: 2, formatoFecha: 'DD/MM/AAAA', separadorDecimal: ',',
      columnaFechaPago: '1', columnaReferencia: '2', columnaCupon: '3', columnaBruto: '4', columnaCostoFinanciero: '5', columnaNeto: '6',
    });
    const archivo = ['encabezado', '06/11/2026;L-9;1003;30.000,00;1.000,00;29.000,00'].join('\n');
    const prev = await request(app.getHttpServer()).post('/api/tesoreria/liquidaciones-tarjeta/importar').set('Authorization', `Bearer ${x.token}`)
      .field('tarjetaId', x.visa.id).attach('archivo', Buffer.from(archivo, 'utf8'), 'l.csv');
    expect(prev.body.grupos[0]).toMatchObject({ liquidable: true, aviso: null });
  });
  it('E175: con planes de cuotas, un cupón en 1 cuota con costo financiero en el archivo sí avisa', async () => {
    const x = await escenario();
    expect((await x.http.put(`/api/tesoreria/tarjetas/${x.visa.id}`, { nombre: 'Visa crédito', tipo: 'CREDITO', cuentaBancariaId: x.ars.id, planesCuotas: [{ cuotas: 3, tasa: 5 }] })).status).toBe(200);
    await x.http.put(`/api/tesoreria/tarjetas/${x.visa.id}/formato-liquidacion`, {
      tipoArchivo: 'CSV', separador: ';', filaInicio: 2, formatoFecha: 'DD/MM/AAAA', separadorDecimal: ',',
      columnaFechaPago: '1', columnaReferencia: '2', columnaCupon: '3', columnaBruto: '4', columnaCostoFinanciero: '5', columnaNeto: '6',
    });
    const archivo = ['encabezado', '06/11/2026;L-9;1001;100.000,00;1.000,00;99.000,00'].join('\n');
    const prev = await request(app.getHttpServer()).post('/api/tesoreria/liquidaciones-tarjeta/importar').set('Authorization', `Bearer ${x.token}`)
      .field('tarjetaId', x.visa.id).attach('archivo', Buffer.from(archivo, 'utf8'), 'l.csv');
    expect(prev.body.grupos[0]).toMatchObject({ liquidable: true, aviso: 'Costo financiero distinto del plan (esperado $ 0,00)' });
  });
});
