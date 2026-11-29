import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase } from './helpers';
import { prepararStock } from './helpers-stock';

describe('lotes y números de serie: motor (E61)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  const escenario = async (control: 'LOTE' | 'SERIE' = 'LOTE', exigeVencimiento = false) => {
    const t = await prepararStock(app, prisma);
    const a = await t.articulo();
    const r = await t.s.http.patch(`/api/articulos/${a.id}`, { controlLote: control, exigeVencimiento });
    if (r.status !== 200) throw new Error(JSON.stringify(r.body));
    const saldosLote = async () => {
      const ss = await prisma.saldoLote.findMany({ where: { articuloId: a.id } });
      const lotes = new Map((await prisma.lote.findMany({ where: { articuloId: a.id } })).map((l) => [l.id, l.codigo]));
      return Object.fromEntries(ss.filter((x) => !x.cantidad.isZero()).map((x) => [lotes.get(x.loteId), x.cantidad.toString()]));
    };
    const lote = (codigo: string) => prisma.lote.findFirstOrThrow({ where: { articuloId: a.id, codigo } });
    const propuesta = (cantidad: number, fecha = '2026-11-06') => t.s.http.get(`/api/stock/lotes/propuesta?articuloId=${a.id}&depositoId=${t.deposito.id}&cantidad=${cantidad}&fecha=${fecha}`);
    return { ...t, a, saldosLote, lote, propuesta };
  };

  describe('artículo', () => {
    it('el control requiere stock y no cambia con existencias', async () => {
      const t = await prepararStock(app, prisma);
      const sin = await t.articulo(false);
      const r = await t.s.http.patch(`/api/articulos/${sin.id}`, { controlLote: 'LOTE' });
      expect([r.status, r.body.message]).toEqual([400, 'El control de lote o serie requiere que el artículo controle stock']);
      const a = await t.articulo();
      await t.inicial(a.id, 5, 10);
      const c = await t.s.http.patch(`/api/articulos/${a.id}`, { controlLote: 'LOTE' });
      expect([c.status, c.body.message]).toEqual([400, 'No se puede cambiar el control de lote o serie con stock']);
      const b = await t.articulo();
      const ok = await t.s.http.patch(`/api/articulos/${b.id}`, { controlLote: 'SERIE' });
      expect([ok.status, ok.body.controlLote]).toEqual([200, 'SERIE']);
    });
  });

  describe('entradas y salidas con lote', () => {
    it('la entrada crea o reusa el lote y lleva el saldo por lote', async () => {
      const x = await escenario();
      const r = await x.inicial(x.a.id, 10, 10, { renglones: [{ articuloId: x.a.id, cantidad: 10, costoUnitario: 10, lotes: [{ codigo: 'L1', vencimiento: '2027-01-31', cantidad: 6 }, { codigo: 'L2', cantidad: 4 }] }] });
      expect(r.status).toBe(201);
      expect(await x.saldosLote()).toEqual({ L1: '6', L2: '4' });
      const movs = await prisma.movimientoStock.findMany({ where: { origenId: r.body.id }, orderBy: { cantidad: 'desc' } });
      expect(movs.map((m) => [m.cantidad.toString(), m.importe.toString(), !!m.loteId])).toEqual([['6', '60', true], ['4', '40', true]]);
      // Reusa L1 (mismo vencimiento) y L2 toma el vencimiento que trae la entrada
      await x.inicial(x.a.id, 3, 10, { renglones: [{ articuloId: x.a.id, cantidad: 3, costoUnitario: 10, lotes: [{ codigo: 'L1', vencimiento: '2027-01-31', cantidad: 1 }, { codigo: 'L2', vencimiento: '2027-03-01', cantidad: 2 }] }] });
      expect(await x.saldosLote()).toEqual({ L1: '7', L2: '6' });
      expect((await x.lote('L2')).vencimiento?.toISOString().slice(0, 10)).toBe('2027-03-01');
      const otro = await x.inicial(x.a.id, 1, 10, { renglones: [{ articuloId: x.a.id, cantidad: 1, costoUnitario: 10, lotes: [{ codigo: 'L1', vencimiento: '2027-02-01', cantidad: 1 }] }] });
      expect([otro.status, otro.body.message]).toEqual([400, 'El lote L1 de ART-1 ya existe con vencimiento 31/01/2027']);
    });

    it('valida lote, suma y vencimiento obligatorio', async () => {
      const x = await escenario('LOTE', true);
      const sin = await x.inicial(x.a.id, 5, 10);
      expect([sin.status, sin.body.message]).toEqual([400, 'Indique el lote de ART-1']);
      const suma = await x.inicial(x.a.id, 5, 10, { renglones: [{ articuloId: x.a.id, cantidad: 5, costoUnitario: 10, lotes: [{ codigo: 'L1', vencimiento: '2027-01-31', cantidad: 4 }] }] });
      expect([suma.status, suma.body.message]).toEqual([400, 'Los lotes de ART-1 suman 4 y el renglón 5']);
      const vto = await x.inicial(x.a.id, 5, 10, { renglones: [{ articuloId: x.a.id, cantidad: 5, costoUnitario: 10, lotes: [{ codigo: 'L1', cantidad: 5 }] }] });
      expect([vto.status, vto.body.message]).toEqual([400, 'Indique el vencimiento del lote L1 de ART-1']);
    });

    it('la salida saca el lote indicado o el que vence antes, y nunca deja un lote negativo', async () => {
      const x = await escenario();
      await x.modo('AVISAR');
      await x.inicial(x.a.id, 10, 10, { renglones: [{ articuloId: x.a.id, cantidad: 10, costoUnitario: 10, lotes: [{ codigo: 'L2', vencimiento: '2027-03-01', cantidad: 5 }, { codigo: 'L1', vencimiento: '2027-01-31', cantidad: 5 }] }] });
      // Sin lotes: propuesta FEFO (L1 vence antes)
      const auto = await x.salida(x.a.id, 7);
      expect(auto.status).toBe(201);
      expect(await x.saldosLote()).toEqual({ L2: '3' });
      const l2 = await x.lote('L2');
      const mas = await x.salida(x.a.id, 4, { renglones: [{ articuloId: x.a.id, cantidad: 4, lotes: [{ loteId: l2.id, cantidad: 4 }] }] });
      expect([mas.status, mas.body.message]).toEqual([400, 'El lote L2 de ART-1 tiene 3 en Central']);
      const falta = await x.salida(x.a.id, 4);
      expect([falta.status, falta.body.message]).toEqual([400, 'No hay lotes suficientes de ART-1 en Central: hay 3, se piden 4']);
      const suma = await x.salida(x.a.id, 2, { renglones: [{ articuloId: x.a.id, cantidad: 2, lotes: [{ loteId: l2.id, cantidad: 1 }] }] });
      expect([suma.status, suma.body.message]).toEqual([400, 'Los lotes de ART-1 suman 1 y el renglón 2']);
    });

    it('lote vencido: bloquea o avisa según la configuración', async () => {
      const x = await escenario();
      await x.inicial(x.a.id, 5, 10, { renglones: [{ articuloId: x.a.id, cantidad: 5, costoUnitario: 10, lotes: [{ codigo: 'V1', vencimiento: '2026-10-31', cantidad: 5 }] }] });
      const v1 = await x.lote('V1');
      await x.s.http.put('/api/stock/config', { lotesVencidos: 'BLOQUEAR' });
      const b = await x.salida(x.a.id, 1, { renglones: [{ articuloId: x.a.id, cantidad: 1, lotes: [{ loteId: v1.id, cantidad: 1 }] }] });
      expect([b.status, b.body.message]).toEqual([400, 'El lote V1 de ART-1 está vencido (31/10/2026)']);
      // Con BLOQUEAR la propuesta no incluye vencidos
      expect((await x.propuesta(1)).body).toMatchObject({ lotes: [], faltante: '1' });
      await x.s.http.put('/api/stock/config', { lotesVencidos: 'AVISAR' });
      expect((await x.s.http.get('/api/stock/config')).body).toMatchObject({ lotesVencidos: 'AVISAR' });
      const a = await x.salida(x.a.id, 1, { renglones: [{ articuloId: x.a.id, cantidad: 1, lotes: [{ loteId: v1.id, cantidad: 1 }] }] });
      expect(a.status).toBe(201);
      expect(a.body.advertencias).toEqual(['El lote V1 de ART-1 está vencido (31/10/2026)']);
    });

    it('anular una entrada con el lote ya consumido da error; sin consumir restaura', async () => {
      const x = await escenario();
      const i = await x.inicial(x.a.id, 5, 10, { renglones: [{ articuloId: x.a.id, cantidad: 5, costoUnitario: 10, lotes: [{ codigo: 'L1', cantidad: 5 }] }] });
      const s = await x.salida(x.a.id, 2);
      const an = await x.s.http.post(`/api/stock/documentos/${i.body.id}/anular`, { motivo: 'Error' });
      expect([an.status, an.body.message]).toEqual([400, 'El lote L1 de ART-1 ya tiene salidas: anúlelas primero']);
      expect((await x.s.http.post(`/api/stock/documentos/${s.body.id}/anular`, { motivo: 'Error' })).status).toBe(201);
      expect(await x.saldosLote()).toEqual({ L1: '5' });
      expect((await x.s.http.post(`/api/stock/documentos/${i.body.id}/anular`, { motivo: 'Error' })).status).toBe(201);
      expect(await x.saldosLote()).toEqual({});
    });
  });

  describe('números de serie', () => {
    it('una unidad por serie, sin repetir ni volver a entrar si está en stock, y obligatorias al salir', async () => {
      const x = await escenario('SERIE');
      const ok = await x.inicial(x.a.id, 3, 100, { renglones: [{ articuloId: x.a.id, cantidad: 3, costoUnitario: 100, series: ['S1', 'S2', 'S3'] }] });
      expect(ok.status).toBe(201);
      expect(await x.saldosLote()).toEqual({ S1: '1', S2: '1', S3: '1' });
      const rep = await x.inicial(x.a.id, 2, 100, { renglones: [{ articuloId: x.a.id, cantidad: 2, costoUnitario: 100, series: ['S9', 'S9'] }] });
      expect([rep.status, rep.body.message]).toEqual([400, 'El número de serie S9 está repetido']);
      const ya = await x.inicial(x.a.id, 1, 100, { renglones: [{ articuloId: x.a.id, cantidad: 1, costoUnitario: 100, series: ['S2'] }] });
      expect([ya.status, ya.body.message]).toEqual([400, 'El número de serie S2 de ART-1 ya está en stock']);
      const frac = await x.inicial(x.a.id, 1.5, 100, { renglones: [{ articuloId: x.a.id, cantidad: 1.5, costoUnitario: 100, series: ['S7'] }] });
      expect(frac.status).toBe(400);
      const sin = await x.salida(x.a.id, 1);
      expect([sin.status, sin.body.message]).toEqual([400, 'Indique los números de serie de ART-1']);
      const s = await x.salida(x.a.id, 1, { renglones: [{ articuloId: x.a.id, cantidad: 1, series: ['S2'] }] });
      expect(s.status).toBe(201);
      expect(await x.saldosLote()).toEqual({ S1: '1', S3: '1' });
      // Propuesta de series: las más viejas
      expect((await x.propuesta(1)).body.lotes.map((l: { codigo: string }) => l.codigo)).toEqual(['S1']);
    });
  });

  describe('propuesta FEFO', () => {
    it('ordena por vencimiento, sin vencimiento al final, vencidos al final con AVISAR, y lista los disponibles', async () => {
      const x = await escenario();
      await x.inicial(x.a.id, 10, 10, { renglones: [{ articuloId: x.a.id, cantidad: 10, costoUnitario: 10, lotes: [
        { codigo: 'SIN', cantidad: 2 }, { codigo: 'MAR', vencimiento: '2027-03-01', cantidad: 2 }, { codigo: 'ENE', vencimiento: '2027-01-15', cantidad: 2 }, { codigo: 'VEN', vencimiento: '2026-10-01', cantidad: 4 },
      ] }] });
      const p = (await x.propuesta(7)).body;
      expect(p.lotes.map((l: { codigo: string; cantidad: string }) => [l.codigo, l.cantidad])).toEqual([['ENE', '2'], ['MAR', '2'], ['SIN', '2'], ['VEN', '1']]);
      expect(p.faltante).toBe('0');
      expect(p.disponibles.map((l: { codigo: string; vencido: boolean }) => [l.codigo, l.vencido])).toEqual([['VEN', true], ['ENE', false], ['MAR', false], ['SIN', false]]);
      expect((await x.propuesta(20)).body.faltante).toBe('10');
    });
  });
});
