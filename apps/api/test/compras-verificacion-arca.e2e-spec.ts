import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, datosCompras, limpiarBase, sesionConPlan } from './helpers';

let numero = 5000;

describe('verificación del CAE de compras contra ARCA (E69)', () => {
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
    const fc = (extra: Record<string, unknown> = {}) => ({
      terceroId: d.proveedorId, tipo: 'FACTURA', letra: 'A', puntoVenta: 1, numero: ++numero,
      fechaEmision: '2026-11-07', fechaContable: '2026-11-07', monedaCodigo: 'ARS', totalDeclarado: 1210,
      renglones: [{ origen: 'DIRECTO', descripcion: 'Servicio', cantidad: 1, precioUnitario: 1000, alicuotaIva: 21 }],
      ...extra,
    });
    return { ...s, ...d, fc };
  }

  it('E69: la factura guarda el código y el modo de autorización', async () => {
    const { http, fc } = await preparar();
    const r = await http.post('/api/compras/comprobantes', fc({ codigoAutorizacion: '74123456789012', modoAutorizacion: 'CAI' }));
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ codigoAutorizacion: '74123456789012', modoAutorizacion: 'CAI' });
  });

  it('E69: código de 13 dígitos → 400 "El código de autorización tiene 14 dígitos"', async () => {
    const { http, fc } = await preparar();
    const r = await http.post('/api/compras/comprobantes', fc({ codigoAutorizacion: '7412345678901' }));
    expect(r.status).toBe(400);
    expect(JSON.stringify(r.body)).toContain('El código de autorización tiene 14 dígitos');
  });

  it('E69: código sin modo → modo CAE por defecto', async () => {
    const { http, fc } = await preparar();
    const r = await http.post('/api/compras/comprobantes', fc({ codigoAutorizacion: '74123456789012' }));
    expect(r.status).toBe(201);
    expect(r.body.modoAutorizacion).toBe('CAE');
  });

  it('E69: el ticket no lleva código → 400 "El ticket no lleva código de autorización"', async () => {
    const { http, fc } = await preparar();
    const r = await http.post('/api/compras/comprobantes', fc({ tipo: 'TICKET', letra: null, codigoAutorizacion: '74123456789012' }));
    expect(r.status).toBe(400);
    expect(JSON.stringify(r.body)).toContain('El ticket no lleva código de autorización');
  });
});
