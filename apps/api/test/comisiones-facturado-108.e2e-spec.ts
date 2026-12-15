import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase } from './helpers';
import { prepararVentas } from './helpers-ventas';

interface Fila { nombre: string; neto: string; comision: string; liquidable: boolean; detalle: { tipo: string; comision: string; neto: string }[] }

/** Entrega 108: comisión sobre lo facturado. */
describe('comisiones: sobre lo facturado (108)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  const escenario = async (momento: 'COBRADO' | 'FACTURADO' = 'FACTURADO') => {
    const v = await prepararVentas(app, prisma);
    const prov = await v.http.post('/api/terceros', { esProveedor: true, razonSocial: 'Pérez SRL', cuit: '30-71234567-1', condicionIva: 'RESPONSABLE_INSCRIPTO' });
    const body = { nombre: 'Pérez', tipo: 'EXTERNO', porcentaje: 3, proveedorId: prov.body.id };
    const r = await v.http.post('/api/ventas/vendedores', { ...body, momentoComision: momento });
    expect([r.status, r.body.momentoComision]).toEqual([201, momento]);
    await v.http.patch(`/api/terceros/${v.clienteRI.id}`, { vendedorId: r.body.id });
    const recibo = async (fc: { id: string }, importe: number) => {
      const x = await v.http.post('/api/ventas/recibos', {
        terceroId: v.clienteRI.id, fecha: '2026-11-05', puntoVentaId: v.puntoVenta.id, cajaId: v.caja.id, efectivo: { importe }, cheques: [], transferencias: [], retenciones: [],
        aplicaciones: [{ comprobanteId: fc.id, importe }],
      });
      if (x.status !== 201) throw new Error(JSON.stringify(x.body));
    };
    const mes = async (anio = 2026, m = 11) => (await v.http.get(`/api/ventas/comisiones?anio=${anio}&mes=${m}`)).body.vendedores as Fila[];
    const liquidar = async (anio = 2026, m = 11) => v.http.post('/api/ventas/comisiones', { anio, mes: m });
    return { ...v, vendedor: r.body as { id: string }, body, recibo, mes, liquidar };
  };

  it('comisiona en el mes de la factura, sin esperar el cobro; el cobro no comisiona de nuevo', async () => {
    const x = await escenario();
    const fc = await x.factura();
    const [p] = await x.mes();
    expect([p.comision, p.neto, p.detalle.map((d) => d.tipo)]).toEqual(['30.00', '1000.00', ['FACTURA']]);
    expect((await x.liquidar()).status).toBe(201);
    await x.recibo(fc, 1210);
    expect(await x.mes(2026, 12)).toEqual([]);
  });

  it('la NC descuenta con el porcentaje efectivo de la factura', async () => {
    const x = await escenario();
    const fc = await x.factura();
    const nc = await x.http.post('/api/ventas/comprobantes', x.datos({ tipo: 'NOTA_CREDITO', comprobanteAsociadoId: fc.id, renglones: [{ descripcion: 'Bonificación', cantidad: 1, precioUnitario: 500, alicuota: 21 }], emitir: true }));
    expect(nc.status).toBe(201);
    const [p] = await x.mes();
    expect(p.detalle.map((d) => [d.tipo, d.comision])).toEqual([['FACTURA', '30.00'], ['NOTA_CREDITO', '-15.00']]);
    expect(p.comision).toBe('15.00');
  });

  it('en dólares, a la cotización de la factura', async () => {
    const x = await escenario();
    await x.factura({ monedaCodigo: 'USD', cotizacion: 1000, renglones: [{ descripcion: 'Servicio', cantidad: 1, precioUnitario: 100, alicuota: 'EXENTO' }] });
    const [p] = await x.mes();
    expect([p.neto, p.comision]).toEqual(['100000.00', '3000.00']);
  });

  it('anular la liquidación vuelve a dejar la factura pendiente', async () => {
    const x = await escenario();
    await x.factura();
    const l = await x.liquidar();
    expect(l.status).toBe(201);
    expect(await x.mes()).toEqual([]);
    expect((await x.http.post(`/api/ventas/comisiones/liquidaciones/${l.body.id}/anular`, { motivo: 'Error' })).status).toBe(201);
    expect((await x.mes())[0].comision).toBe('30.00');
  });

  it('revisión: NC de una factura ya liquidada descuenta en su mes; un cobro anulado no genera nada', async () => {
    const x = await escenario();
    const fc = await x.factura();
    expect((await x.liquidar()).status).toBe(201);
    await x.recibo(fc, 1210);
    const rec = await prisma.recibo.findFirstOrThrow({ where: { empresaId: x.empresaId } });
    const an = await x.http.post(`/api/ventas/recibos/${rec.id}/anular`, { motivo: 'Error' });
    expect([an.status, an.body.message]).toEqual([200, undefined]);
    const nc = await x.http.post('/api/ventas/comprobantes', x.datos({ tipo: 'NOTA_CREDITO', fecha: '2026-12-03', fechaVencimiento: '2027-01-03', comprobanteAsociadoId: fc.id, renglones: [{ descripcion: 'Bonificación', cantidad: 1, precioUnitario: 100, alicuota: 21 }], emitir: true }));
    expect([nc.status, nc.body.message]).toEqual([201, undefined]);
    const [p] = await x.mes(2026, 12);
    expect([p.detalle.map((d) => d.tipo), p.comision, p.liquidable]).toEqual([['NOTA_CREDITO'], '-3.00', false]);
  });

  it('revisión: un renglón de factura no se puede liquidar dos veces (índice)', async () => {
    const x = await escenario();
    const fc = await x.factura();
    const l = await x.liquidar();
    const r = await prisma.liquidacionComisionesRenglon.findFirstOrThrow({ where: { liquidacionId: l.body.id } });
    const { id: _, ...copia } = r;
    await expect(prisma.liquidacionComisionesRenglon.create({ data: copia })).rejects.toThrow(/Unique constraint/);
    expect(fc.id).toBeTruthy();
  });

  it('el momento se fija al autorizar: cambiar el vendedor no mueve facturas ya emitidas', async () => {
    const x = await escenario('COBRADO');
    const fc = await x.factura();
    expect((await x.http.put(`/api/ventas/vendedores/${x.vendedor.id}`, { ...x.body, momentoComision: 'FACTURADO' })).status).toBe(200);
    expect(await x.mes()).toEqual([]);
    await x.recibo(fc, 1210);
    expect((await x.mes())[0].detalle.map((d) => d.tipo)).toEqual(['COBRO']);
  });
});
