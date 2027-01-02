import request from 'supertest';
import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, datosCompras, limpiarBase, ocAprobada, sesionConPlan } from './helpers';

let numero = 140000;

describe('facturas de proveedor en otra moneda que la orden de compra (E140)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  async function preparar() {
    const s = await sesionConPlan(app, prisma);
    const d = await datosCompras(prisma, s.empresaId);
    const oc = await ocAprobada(s.http, prisma, s.empresaId, d, 10, 1000, 'ARS');
    const fc = (extra: Record<string, unknown>) => ({
      terceroId: d.proveedorId, tipo: 'FACTURA', letra: 'A', puntoVenta: 1, numero: ++numero,
      fechaEmision: '2026-11-07', fechaContable: '2026-11-07', ...extra,
    });
    return { ...s, ...d, oc, fc };
  }

  it('el control de precio compara en la misma moneda: OC en pesos y factura en dólares al mismo valor no da diferencias', async () => {
    const { http, fc, oc } = await preparar();
    const r = await http.post('/api/compras/comprobantes', fc({
      monedaCodigo: 'USD', cotizacion: 1000, totalDeclarado: 2.42,
      renglones: [{ origen: 'ORDEN_COMPRA', ordenCompraRenglonId: oc.renglones[0].id, descripcion: 'x', cantidad: 2, precioUnitario: 1, alicuotaIva: 21 }],
    }));
    expect([r.status, r.body.diferencias]).toEqual([201, undefined]);
  });

  it('una diferencia real de precio entre monedas se informa en la moneda de la factura', async () => {
    const { http, fc, oc } = await preparar();
    const r = await http.post('/api/compras/comprobantes', fc({
      monedaCodigo: 'USD', cotizacion: 1000, totalDeclarado: 3.63,
      renglones: [{ origen: 'ORDEN_COMPRA', ordenCompraRenglonId: oc.renglones[0].id, descripcion: 'x', cantidad: 2, precioUnitario: 1.5, alicuotaIva: 21 }],
    }));
    expect(r.status).toBe(422);
    expect(r.body.diferencias[0]).toMatchObject({ tipo: 'PRECIO', esperado: '1', facturado: '1.5', diferenciaPct: '50.00' });
  });

  it('E173: un precio ínfimo convertido se compara con los 4 decimales que sugiere la web y guarda el renglón', async () => {
    const s = await sesionConPlan(app, prisma);
    const d = await datosCompras(prisma, s.empresaId);
    const oc = await ocAprobada(s.http, prisma, s.empresaId, d, 10000, 0.05, 'ARS');
    // 0,05 pesos a 1000 = 0,00005 dólares: la web sugiere 0,0001
    const r = await s.http.post('/api/compras/comprobantes', {
      terceroId: d.proveedorId, tipo: 'FACTURA', letra: 'A', puntoVenta: 1, numero: ++numero, fechaEmision: '2026-11-07', fechaContable: '2026-11-07',
      monedaCodigo: 'USD', cotizacion: 1000, totalDeclarado: 1.21,
      renglones: [{ origen: 'ORDEN_COMPRA', ordenCompraRenglonId: oc.renglones[0].id, descripcion: 'x', cantidad: 10000, precioUnitario: 0.0001, alicuotaIva: 21 }],
    });
    expect([r.status, r.body.diferencias]).toEqual([201, undefined]);
  });

  it('E174: un precio con más de 4 decimales se redondea antes del importe y del control de 3 vías', async () => {
    const s = await sesionConPlan(app, prisma);
    const d = await datosCompras(prisma, s.empresaId);
    const oc = await ocAprobada(s.http, prisma, s.empresaId, d, 10000, 0.0001, 'ARS');
    // 0,00014 se guarda 0,0001: el importe (1,00) y el control usan ese valor, no el enviado
    const r = await s.http.post('/api/compras/comprobantes', {
      terceroId: d.proveedorId, tipo: 'FACTURA', letra: 'A', puntoVenta: 1, numero: ++numero, fechaEmision: '2026-11-07', fechaContable: '2026-11-07',
      monedaCodigo: 'ARS', totalDeclarado: 1.21,
      renglones: [{ origen: 'ORDEN_COMPRA', ordenCompraRenglonId: oc.renglones[0].id, descripcion: 'x', cantidad: 10000, precioUnitario: 0.00014, alicuotaIva: 21 }],
    });
    expect([r.status, r.body.diferencias]).toEqual([201, undefined]);
    const rr = await prisma.comprobanteCompraRenglon.findFirstOrThrow({ where: { comprobanteId: r.body.id } });
    expect([rr.precioUnitario.toString(), rr.importe.toFixed(2)]).toEqual(['0.0001', '1.00']);
  });

  it('E175: un precio o una cantidad infinitos (1e309 en el JSON) se rechazan', async () => {
    const s = await sesionConPlan(app, prisma);
    const d = await datosCompras(prisma, s.empresaId);
    const cuerpo = (cantidad: string, precio: string) => `{"terceroId":"${d.proveedorId}","tipo":"FACTURA","letra":"A","puntoVenta":1,"numero":${++numero},"fechaEmision":"2026-11-07","fechaContable":"2026-11-07",`
      + `"monedaCodigo":"ARS","totalDeclarado":1,"renglones":[{"origen":"DIRECTO","descripcion":"x","cantidad":${cantidad},"precioUnitario":${precio},"alicuotaIva":21}]}`;
    const enviar = (c: string, p: string) => request(app.getHttpServer()).post('/api/compras/comprobantes').set('Authorization', `Bearer ${s.token}`).set('Content-Type', 'application/json').send(cuerpo(c, p));
    const r1 = await enviar('1e309', '1');
    const r2 = await enviar('1', '1e309');
    expect([r1.status, r1.body.message, r2.status, r2.body.message]).toEqual([400, 'Número inválido', 400, 'Número inválido']); // antes lo rechazaba el cálculo, sin el campo
  });

  it('los pendientes de facturar de OC traen la moneda y la cotización de la orden', async () => {
    const { http, proveedorId } = await preparar();
    const p = (await http.get(`/api/compras/ordenes/pendientes-facturar?terceroId=${proveedorId}`)).body;
    expect(p[0]).toMatchObject({ monedaCodigo: 'ARS', cotizacion: '1' });
  });

  it('los pendientes de facturar de recepciones traen la moneda y la cotización de la orden', async () => {
    const { http, proveedorId, oc } = await preparar();
    const r = await http.post('/api/compras/recepciones', { terceroId: proveedorId, fecha: '2026-11-06', remitoNumero: '1-140', renglones: [{ ordenCompraRenglonId: oc.renglones[0].id, cantidad: 2 }] });
    expect(r.status).toBe(201);
    const p = (await http.get(`/api/compras/recepciones/pendientes-facturar?terceroId=${proveedorId}`)).body;
    expect(p[0]).toMatchObject({ monedaCodigo: 'ARS', cotizacion: '1' });
  });

  const cotizacionUsd = (empresaId: string, fecha: string, valor: number) => prisma.cotizacion.upsert({
    where: { empresaId_monedaCodigo_fecha: { empresaId, monedaCodigo: 'USD', fecha: new Date(`${fecha}T00:00:00Z`) } },
    create: { empresaId, monedaCodigo: 'USD', fecha: new Date(`${fecha}T00:00:00Z`), valor }, update: { valor },
  });

  it('E164: OC en dólares y factura en pesos: el precio de la OC se lleva a pesos con la cotización de la orden', async () => {
    const s = await sesionConPlan(app, prisma);
    const d = await datosCompras(prisma, s.empresaId);
    // E165: una cotización propia del día de la OC, distinta de la sembrada, para que el esperado dependa de ella
    await cotizacionUsd(s.empresaId, '2026-11-05', 1100);
    const oc = await ocAprobada(s.http, prisma, s.empresaId, d, 10, 2, 'USD');
    expect((await prisma.ordenCompra.findUniqueOrThrow({ where: { id: oc.id } })).cotizacion.toString()).toBe('1100');
    // E165: después de aprobada la OC cambia la cotización de la tabla: la factura sigue usando la de la orden
    await cotizacionUsd(s.empresaId, '2026-11-06', 1300);
    const fc = (precio: number) => ({
      terceroId: d.proveedorId, tipo: 'FACTURA', letra: 'A', puntoVenta: 1, numero: ++numero, fechaEmision: '2026-11-07', fechaContable: '2026-11-07',
      monedaCodigo: 'ARS', totalDeclarado: Math.round(2 * precio * 121) / 100,
      renglones: [{ origen: 'ORDEN_COMPRA', ordenCompraRenglonId: oc.renglones[0].id, descripcion: 'x', cantidad: 2, precioUnitario: precio, alicuotaIva: 21 }],
    });
    const caro = await s.http.post('/api/compras/comprobantes', fc(3300));
    expect(caro.status).toBe(422);
    expect(caro.body.diferencias[0]).toMatchObject({ tipo: 'PRECIO', esperado: '2200', facturado: '3300', diferenciaPct: '50.00' });
    const ok = await s.http.post('/api/compras/comprobantes', fc(2200));
    expect([ok.status, ok.body.diferencias]).toEqual([201, undefined]);
  });

  it('E164: factura en dólares desde la recepción de una OC en pesos: compara en dólares', async () => {
    const { http, proveedorId, oc, fc } = await preparar();
    const rec = await http.post('/api/compras/recepciones', { terceroId: proveedorId, fecha: '2026-11-06', remitoNumero: '1-164', renglones: [{ ordenCompraRenglonId: oc.renglones[0].id, cantidad: 2 }] });
    expect(rec.status).toBe(201);
    const irId = (await prisma.informeRecepcionRenglon.findFirstOrThrow({ where: { informeRecepcionId: rec.body.id } })).id;
    const datos = (precio: number) => fc({
      monedaCodigo: 'USD', cotizacion: 1000, totalDeclarado: Math.round(2 * precio * 121) / 100,
      renglones: [{ origen: 'RECEPCION', informeRecepcionRenglonId: irId, descripcion: 'x', cantidad: 2, precioUnitario: precio, alicuotaIva: 21 }],
    });
    const caro = await http.post('/api/compras/comprobantes', datos(1.5));
    expect(caro.status).toBe(422);
    expect(caro.body.diferencias[0]).toMatchObject({ tipo: 'PRECIO', esperado: '1', facturado: '1.5', diferenciaPct: '50.00' });
    const ok = await http.post('/api/compras/comprobantes', datos(1));
    expect([ok.status, ok.body.diferencias]).toEqual([201, undefined]);
  });

  it('E164: factura en dólares sin cotización: el precio de la OC en pesos se convierte con la cotización de la tabla a la fecha de emisión', async () => {
    const { http, empresaId, oc, fc } = await preparar();
    await cotizacionUsd(empresaId, '2026-11-07', 1250);
    // E165: la fecha contable cae en otro día con otra cotización: tiene que usarse la de la fecha de emisión
    await cotizacionUsd(empresaId, '2026-11-09', 2000);
    const r = await http.post('/api/compras/comprobantes', fc({
      fechaContable: '2026-11-09', monedaCodigo: 'USD', cotizacion: null, totalDeclarado: 1.94,
      renglones: [{ origen: 'ORDEN_COMPRA', ordenCompraRenglonId: oc.renglones[0].id, descripcion: 'x', cantidad: 2, precioUnitario: 0.8, alicuotaIva: 21 }],
    }));
    expect([r.status, r.body.diferencias]).toEqual([201, undefined]);
    expect((await prisma.comprobanteCompra.findUniqueOrThrow({ where: { id: r.body.id } })).cotizacion.toString()).toBe('1250');
  });
});
