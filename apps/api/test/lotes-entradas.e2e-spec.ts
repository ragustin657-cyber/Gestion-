import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, datosCompras, limpiarBase, ocAprobada } from './helpers';
import { prepararStock } from './helpers-stock';

describe('lotes y números de serie: entradas (E61)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  let remito = 300;
  let numero = 900;
  const escenario = async (control: 'LOTE' | 'SERIE' = 'LOTE') => {
    const t = await prepararStock(app, prisma);
    const d = await datosCompras(prisma, t.s.empresaId);
    await prisma.articulo.update({ where: { id: d.articuloId }, data: { controlaStock: true, controlLote: control } });
    const http = t.s.http;
    const recibir = async (cantidad: number, precio: number, renglon: Record<string, unknown> = {}) => {
      const oc = await ocAprobada(http, prisma, t.s.empresaId, d, cantidad, precio);
      return http.post('/api/compras/recepciones', {
        terceroId: d.proveedorId, fecha: '2026-11-05', depositoId: t.deposito.id, remitoNumero: `0001-${String(++remito).padStart(8, '0')}`,
        renglones: [{ ordenCompraRenglonId: oc.renglones[0].id, cantidad, ...renglon }],
      });
    };
    const factura = (renglones: Record<string, unknown>[], o: Record<string, unknown> = {}) => {
      const neto = renglones.reduce((s, r) => s + Number(r.cantidad) * Number(r.precioUnitario), 0);
      return http.post('/api/compras/comprobantes', {
        terceroId: d.proveedorId, tipo: 'FACTURA', letra: 'A', puntoVenta: 1, numero: ++numero, fechaEmision: '2026-11-05', fechaContable: '2026-11-05',
        monedaCodigo: 'ARS', totalDeclarado: Math.round(neto * 121) / 100, aceptoDiferencias: true, depositoId: t.deposito.id,
        renglones: renglones.map((r) => ({ descripcion: 'Mercadería', alicuotaIva: 21, ...r })), ...o,
      });
    };
    const saldosLote = async () => {
      const ss = await prisma.saldoLote.findMany({ where: { articuloId: d.articuloId } });
      const lotes = new Map((await prisma.lote.findMany({ where: { articuloId: d.articuloId } })).map((l) => [l.id, l.codigo]));
      return Object.fromEntries(ss.filter((x) => !x.cantidad.isZero()).map((x) => [lotes.get(x.loteId), x.cantidad.toString()]));
    };
    return { ...t, ...d, recibir, factura, saldosLote };
  };

  it('recepción en dos lotes y factura desde la recepción con diferencia de precio', async () => {
    const x = await escenario();
    const sin = await x.recibir(10, 10);
    expect([sin.status, sin.body.message]).toEqual([400, 'Indique el lote de ART-1']);
    const ir = await x.recibir(10, 10, { lotes: [{ codigo: 'L1', vencimiento: '2027-01-31', cantidad: 6 }, { codigo: 'L2', cantidad: 4 }] });
    expect(ir.status).toBe(201);
    expect(await x.saldosLote()).toEqual({ L1: '6', L2: '4' });
    expect(await x.estado(x.articuloId)).toMatchObject({ cantidad: '10', valor: '100' });
    // Factura a 12: la diferencia (20) se calcula sobre lo recibido en los dos lotes
    const f = await x.factura([{ origen: 'RECEPCION', informeRecepcionRenglonId: ir.body.renglones[0].id, cantidad: 10, precioUnitario: 12 }]);
    expect(f.status).toBe(201);
    expect(await x.estado(x.articuloId)).toMatchObject({ cantidad: '10', valor: '120' });
    // Anular la recepción con lotes sin consumir: el saldo de los lotes vuelve a cero
    await x.s.http.post(`/api/compras/comprobantes/${f.body.id}/anular`, { motivo: 'X' });
    const an = await x.s.http.post(`/api/compras/recepciones/${ir.body.id}/anular`, { motivo: 'X' });
    expect(an.status).toBeLessThan(300);
    expect(await x.saldosLote()).toEqual({});
  });

  it('valida la suma de los lotes de la recepción', async () => {
    const x = await escenario();
    const r = await x.recibir(10, 10, { lotes: [{ codigo: 'L1', cantidad: 6 }] });
    expect([r.status, r.body.message]).toEqual([400, 'Los lotes de ART-1 suman 6 y el renglón 10']);
  });

  it('anular la recepción con el lote ya consumido da error', async () => {
    const x = await escenario();
    const ir = await x.recibir(5, 10, { lotes: [{ codigo: 'L1', cantidad: 5 }] });
    await x.salida(x.articuloId, 2);
    const an = await x.s.http.post(`/api/compras/recepciones/${ir.body.id}/anular`, { motivo: 'X' });
    expect([an.status, an.body.message]).toEqual([400, 'El lote L1 de ART-1 ya tiene salidas: anúlelas primero']);
  });

  it('compra directa con lotes y con números de serie', async () => {
    const x = await escenario();
    const sin = await x.factura([{ origen: 'DIRECTO', articuloId: x.articuloId, cantidad: 4, precioUnitario: 50 }]);
    expect([sin.status, sin.body.message]).toEqual([400, 'Indique el lote de ART-1']);
    const f = await x.factura([{ origen: 'DIRECTO', articuloId: x.articuloId, cantidad: 4, precioUnitario: 50, lotes: [{ codigo: 'C1', cantidad: 3 }, { codigo: 'C2', cantidad: 1 }] }]);
    expect(f.status).toBe(201);
    expect(await x.saldosLote()).toEqual({ C1: '3', C2: '1' });
    expect(await x.estado(x.articuloId)).toMatchObject({ cantidad: '4', valor: '200' });
    await x.s.http.post(`/api/compras/comprobantes/${f.body.id}/anular`, { motivo: 'X' });
    expect(await x.saldosLote()).toEqual({});
  });

  it('E174: la cantidad del lote se redondea a 4 decimales como la del renglón', async () => {
    const x = await escenario();
    const f = await x.factura([{ origen: 'DIRECTO', articuloId: x.articuloId, cantidad: 1.00005, precioUnitario: 50, lotes: [{ codigo: 'C1', cantidad: 1.00005 }] }]);
    expect([f.status, f.body.message]).toEqual([201, undefined]);
    expect(await x.saldosLote()).toEqual({ C1: '1.0001' });
  });

  it('E176: una cantidad de lote infinita (1e309 en el JSON) se rechaza al validar', async () => {
    const x = await escenario();
    const cuerpo = `{"terceroId":"${x.proveedorId}","tipo":"FACTURA","letra":"A","puntoVenta":1,"numero":${++numero},"fechaEmision":"2026-11-05","fechaContable":"2026-11-05",`
      + `"monedaCodigo":"ARS","totalDeclarado":60.5,"aceptoDiferencias":true,"depositoId":"${x.deposito.id}",`
      + `"renglones":[{"origen":"DIRECTO","descripcion":"Mercadería","articuloId":"${x.articuloId}","cantidad":1,"precioUnitario":50,"alicuotaIva":21,"lotes":[{"codigo":"C1","cantidad":1e309}]}]}`;
    const r = await request(app.getHttpServer()).post('/api/compras/comprobantes').set('Authorization', `Bearer ${x.s.token}`).set('Content-Type', 'application/json').send(cuerpo);
    expect([r.status, r.body.message]).toEqual([400, 'Número inválido']);
  });

  it('series: una por unidad y sin repetir entre renglones', async () => {
    const x = await escenario('SERIE');
    const rep = await x.factura([
      { origen: 'DIRECTO', articuloId: x.articuloId, cantidad: 1, precioUnitario: 50, series: ['A1'] },
      { origen: 'DIRECTO', articuloId: x.articuloId, cantidad: 1, precioUnitario: 50, series: ['A1'] },
    ]);
    expect([rep.status, rep.body.message]).toEqual([400, 'El número de serie A1 está repetido']);
    const ir = await x.recibir(2, 10, { series: ['S1', 'S2'] });
    expect(ir.status).toBe(201);
    expect(await x.saldosLote()).toEqual({ S1: '1', S2: '1' });
  });
});
