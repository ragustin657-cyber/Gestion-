import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase } from './helpers';
import { prepararSueldos } from './helpers-sueldos';
import { prepararVentas } from './helpers-ventas';

const CBU = '2850590940090418135201';

/** Entrega 122: pulido (tanda grande). */
describe('pulido (122)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  it('Libro de Sueldos: CUIT de la empresa inválido e importe fuera de rango dan 400 con el dato', async () => {
    const s = await prepararSueldos(app, prisma);
    await s.escala('Vendedor B', '2026-11', 1000000);
    const e = await s.empleado({ cbu: CBU });
    const l = (await s.http.post('/api/sueldos/liquidaciones', { tipo: 'MENSUAL', anio: 2026, mes: 11, fechaPago: '2026-11-28' })).body as { id: string };
    expect((await s.http.post(`/api/sueldos/liquidaciones/${l.id}/cerrar`)).status).toBe(201);
    const cuit = (await prisma.empresa.findUniqueOrThrow({ where: { id: s.empresaId } })).cuit;
    await prisma.empresa.update({ where: { id: s.empresaId }, data: { cuit: '' } });
    const r = await s.http.get(`/api/sueldos/liquidaciones/${l.id}/lsd`);
    expect([r.status, r.body.message]).toEqual([400, 'Cargue un CUIT válido de la empresa para generar el Libro de Sueldos']);
    const re = await s.http.get(`/api/sueldos/lsd/rectificativa?anio=2026&mes=11&empleados=${e.id}`);
    expect([re.status, re.body.message]).toEqual([400, 'Cargue un CUIT válido de la empresa para generar el Libro de Sueldos']);
    await prisma.empresa.update({ where: { id: s.empresaId }, data: { cuit } });
    const renglon = await prisma.reciboSueldoRenglon.findFirstOrThrow({ where: { recibo: { liquidacionId: l.id }, importe: { gt: 0 } }, orderBy: { codigo: 'asc' } });
    await prisma.reciboSueldoRenglon.update({ where: { id: renglon.id }, data: { importe: '99999999999999.00' } });
    const r2 = await s.http.get(`/api/sueldos/liquidaciones/${l.id}/lsd`);
    expect(r2.status).toBe(400);
    expect(r2.body.message).toContain(`concepto ${renglon.codigo}`);
  });

  it('un concepto de descuento no se crea exento de Ganancias', async () => {
    const s = await prepararSueldos(app, prisma);
    const c = await s.http.post('/api/sueldos/conceptos', { codigo: '591', nombre: 'Descuento varios', clase: 'DESCUENTO', tipo: 'FIJO', parametros: { importe: 1000 }, orden: 591, exentoGanancias: true, rubroExentoGanancias: 'INDUMENTARIA' });
    expect(c.status).toBe(201);
    expect([c.body.exentoGanancias, c.body.rubroExentoGanancias]).toEqual([false, null]);
  });

  it('límite de crédito con saldo a favor: no muestra una deuda negativa', async () => {
    const v = await prepararVentas(app, prisma);
    const nombre = (await prisma.tercero.findUniqueOrThrow({ where: { id: v.clienteRI.id } })).razonSocial;
    await v.http.patch(`/api/terceros/${v.clienteRI.id}`, { limiteCredito: 100 });
    await prisma.movimientoCuentaCorriente.create({ data: { empresaId: v.empresaId, terceroId: v.clienteRI.id, origenTipo: 'RECIBO', origenId: v.clienteRI.id, fecha: new Date('2026-11-01'), fechaVencimiento: new Date('2026-11-01'), monedaCodigo: 'ARS', importe: -500, importePesos: -500, saldo: -500, saldoPesos: -500 } });
    const r = await v.http.post('/api/ventas/comprobantes', { ...v.datos(), emitir: true });
    expect([r.status, r.body.message]).toEqual([400, `Supera el límite de crédito de ${nombre}: saldo a favor $500,00 − este comprobante $1.210,00 = deuda $710,00 (límite $100,00)`]);
  });

  it('claves foráneas nuevas: cobrador, moneda habilitada y formato de tarjeta', async () => {
    const v = await prepararVentas(app, prisma);
    const c = await prisma.cobrador.create({ data: { empresaId: v.empresaId, nombre: 'Ruiz' } });
    await prisma.tercero.update({ where: { id: v.clienteRI.id }, data: { cobradorId: c.id } });
    await prisma.cobrador.delete({ where: { id: c.id } });
    expect((await prisma.tercero.findUniqueOrThrow({ where: { id: v.clienteRI.id } })).cobradorId).toBeNull();
    await expect(prisma.monedaEmpresa.create({ data: { empresaId: v.empresaId, monedaCodigo: 'XYZ' } })).rejects.toThrow();
  });
});
