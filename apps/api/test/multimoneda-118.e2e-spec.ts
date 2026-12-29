import { INestApplication } from '@nestjs/common';
import QRCode from 'qrcode';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import { textosPdf } from '../src/conciliacion/interprete';
import { crearApp, facturaPendiente, limpiarBase } from './helpers';
import { prepararPagos } from './helpers-pagos';
import { prepararVentas } from './helpers-ventas';

/** Entrega 118: documentos en monedas distintas de ARS y USD. */
describe('multimoneda (118)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  const conEuro = async (http: { put: (u: string, b: object) => Promise<unknown>; post: (u: string, b: object) => Promise<unknown> }) => {
    await http.put('/api/monedas/EUR', { habilitada: true });
    await http.post('/api/cotizaciones', { monedaCodigo: 'EUR', fecha: '2026-11-01', valor: 1500 });
  };

  it('factura de venta en euros: cotización del euro, código ARCA 060 y saldos por moneda', async () => {
    const v = await prepararVentas(app, prisma);
    await conEuro(v.http);
    await v.cotizacionUsd('2026-11-01', 1000);
    const fc = await v.factura({ monedaCodigo: 'EUR' });
    const c = await prisma.comprobanteVenta.findUniqueOrThrow({ where: { id: fc.id } });
    expect(c.cotizacion.toString()).toBe('1500');
    const arca = await prisma.arcaSimuladoComprobante.findFirstOrThrow({ where: { numero: fc.numero, empresaId: c.empresaId } });
    expect(arca.moneda).toBe('060');
    const cc = (await v.http.get(`/api/ventas/clientes/${v.clienteRI.id}/cuenta-corriente`)).body;
    expect(cc.saldos).toMatchObject({ ARS: '0.00', USD: '0.00', EUR: '1210.00' });
  });

  it('E161: PDF y QR de una factura en euros', async () => {
    const v = await prepararVentas(app, prisma);
    await conEuro(v.http);
    const fc = await v.factura({ monedaCodigo: 'EUR' });
    const qr = jest.spyOn(QRCode, 'toBuffer');
    try {
      const r = await request(app.getHttpServer()).get(`/api/ventas/comprobantes/${fc.id}/pdf`).set('Authorization', `Bearer ${v.token}`).buffer(true)
        .parse((res, cb) => { const p: Buffer[] = []; res.on('data', (c: Buffer) => p.push(c)); res.on('end', () => cb(null, Buffer.concat(p))); });
      expect(r.status).toBe(200);
      // E166: el texto se lee con el mismo intérprete de PDF de la app, no buscando cadenas hexadecimales
      const lineas = (await textosPdf(r.body as Buffer)).flat().map((t) => t.t);
      expect(lineas.length).toBeGreaterThan(0);
      const texto = lineas.join(' ');
      expect(texto).toContain('Moneda: Euros');
      expect(texto).toContain('Cotización: 1.500,00');
      const url = String(qr.mock.calls[0][0]);
      const datos = JSON.parse(Buffer.from(url.split('?p=')[1], 'base64').toString());
      expect([datos.moneda, datos.ctz, datos.importe]).toEqual(['060', 1500, 1210]);
    } finally {
      qr.mockRestore();
    }
  });

  it('E161: con el euro deshabilitado se sigue aplicando un cobro a una factura en euros', async () => {
    const v = await prepararVentas(app, prisma);
    await conEuro(v.http);
    const fc = await v.factura({ monedaCodigo: 'EUR' });
    // 1.210 euros a 1.600 (la cotización cargada con el euro ya deshabilitado) = 1.936.000 pesos
    const { mov } = await v.cobro(1936000, '2026-11-05');
    expect((await v.http.put('/api/monedas/EUR', { habilitada: false })).status).toBe(200);
    expect((await v.http.post('/api/cotizaciones', { monedaCodigo: 'EUR', fecha: '2026-11-05', valor: 1600 })).status).toBe(201);
    const deb = await v.movDe(fc.id);
    const ap = await v.http.post('/api/ventas/aplicaciones', { terceroId: v.clienteRI.id, fecha: '2026-11-05', items: [{ creditoMovId: mov.id, debitoMovId: deb.id, importe: 1210 }] });
    expect(ap.status).toBe(201);
    const cc = (await v.http.get(`/api/ventas/clientes/${v.clienteRI.id}/cuenta-corriente`)).body;
    expect(cc.saldos.EUR).toBe('0.00');
    // El cobro se consumió entero: la aplicación tomó la cotización de 1.600 (con 1.500 sobrarían 121.000)
    expect((await prisma.movimientoCuentaCorriente.findUniqueOrThrow({ where: { id: mov.id } })).saldo.toString()).toBe('0');
  });

  it('lista de precios en euros desde un comprobante en dólares: conversión vía pesos', async () => {
    const v = await prepararVentas(app, prisma);
    await conEuro(v.http);
    const hoy = new Date().toISOString().slice(0, 10);
    await v.http.post('/api/cotizaciones', { monedaCodigo: 'EUR', fecha: hoy, valor: 1500 });
    await v.cotizacionUsd(hoy, 1000);
    const art = await prisma.articulo.create({ data: { empresaId: v.empresaId, codigo: 'A1', descripcion: 'Artículo', alicuotaIva: 21 } });
    const lista = (await v.http.post('/api/ventas/listas', { nombre: 'Euro', monedaCodigo: 'EUR', porDefecto: true })).body as { id: string };
    const p = await v.http.put(`/api/ventas/listas/${lista.id}/precios/${art.id}`, { precio: 10 });
    expect(p.status).toBeLessThan(300);
    const q = (m: string, cot?: number) => v.http.get(`/api/ventas/precio?terceroId=${v.clienteRI.id}&articuloId=${art.id}&monedaCodigo=${m}${cot ? `&cotizacion=${cot}` : ''}`);
    expect((await q('USD')).body.precio).toBe('15.00');
    expect((await q('USD', 1200)).body.precio).toBe('12.50');
    expect((await q('ARS')).body.precio).toBe('15000.00');
    expect((await q('EUR')).body.precio).toBe('10.00');
  });

  it('orden de pago: una sola moneda extranjera', async () => {
    const x = await prepararPagos(app, prisma);
    await conEuro(x.http);
    const usd = await facturaPendiente(x.http, prisma, { proveedorId: x.proveedorId, neto: 100, moneda: 'USD', cotizacion: 1000 });
    const eur = await facturaPendiente(x.http, prisma, { proveedorId: x.proveedorId, neto: 100, moneda: 'EUR' as 'USD', cotizacion: 1500 });
    const mezcla = await x.http.post('/api/pagos/ordenes', { terceroId: x.proveedorId, fecha: '2026-11-10', imputaciones: [{ movimientoId: usd.movimientoId, importe: 121 }, { movimientoId: eur.movimientoId, importe: 121 }] });
    expect([mezcla.status, mezcla.body.message]).toEqual([400, 'Una orden de pago admite una sola moneda extranjera']);
    // En euros: la cotización sale del euro y un pago en dólares se rechaza
    const op = await x.opAprobada([{ movimientoId: eur.movimientoId, importe: 121 }]);
    expect(op.totalCancelarPesos).toBe('181500');
    const r = await x.pagar(op, [{ tipo: 'EFECTIVO', monedaCodigo: 'USD', importe: 121, cajaId: x.cajaUsd.id }]);
    expect([r.status, r.body.message]).toEqual([400, 'Una orden de pago admite una sola moneda extranjera']);
  });

  it('revisión E118: monedas de menos de un peso, OP con deudas en pesos pagada en euros y moneda deshabilitada', async () => {
    const x = await prepararPagos(app, prisma);
    // Guaraní (vale menos de un peso): la OP toma su cotización
    await x.http.put('/api/monedas/PYG', { habilitada: true });
    await x.http.post('/api/cotizaciones', { monedaCodigo: 'PYG', fecha: '2026-11-01', valor: 0.19 });
    const pyg = await facturaPendiente(x.http, prisma, { proveedorId: x.proveedorId, neto: 100, moneda: 'PYG' as 'USD', cotizacion: 0.19 });
    const opPyg = await x.http.post('/api/pagos/ordenes', { terceroId: x.proveedorId, fecha: '2026-11-10', imputaciones: [{ movimientoId: pyg.movimientoId, importe: 121 }] });
    expect([opPyg.status, opPyg.body.totalCancelarPesos]).toEqual([201, '22.99']);
    // Deuda en pesos pagada con una caja en euros: la cotización indicada es del euro
    await conEuro(x.http);
    const cajaEur = (await x.http.post('/api/tesoreria/cajas', { nombre: 'Caja EUR', monedaCodigo: 'EUR', cuentaContableId: await x.cuenta('1.1.01.001') })).body as { id: string };
    await prisma.movimientoTesoreria.create({ data: { empresaId: x.empresaId, fecha: new Date('2026-11-01T00:00:00Z'), tipo: 'INGRESO', cajaId: cajaEur.id, monedaCodigo: 'EUR', importe: 100, origenTipo: 'SALDO_INICIAL', origenId: cajaEur.id } });
    const ars = await facturaPendiente(x.http, prisma, { proveedorId: x.proveedorId, neto: 1000 });
    const op = await x.opAprobada([{ movimientoId: ars.movimientoId, importe: 1210 }], { cotizacion: 1210, monedaCotizacion: 'EUR' });
    const pago = await x.pagar(op, [{ tipo: 'EFECTIVO', monedaCodigo: 'EUR', importe: 1, cajaId: cajaEur.id }]);
    expect(pago.status).toBeLessThan(300);
    // Deshabilitada: la caja se sigue editando y se cargan cotizaciones (para aplicar lo pendiente)
    await x.http.put('/api/monedas/EUR', { habilitada: false });
    const ed = await x.http.patch(`/api/tesoreria/cajas/${cajaEur.id}`, { nombre: 'Caja euros', monedaCodigo: 'EUR' });
    expect(ed.status).toBe(200);
    expect((await x.http.post('/api/cotizaciones', { monedaCodigo: 'EUR', fecha: '2026-11-20', valor: 1600 })).status).toBe(201);
    const raro = await x.http.post('/api/cotizaciones', { monedaCodigo: 'XYZ', fecha: '2026-11-20', valor: 1 });
    expect([raro.status, raro.body.message]).toEqual([400, 'Moneda inexistente']);
    // Pero no se crean cajas nuevas en euros
    expect((await x.http.post('/api/tesoreria/cajas', { nombre: 'Otra', monedaCodigo: 'EUR', cuentaContableId: await x.cuenta('1.1.01.001') })).status).toBe(400);
  });
});
