import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase } from './helpers';
import { prepararStock } from './helpers-stock';

describe('lotes 61b: transferencia e inventario', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  const escenario = async (control: 'LOTE' | 'SERIE' = 'LOTE') => {
    const t = await prepararStock(app, prisma);
    const a = await t.articulo();
    await t.s.http.patch(`/api/articulos/${a.id}`, { controlLote: control });
    if (control === 'LOTE')
      await t.inicial(a.id, 10, 10, { renglones: [{ articuloId: a.id, cantidad: 10, costoUnitario: 10, lotes: [{ codigo: 'VEN', vencimiento: '2026-10-01', cantidad: 4 }, { codigo: 'MAR', vencimiento: '2027-03-01', cantidad: 6 }] }] });
    else await t.inicial(a.id, 3, 100, { renglones: [{ articuloId: a.id, cantidad: 3, costoUnitario: 100, series: ['S1', 'S2', 'S3'] }] });
    const saldos = async (depositoId?: string) => {
      const ss = await prisma.saldoLote.findMany({ where: { articuloId: a.id, ...(depositoId ? { depositoId } : {}) } });
      const lotes = new Map((await prisma.lote.findMany({ where: { articuloId: a.id } })).map((l) => [l.id, l.codigo]));
      return Object.fromEntries(ss.filter((x) => !x.cantidad.isZero()).map((x) => [lotes.get(x.loteId), x.cantidad.toString()]));
    };
    const lote = (codigo: string) => prisma.lote.findFirstOrThrow({ where: { articuloId: a.id, codigo } });
    const saldoArticulo = async (depositoId: string) => (await prisma.saldoStock.findFirst({ where: { articuloId: a.id, depositoId } }))?.cantidad.toString() ?? '0';
    return { ...t, a, saldos, lote, saldoArticulo };
  };

  describe('transferencia', () => {
    it('sin elegir toma por vencimiento (vencidos incluidos) y entra con el mismo lote; anular restaura', async () => {
      const x = await escenario();
      await x.s.http.put('/api/stock/config', { lotesVencidos: 'BLOQUEAR' });
      const tr = await x.documento({ tipo: 'TRANSFERENCIA', depositoDestinoId: x.deposito2.id, renglones: [{ articuloId: x.a.id, cantidad: 5 }] });
      expect(tr.status).toBe(201);
      expect(await x.saldos(x.deposito.id)).toEqual({ MAR: '5' });
      expect(await x.saldos(x.deposito2.id)).toEqual({ VEN: '4', MAR: '1' });
      expect(await x.saldoArticulo(x.deposito2.id)).toBe('5');
      const an = await x.s.http.post(`/api/stock/documentos/${tr.body.id}/anular`, { motivo: 'X' });
      expect(an.status).toBe(201);
      expect(await x.saldos(x.deposito.id)).toEqual({ VEN: '4', MAR: '6' });
      expect(await x.saldos(x.deposito2.id)).toEqual({});
    });

    it('con lotes elegidos y con series', async () => {
      const x = await escenario();
      const mar = await x.lote('MAR');
      const tr = await x.documento({ tipo: 'TRANSFERENCIA', depositoDestinoId: x.deposito2.id, renglones: [{ articuloId: x.a.id, cantidad: 2, lotes: [{ loteId: mar.id, cantidad: 2 }] }] });
      expect(tr.status).toBe(201);
      expect(await x.saldos(x.deposito2.id)).toEqual({ MAR: '2' });
      const y = await escenario('SERIE');
      const sin = await y.documento({ tipo: 'TRANSFERENCIA', depositoDestinoId: y.deposito2.id, renglones: [{ articuloId: y.a.id, cantidad: 1 }] });
      expect([sin.status, sin.body.message]).toEqual([400, 'Indique los números de serie de ART-1']);
      const ok = await y.documento({ tipo: 'TRANSFERENCIA', depositoDestinoId: y.deposito2.id, renglones: [{ articuloId: y.a.id, cantidad: 1, series: ['S2'] }] });
      expect(ok.status).toBe(201);
      expect(await y.saldos(y.deposito2.id)).toEqual({ S2: '1' });
    });
  });

  describe('inventario físico', () => {
    it('por lote: sobrante, faltante, omitido en cero y lote nuevo', async () => {
      const x = await escenario();
      const mar = await x.lote('MAR');
      const sin = await x.documento({ tipo: 'INVENTARIO', renglones: [{ articuloId: x.a.id, cantidadContada: 10 }] });
      expect([sin.status, sin.body.message]).toEqual([400, 'Indique los lotes contados de ART-1']);
      // MAR: 6 → 7 (sobrante 1); VEN omitido (4 → 0, faltante 4); NUE nuevo 2 (sobrante 2)
      const inv = await x.documento({ tipo: 'INVENTARIO', renglones: [{ articuloId: x.a.id, cantidadContada: 9, lotes: [{ loteId: mar.id, cantidadContada: 7 }, { codigo: 'NUE', vencimiento: '2027-08-01', cantidadContada: 2 }] }] });
      expect(inv.status).toBe(201);
      expect(await x.saldos(x.deposito.id)).toEqual({ MAR: '7', NUE: '2' });
      expect(await x.saldoArticulo(x.deposito.id)).toBe('9');
      expect(inv.body.renglones[0].cantidad).toBe('-1');
      expect(await x.renglonesAsiento(inv.body.asientoId)).toEqual([['1.1.05.001', 'H 10.00'], ['4.2.04', 'H 30.00'], ['5.2.06', 'D 40.00']]);
    });

    it('series: contada 0 sale, serie nueva entra', async () => {
      const x = await escenario('SERIE');
      const inv = await x.documento({ tipo: 'INVENTARIO', renglones: [{ articuloId: x.a.id, cantidadContada: 3, series: ['S1', 'S3', 'S9'] }] });
      expect(inv.status).toBe(201);
      expect(await x.saldos(x.deposito.id)).toEqual({ S1: '1', S3: '1', S9: '1' });
    });
  });
  describe('revisión 61b', () => {
    it('anular la transferencia de una serie funciona en los dos sentidos entre depósitos', async () => {
      const x = await escenario('SERIE');
      const t1 = await x.documento({ tipo: 'TRANSFERENCIA', depositoDestinoId: x.deposito2.id, renglones: [{ articuloId: x.a.id, cantidad: 1, series: ['S2'] }] });
      expect((await x.s.http.post(`/api/stock/documentos/${t1.body.id}/anular`, { motivo: 'X' })).status).toBe(201);
      await x.documento({ tipo: 'TRANSFERENCIA', depositoDestinoId: x.deposito2.id, renglones: [{ articuloId: x.a.id, cantidad: 1, series: ['S3'] }] });
      const t3 = await x.documento({ tipo: 'TRANSFERENCIA', depositoId: x.deposito2.id, depositoDestinoId: x.deposito.id, renglones: [{ articuloId: x.a.id, cantidad: 1, series: ['S3'] }] });
      expect(t3.status).toBe(201);
      expect((await x.s.http.post(`/api/stock/documentos/${t3.body.id}/anular`, { motivo: 'X' })).status).toBe(201);
      expect(await x.saldos(x.deposito.id)).toEqual({ S1: '1', S2: '1' });
      expect(await x.saldos(x.deposito2.id)).toEqual({ S3: '1' });
    });
  });
});
