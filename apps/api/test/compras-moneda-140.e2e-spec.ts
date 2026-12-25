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
});
