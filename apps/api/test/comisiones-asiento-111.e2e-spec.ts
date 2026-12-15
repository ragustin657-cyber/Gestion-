import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase } from './helpers';
import { prepararVentas } from './helpers-ventas';

/** Entrega 111: asiento contable de la liquidación de comisiones de externos. */
describe('comisiones: asiento contable (111)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  const escenario = async () => {
    const v = await prepararVentas(app, prisma);
    const prov = await v.http.post('/api/terceros', { esProveedor: true, razonSocial: 'Pérez SRL', cuit: '30-71234567-1', condicionIva: 'RESPONSABLE_INSCRIPTO' });
    const r = await v.http.post('/api/ventas/vendedores', { nombre: 'Pérez', tipo: 'EXTERNO', porcentaje: 3, proveedorId: prov.body.id, momentoComision: 'FACTURADO' });
    if (r.status !== 201) throw new Error(JSON.stringify(r.body));
    await v.http.patch(`/api/terceros/${v.clienteRI.id}`, { vendedorId: r.body.id });
    const asientos = async () => {
      const as = await prisma.asiento.findMany({ where: { empresaId: v.empresaId, origenTipo: 'LIQUIDACION_COMISIONES' }, orderBy: { numero: 'asc' } });
      const cuentas = new Map((await prisma.cuentaContable.findMany({ where: { empresaId: v.empresaId } })).map((c) => [c.id, c.codigo]));
      const rs = await prisma.asientoRenglon.findMany({ where: { asientoId: { in: as.map((a) => a.id) } } });
      return as.map((a) => [a.fecha.toISOString().slice(0, 10), a.descripcion, rs.filter((x) => x.asientoId === a.id).map((x) => [cuentas.get(x.cuentaContableId), x.debe.toFixed(2), x.haber.toFixed(2)]).sort()]);
    };
    return { ...v, asientos };
  };

  it('devenga la comisión de externos a fin de mes; anular hace el contraasiento', async () => {
    const x = await escenario();
    await x.factura();
    const l = await x.http.post('/api/ventas/comisiones', { anio: 2026, mes: 11 });
    expect([l.status, l.body.avisos]).toEqual([201, []]);
    expect(await x.asientos()).toEqual([['2026-11-30', 'Liquidación de comisiones N° 1 - 11/2026', [['2.1.04.003', '0.00', '30.00'], ['5.2.16', '30.00', '0.00']]]]);
    const hist = await x.http.get('/api/ventas/comisiones/liquidaciones');
    expect(hist.body[0].asientoNumero).toEqual(expect.any(Number));
    expect((await x.http.post(`/api/ventas/comisiones/liquidaciones/${l.body.id}/anular`, { motivo: 'Error' })).status).toBe(201);
    const contra = await prisma.asiento.findFirstOrThrow({ where: { empresaId: x.empresaId, anulaAId: { not: null } } });
    expect([contra.fecha.toISOString().slice(0, 10), contra.descripcion]).toEqual(['2026-11-30', 'Anulación de la liquidación de comisiones N° 1 - 11/2026']);
  });

  it('sin las cuentas configuradas confirma igual, con aviso y sin asiento', async () => {
    const x = await escenario();
    await prisma.configCuenta.deleteMany({ where: { empresaId: x.empresaId, concepto: 'COMISIONES_A_PAGAR' } });
    await x.factura();
    const l = await x.http.post('/api/ventas/comisiones', { anio: 2026, mes: 11 });
    expect([l.status, l.body.avisos]).toEqual([201, ['Sin asiento contable: configure las cuentas de comisiones de vendedores y comisiones a pagar en la configuración de compras']]);
    expect(await x.asientos()).toEqual([]);
    expect((await x.http.post(`/api/ventas/comisiones/liquidaciones/${l.body.id}/anular`, { motivo: 'Error' })).status).toBe(201);
  });
});
