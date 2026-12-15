import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase } from './helpers';
import { prepararVentas } from './helpers-ventas';

interface Fila { nombre: string; neto: string; comision: string; detalle: { porcentaje: string; comision: string }[] }

/** Entrega 107: porcentaje de comisión por artículo o rubro y comisión sobre el margen. */
describe('comisiones: por artículo o rubro y sobre el margen (107)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  const escenario = async (base?: 'NETO' | 'MARGEN') => {
    const v = await prepararVentas(app, prisma);
    const prov = await v.http.post('/api/terceros', { esProveedor: true, razonSocial: 'Pérez SRL', cuit: '30-71234567-1', condicionIva: 'RESPONSABLE_INSCRIPTO' });
    const r = await v.http.post('/api/ventas/vendedores', { nombre: 'Pérez', tipo: 'EXTERNO', porcentaje: 3, proveedorId: prov.body.id, ...(base ? { baseComision: base } : {}) });
    expect(r.status).toBe(201);
    await v.http.patch(`/api/terceros/${v.clienteRI.id}`, { vendedorId: r.body.id });
    const rubro = await v.http.post('/api/rubros-articulos', { nombre: 'Repuestos', comisionPct: 5 });
    expect([rubro.status, Number(rubro.body.comisionPct)]).toEqual([201, 5]);
    const articulo = async (codigo: string, o: Record<string, unknown>) => {
      const a = await v.http.post('/api/articulos', { codigo, descripcion: codigo, alicuotaIva: 21, ...o });
      if (a.status !== 201) throw new Error(JSON.stringify(a.body));
      return a.body as { id: string; comisionPct: string | null };
    };
    const recibo = async (fc: { id: string }, importe: number) => {
      const x = await v.http.post('/api/ventas/recibos', {
        terceroId: v.clienteRI.id, fecha: '2026-11-05', puntoVentaId: v.puntoVenta.id, cajaId: v.caja.id, efectivo: { importe }, cheques: [], transferencias: [], retenciones: [],
        aplicaciones: [{ comprobanteId: fc.id, importe }],
      });
      if (x.status !== 201) throw new Error(JSON.stringify(x.body));
    };
    const mes = async () => (await v.http.get('/api/ventas/comisiones?anio=2026&mes=11')).body.vendedores as Fila[];
    return { ...v, rubro: rubro.body as { id: string }, articulo, recibo, mes };
  };

  it('porcentaje del artículo, del rubro o del vendedor, proporcional a lo cobrado', async () => {
    const x = await escenario();
    const a10 = await x.articulo('A10', { comisionPct: 10, rubroId: x.rubro.id });
    expect(Number(a10.comisionPct)).toBe(10);
    const aRubro = await x.articulo('AR', { rubroId: x.rubro.id });
    const fc = await x.factura({ renglones: [
      { articuloId: a10.id, descripcion: 'A10', cantidad: 1, precioUnitario: 1000, alicuota: 21 },
      { articuloId: aRubro.id, descripcion: 'AR', cantidad: 1, precioUnitario: 1000, alicuota: 21 },
      { descripcion: 'Libre', cantidad: 1, precioUnitario: 1000, alicuota: 21 },
    ] });
    const c = await prisma.comprobanteVenta.findUniqueOrThrow({ where: { id: fc.id } });
    expect(c.comisionImporte?.toFixed(2)).toBe('180.00');
    await x.recibo(fc, 1815); // la mitad
    const [p] = await x.mes();
    expect([p.neto, p.comision, p.detalle[0].porcentaje]).toEqual(['1500.00', '90.00', '6.00']);
  });

  it('sobre el margen: neto menos costo promedio', async () => {
    const x = await escenario('MARGEN');
    const a = await x.articulo('M', {});
    await prisma.articulo.update({ where: { id: a.id }, data: { costoPromedio: 600 } });
    const fc = await x.factura({ renglones: [{ articuloId: a.id, descripcion: 'M', cantidad: 1, precioUnitario: 1000, alicuota: 21 }] });
    await x.recibo(fc, 1210);
    const [p] = await x.mes();
    expect(p.comision).toBe('12.00');
    const vs = (await x.http.get('/api/ventas/vendedores')).body as { baseComision: string }[];
    expect(vs[0].baseComision).toBe('MARGEN');
  });

  it('revisión: margen con un artículo sin costo avisa; la ND hereda vendedor y comisiona', async () => {
    const x = await escenario('MARGEN');
    const a = await x.articulo('SC', { comisionPct: 10 });
    const fc = (await x.http.post('/api/ventas/comprobantes', { ...x.datos({ renglones: [{ articuloId: a.id, descripcion: 'SC', cantidad: 1, precioUnitario: 1000, alicuota: 21 }] }), emitir: true })).body;
    expect(fc.advertencias).toContain('Comisión sobre el margen: SC no tiene costo, comisiona sobre el neto');
    const nd = await x.http.post('/api/ventas/comprobantes', x.datos({ tipo: 'NOTA_DEBITO', comprobanteAsociadoId: fc.id, renglones: [{ articuloId: a.id, descripcion: 'SC', cantidad: 1, precioUnitario: 500, alicuota: 21 }], emitir: true }));
    expect(nd.status).toBe(201);
    const c = await prisma.comprobanteVenta.findUniqueOrThrow({ where: { id: nd.body.id } });
    expect([c.vendedorId !== null, c.comisionImporte?.toFixed(2)]).toEqual([true, '50.00']);
  });

  it('comprobante autorizado antes (sin comisión guardada): como antes', async () => {
    const x = await escenario();
    const fc = await x.factura();
    await prisma.comprobanteVenta.update({ where: { id: fc.id }, data: { comisionImporte: null } });
    await x.recibo(fc, 1210);
    const [p] = await x.mes();
    expect([p.neto, p.comision]).toEqual(['1000.00', '30.00']);
  });
});
