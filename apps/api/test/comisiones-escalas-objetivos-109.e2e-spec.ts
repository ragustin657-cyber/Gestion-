import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase } from './helpers';
import { prepararVentas } from './helpers-ventas';

interface Fila { nombre: string; ventas: string; comision: string; liquidable: boolean; detalle: { tipo: string; comision: string; neto: string; porcentaje: string; cobro: string }[] }

/** Entrega 109: escalas por monto y objetivos de venta. */
describe('comisiones: escalas y objetivos (109)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  const escalas = [{ desde: 500, porcentaje: 1 }, { desde: 900, porcentaje: 2 }];
  const escenario = async (extra: Record<string, unknown> = {}) => {
    const v = await prepararVentas(app, prisma);
    const prov = await v.http.post('/api/terceros', { esProveedor: true, razonSocial: 'Pérez SRL', cuit: '30-71234567-1', condicionIva: 'RESPONSABLE_INSCRIPTO' });
    const body = { nombre: 'Pérez', tipo: 'EXTERNO', porcentaje: 3, proveedorId: prov.body.id, momentoComision: 'FACTURADO', ...extra };
    const r = await v.http.post('/api/ventas/vendedores', body);
    if (r.status !== 201) throw new Error(JSON.stringify(r.body));
    await v.http.patch(`/api/terceros/${v.clienteRI.id}`, { vendedorId: r.body.id });
    const mes = async (anio = 2026, m = 11) => (await v.http.get(`/api/ventas/comisiones?anio=${anio}&mes=${m}`)).body.vendedores as Fila[];
    const liquidar = async (anio = 2026, m = 11) => v.http.post('/api/ventas/comisiones', { anio, mes: m });
    const objetivo = (o: Record<string, unknown> = {}) => v.http.put('/api/ventas/comisiones/objetivos', { vendedorId: r.body.id, anio: 2026, mes: 11, monto: 900, premio: 50, ...o });
    return { ...v, vendedor: r.body as { id: string; escalas: unknown }, body, mes, liquidar, objetivo };
  };
  const premios = (p: Fila) => p.detalle.filter((d) => ['ESCALA', 'OBJETIVO'].includes(d.tipo)).map((d) => [d.tipo, d.neto, d.porcentaje, d.comision, d.cobro]);

  it('escala: el mayor tramo alcanzado sobre las ventas del mes', async () => {
    const x = await escenario({ escalas });
    expect(x.vendedor.escalas).toEqual([{ desde: '500.00', porcentaje: '1.00' }, { desde: '900.00', porcentaje: '2.00' }]);
    await x.factura();
    const [p] = await x.mes();
    expect(p.ventas).toBe('1000.00');
    expect(premios(p)).toEqual([['ESCALA', '1000.00', '2.00', '20.00', 'Escala']]);
    expect(p.comision).toBe('50.00');
  });

  it('una NC baja las ventas y el tramo', async () => {
    const x = await escenario({ escalas });
    const fc = await x.factura();
    const nc = await x.http.post('/api/ventas/comprobantes', x.datos({ tipo: 'NOTA_CREDITO', comprobanteAsociadoId: fc.id, renglones: [{ descripcion: 'Bonificación', cantidad: 1, precioUnitario: 200, alicuota: 21 }], emitir: true }));
    expect(nc.status).toBe(201);
    const [p] = await x.mes();
    expect([p.ventas, premios(p)]).toEqual(['800.00', [['ESCALA', '800.00', '1.00', '8.00', 'Escala']]]);
  });

  it('en dólares, a la cotización; cobrando al cobrar también cuenta la venta', async () => {
    const x = await escenario({ escalas, momentoComision: 'COBRADO' });
    await x.factura({ monedaCodigo: 'USD', cotizacion: 10, renglones: [{ descripcion: 'Servicio', cantidad: 1, precioUnitario: 100, alicuota: 'EXENTO' }] });
    const [p] = await x.mes();
    expect([p.ventas, premios(p), p.liquidable]).toEqual(['1000.00', [['ESCALA', '1000.00', '2.00', '20.00', 'Escala']], true]);
  });

  it('objetivo: premio si se alcanza, nada si no', async () => {
    const x = await escenario();
    expect((await x.objetivo()).status).toBe(200);
    expect((await x.objetivo({ mes: 12, monto: 5000 })).status).toBe(200);
    await x.factura();
    await x.factura({ fecha: '2026-12-02' });
    const [nov] = await x.mes();
    expect(premios(nov)).toEqual([['OBJETIVO', '1000.00', '0.00', '50.00', 'Objetivo']]);
    const lista = await x.http.get('/api/ventas/comisiones/objetivos?anio=2026&mes=11');
    expect(lista.body.map((o: { vendedor: string; monto: string; premio: string; ventas: string; alcanzado: boolean }) => [o.vendedor, o.monto, o.premio, o.ventas, o.alcanzado])).toEqual([['Pérez', '900.00', '50.00', '1000.00', true]]);
    expect((await x.liquidar()).status).toBe(201);
    const [dic] = await x.mes(2026, 12);
    expect(premios(dic)).toEqual([]);
  });

  it('anular y reliquidar no duplica ni pierde premios; tras liquidar no se repiten', async () => {
    const x = await escenario({ escalas });
    await x.objetivo();
    await x.factura();
    const l = await x.liquidar();
    expect(l.status).toBe(201);
    expect(premios((await x.mes())[0] ?? ({ detalle: [] } as unknown as Fila))).toEqual([]);
    expect((await x.http.post(`/api/ventas/comisiones/liquidaciones/${l.body.id}/anular`, { motivo: 'error' })).status).toBe(201);
    const [p] = await x.mes();
    expect(premios(p).map((r) => r[0])).toEqual(['ESCALA', 'OBJETIVO']);
    expect((await x.liquidar()).status).toBe(201);
    const vigentes = await prisma.liquidacionComisionesRenglon.findMany({ where: { anulado: false, tipo: { in: ['ESCALA', 'OBJETIVO'] } } });
    expect(vigentes.map((r) => [r.tipo, r.periodo, r.comision.toFixed(2)]).sort()).toEqual([['ESCALA', 202611, '20.00'], ['OBJETIVO', 202611, '50.00']]);
    await expect(prisma.liquidacionComisionesRenglon.create({ data: { ...vigentes[0], id: undefined } })).rejects.toThrow(/Unique constraint/);
  });

  it('el objetivo de un mes liquidado no se modifica ni se borra', async () => {
    const x = await escenario();
    const o = await x.objetivo();
    await x.factura();
    expect((await x.liquidar()).status).toBe(201);
    const r = await x.objetivo({ premio: 80 });
    expect([r.status, r.body.message]).toEqual([400, 'Las comisiones de 11/2026 ya están liquidadas: el objetivo no se puede cambiar']);
    expect((await x.http.delete(`/api/ventas/comisiones/objetivos/${o.body.id}`)).status).toBe(400);
  });

  it('vendedor inactivo: sin premios', async () => {
    const x = await escenario({ escalas });
    await x.objetivo();
    await x.factura();
    expect((await x.http.put(`/api/ventas/vendedores/${x.vendedor.id}`, { ...x.body, escalas, activo: false })).status).toBe(200);
    const [p] = await x.mes();
    expect(premios(p)).toEqual([]);
  });

  it('revisión: el premio de un vendedor que queda para el mes siguiente no se pierde', async () => {
    const x = await escenario({ momentoComision: 'COBRADO' });
    const prov2 = await x.http.post('/api/terceros', { esProveedor: true, razonSocial: 'Gómez SA', cuit: '30-71999888-3', condicionIva: 'RESPONSABLE_INSCRIPTO' });
    const g = await x.http.post('/api/ventas/vendedores', { nombre: 'Gómez', tipo: 'EXTERNO', porcentaje: 3, proveedorId: prov2.body.id, momentoComision: 'FACTURADO' });
    expect([g.status, g.body.message]).toEqual([201, undefined]);
    const recibo = async (fc: { id: string }, fecha: string) => {
      const r = await x.http.post('/api/ventas/recibos', { terceroId: x.clienteRI.id, fecha, puntoVentaId: x.puntoVenta.id, cajaId: x.caja.id, efectivo: { importe: 1210 }, cheques: [], transferencias: [], retenciones: [], aplicaciones: [{ comprobanteId: fc.id, importe: 1210 }] });
      if (r.status !== 201) throw new Error(JSON.stringify(r.body));
      return r.body as { id: string };
    };
    // Octubre: Pérez cobra 30 y se liquida
    const oct = await x.factura({ fecha: '2026-10-02', fechaVencimiento: '2026-11-02' });
    const rec = await recibo(oct, '2026-10-05');
    expect((await x.liquidar(2026, 10)).status).toBe(201);
    // Noviembre: se anula el cobro (−30), vende 1000 (objetivo 900, premio 20): total −10, queda para diciembre
    expect((await x.objetivo({ premio: 20 })).status).toBe(200);
    const an = await x.http.post(`/api/ventas/recibos/${rec.id}/anular`, { motivo: "Error" });
    expect([an.status, an.body.message]).toEqual([200, undefined]);
    const nov = await x.factura();
    await x.factura({ vendedorId: g.body.id });
    const ln = await x.liquidar();
    expect(ln.status).toBe(201);
    expect(ln.body.vendedores.map((v: { nombre: string }) => v.nombre)).toEqual(['Gómez']);
    const hist = await x.http.get('/api/ventas/comisiones/liquidaciones');
    expect(hist.body.find((l: { mes: number }) => l.mes === 11).total).toBe('30.00');
    // Diciembre: cobra la factura de noviembre (+30): −30 + 20 + 30 = 20, con el premio de noviembre
    await recibo(nov, '2026-12-05');
    const [p] = await x.mes(2026, 12);
    expect(p.detalle.map((d) => [d.tipo, d.comision]).sort()).toEqual([['ANULACION', '-30.00'], ['COBRO', '30.00'], ['OBJETIVO', '20.00']]);
    expect([p.comision, p.liquidable]).toEqual(['20.00', true]);
    expect((await x.liquidar(2026, 12)).status).toBe(201);
    expect(await x.mes(2026, 12)).toEqual([]);
    const ld = (await x.http.get('/api/ventas/comisiones/liquidaciones')).body.find((l: { mes: number }) => l.mes === 12);
    expect(ld.total).toBe('20.00');
    // Anular diciembre: el premio vuelve a quedar pendiente
    expect((await x.http.post(`/api/ventas/comisiones/liquidaciones/${ld.id}/anular`, { motivo: 'Error' })).status).toBe(201);
    expect((await x.mes(2026, 12))[0].detalle.filter((d) => d.tipo === 'OBJETIVO').map((d) => d.comision)).toEqual(['20.00']);
  });

  it('valida escalas y objetivos', async () => {
    const x = await escenario();
    const r = await x.http.put(`/api/ventas/vendedores/${x.vendedor.id}`, { ...x.body, escalas: [{ desde: 900, porcentaje: 1 }, { desde: 500, porcentaje: 2 }] });
    expect([r.status, r.body.message]).toEqual([400, 'Escala, tramo 2: los montos deben ser crecientes']);
    expect((await x.objetivo({ monto: 0 })).status).toBe(400);
    // Sin escalas en el body se conservan las que tenía
    await x.http.put(`/api/ventas/vendedores/${x.vendedor.id}`, { ...x.body, escalas });
    const s = await x.http.put(`/api/ventas/vendedores/${x.vendedor.id}`, x.body);
    expect(s.body.escalas).toHaveLength(2);
  });
});
