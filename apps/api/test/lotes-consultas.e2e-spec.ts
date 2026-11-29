import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, datosCompras, limpiarBase, ocAprobada } from './helpers';
import { prepararPedidos } from './helpers-pedidos';

describe('lotes y números de serie: consultas y PDF (E61)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  const texto = (t: string) => t + [...t.matchAll(/<([0-9a-f]+)>/g)].map((m) => Buffer.from(m[1], 'hex').toString('latin1')).join('');

  const escenario = async () => {
    const e = await prepararPedidos(app, prisma);
    await e.http.patch(`/api/empresas/actual/puntos-venta/${e.puntoVenta.id}`, { depositoId: e.deposito.id });
    const d = await datosCompras(prisma, e.empresaId);
    await prisma.articulo.update({ where: { id: d.articuloId }, data: { controlaStock: true, controlLote: 'LOTE' } });
    const oc = await ocAprobada(e.http, prisma, e.empresaId, d, 10, 10);
    const ir = await e.http.post('/api/compras/recepciones', {
      terceroId: d.proveedorId, fecha: '2026-11-02', depositoId: e.deposito.id, remitoNumero: '0001-00000077',
      renglones: [{ ordenCompraRenglonId: oc.renglones[0].id, cantidad: 10, lotes: [{ codigo: 'L1', vencimiento: '2026-11-20', cantidad: 6 }, { codigo: 'L2', vencimiento: '2027-06-30', cantidad: 4 }] }],
    });
    if (ir.status !== 201) throw new Error(JSON.stringify(ir.body));
    const lote = (codigo: string) => prisma.lote.findFirstOrThrow({ where: { articuloId: d.articuloId, codigo } });
    return { ...e, ...d, ir: ir.body, lote };
  };

  it('existencias por lote y vencimientos de los próximos días', async () => {
    const x = await escenario();
    const l = await x.http.get(`/api/stock/lotes?articuloId=${x.articuloId}&conStock=true`);
    expect(l.status).toBe(200);
    expect(l.body.map((f: { lote: string; cantidad: string; diasParaVencer: number | null; deposito: string }) => [f.lote, f.cantidad, f.diasParaVencer, f.deposito])).toEqual([['L1', '6', 14, 'Central'], ['L2', '4', 236, 'Central']]);
    const v = await x.http.get('/api/stock/vencimientos?dias=30');
    expect(v.body.map((f: { lote: string }) => f.lote)).toEqual(['L1']);
    expect((await x.http.get('/api/stock/vencimientos?dias=300')).body.map((f: { lote: string }) => f.lote)).toEqual(['L1', 'L2']);
    expect((await x.http.get('/api/stock/lotes?formato=xlsx')).status).toBe(200);
    // Existencias dice el control de cada artículo (pantallas de stock)
    const ex = await x.http.get(`/api/stock/existencias?articuloId=${x.articuloId}`);
    expect(ex.body.filas[0].control).toBe('LOTE');
    // El alta del artículo acepta el control vacío (formulario sin elegir)
    expect((await x.http.post('/api/articulos', { codigo: 'NUEVO-1', descripcion: 'Nuevo', alicuotaIva: 21, controlLote: null, exigeVencimiento: null })).status).toBe(201);
  });

  it('trazabilidad del lote: de qué proveedor vino y a qué cliente fue; kardex con lote', async () => {
    const x = await escenario();
    const l1 = await x.lote('L1');
    const r = await x.remito([{ articuloId: x.articuloId, descripcion: 'Producto', cantidad: 2, lotes: [{ loteId: l1.id, cantidad: 2 }] }]);
    expect(r.status).toBe(201);
    const t = await x.http.get(`/api/stock/lotes/${l1.id}/trazabilidad`);
    expect(t.status).toBe(200);
    expect(t.body.lote).toMatchObject({ codigo: 'L1', articulo: 'ART-3' });
    expect(t.body.movimientos.map((m: { documento: string; tercero: string; cantidad: string }) => [m.documento, m.tercero, m.cantidad])).toEqual([
      ['Recepción N° 1', 'Proveedor 3', '6'], ['Remito R 0001-00000001', 'Distribuidora Norte SA', '-2'],
    ]);
    const k = await x.http.get(`/api/stock/kardex?articuloId=${x.articuloId}`);
    expect(k.body.movimientos.map((m: { lote: string | null }) => m.lote)).toEqual(['L1', 'L2', 'L1']);
  });

  it('busca un número de serie', async () => {
    const x = await escenario();
    const a = await x.articulo();
    await x.http.patch(`/api/articulos/${a.id}`, { controlLote: 'SERIE' });
    await x.inicial(a.id, 2, 100, { renglones: [{ articuloId: a.id, cantidad: 2, costoUnitario: 100, series: ['SN-001', 'SN-002'] }] });
    const s = await x.http.get('/api/stock/series?numero=SN-002');
    expect(s.body).toEqual([expect.objectContaining({ lote: expect.objectContaining({ codigo: 'SN-002', articulo: a.codigo }), movimientos: [expect.objectContaining({ documento: 'Inventario inicial N° 1', cantidad: '1' })] })]);
    expect((await x.http.get('/api/stock/series?numero=NO-EXISTE')).body).toEqual([]);
  });

  it('el PDF del remito y de la factura muestran el lote y su vencimiento', async () => {
    const x = await escenario();
    const r = await x.remito([{ articuloId: x.articuloId, descripcion: 'Producto', cantidad: 7 }]);
    const pr = texto((await x.pdfTexto(`/api/ventas/remitos/${r.body.id}/pdf`)).texto);
    expect(pr).toContain('Lote L1 (vto. 20/11/2026): 6');
    expect(pr).toContain('Lote L2 (vto. 30/06/2027): 1');
    const f = await x.http.post('/api/ventas/comprobantes', { ...x.datos({ renglones: [{ origen: 'REMITO', remitoRenglonId: r.body.renglones[0].id, descripcion: 'Producto', cantidad: 7, precioUnitario: 100, alicuota: 21 }] }), emitir: true });
    const pf = texto((await x.pdfTexto(`/api/ventas/comprobantes/${f.body.id}/pdf`)).texto);
    expect(pf).toContain('Lote L1 (vto. 20/11/2026): 6');
    // Factura directa: los lotes guardados
    const f2 = await x.http.post('/api/ventas/comprobantes', { ...x.datos({ renglones: [{ articuloId: x.articuloId, descripcion: 'Producto', cantidad: 2, precioUnitario: 100, alicuota: 21 }] }), emitir: true });
    expect(f2.body.estado).toBe('AUTORIZADO');
    const pf2 = texto((await x.pdfTexto(`/api/ventas/comprobantes/${f2.body.id}/pdf`)).texto);
    expect(pf2).toContain('Lote L2 (vto. 30/06/2027): 2');
  });
});
