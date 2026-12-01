import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase } from './helpers';
import { prepararStock } from './helpers-stock';

describe('costo por depósito (E62)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  const escenario = async () => {
    const t = await prepararStock(app, prisma);
    const a = await t.articulo();
    const encender = (si = true) => t.s.http.put('/api/stock/config', { costoPorDeposito: si });
    const valores = async () => {
      const ss = await prisma.saldoStock.findMany({ where: { articuloId: a.id } });
      return Object.fromEntries(ss.map((x) => [x.depositoId === t.deposito.id ? 'A' : 'B', x.valor.toString()]));
    };
    const sumaMovimientos = async (depositoId: string | null) =>
      (await prisma.movimientoStock.aggregate({ where: { articuloId: a.id, depositoId }, _sum: { importe: true } }))._sum.importe?.toString() ?? '0';
    const invariante = async () => {
      const art = await prisma.articulo.findUniqueOrThrow({ where: { id: a.id } });
      const ss = await prisma.saldoStock.findMany({ where: { articuloId: a.id } });
      expect(ss.reduce((s, x) => s + Number(x.valor), 0).toFixed(2)).toBe(Number(art.stockValor).toFixed(2));
    };
    return { ...t, a, encender, valores, sumaMovimientos, invariante };
  };

  describe('configuración', () => {
    it('apagada por defecto; al encender valúa cada depósito al promedio y reclasifica en cero', async () => {
      const x = await escenario();
      expect((await x.s.http.get('/api/stock/config')).body).toMatchObject({ costoPorDeposito: false });
      await x.inicial(x.a.id, 10, 10);
      await x.inicial(x.a.id, 5, 13, { depositoId: x.deposito2.id });
      // Promedio general: 165 / 15 = 11
      expect(await x.estado(x.a.id)).toMatchObject({ cantidad: '15', valor: '165', promedio: '11' });
      const r = await x.encender();
      expect(r.status).toBe(200);
      expect(r.body).toMatchObject({ costoPorDeposito: true });
      expect(await x.valores()).toEqual({ A: '110', B: '55' });
      await x.invariante();
      // La suma de movimientos por depósito coincide con el valor del depósito; los sin depósito suman cero
      expect(await x.sumaMovimientos(x.deposito.id)).toBe('110');
      expect(await x.sumaMovimientos(x.deposito2.id)).toBe('55');
      expect(await x.sumaMovimientos(null)).toBe('0');
      expect(await prisma.asiento.count({ where: { origenTipo: 'COSTO_POR_DEPOSITO' } })).toBe(0);
    });

    it('el resto del redondeo va al depósito de mayor cantidad; apagar y volver a encender reinicializa', async () => {
      const x = await escenario();
      await x.inicial(x.a.id, 2, 10);
      await x.inicial(x.a.id, 1, 10.01, { depositoId: x.deposito2.id });
      // 3 unidades por 30,01: promedio 10,003333
      await x.encender();
      expect(await x.valores()).toEqual({ A: '20.01', B: '10' });
      await x.invariante();
      await x.encender(false);
      expect((await x.s.http.get('/api/stock/config')).body).toMatchObject({ costoPorDeposito: false });
      await x.encender();
      expect(await x.valores()).toEqual({ A: '20.01', B: '10' });
      expect(await x.sumaMovimientos(null)).toBe('0');
    });
  });
});
