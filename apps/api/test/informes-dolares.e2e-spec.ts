import { INestApplication } from '@nestjs/common';
import ExcelJS from 'exceljs';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase } from './helpers';
import { escenarioInformes } from './helpers-informes';

describe('E79: informes de gestión en dólares', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  const nov = 'desde=2026-11-01&hasta=2026-11-30';
  const preparar = async () => {
    const e = await escenarioInformes(app, prisma);
    await e.cotizacionUsd('2026-11-01', 100);
    await e.cotizacionUsd('2026-11-10', 125);
    await e.emitir({ fecha: '2026-11-10', fechaVencimiento: '2026-12-10', renglones: [e.ren(e.a.id, 1, 500)] });
    return e;
  };

  it('ventas y márgenes: cada renglón a la cotización de su fecha', async () => {
    const e = await preparar();
    const ars = (await e.http.get(`/api/informes/ventas?${nov}`)).body;
    expect(ars).toMatchObject({ moneda: 'ARS', totales: { ventas: '1560.00' } });
    const v = (await e.http.get(`/api/informes/ventas?${nov}&moneda=USD`)).body;
    expect(v.moneda).toBe('USD');
    expect(v.totales).toMatchObject({ ventas: '14.60', sinCosto: '3.00' });
    const porMes = (await e.http.get(`/api/informes/ventas?${nov}&agrupar=mes&moneda=USD`)).body;
    expect(porMes.filas[0]).toMatchObject({ clave: '2026-11', ventas: '14.60' });
    const m = (await e.http.get(`/api/informes/margenes?${nov}&moneda=USD`)).body;
    expect(m.moneda).toBe('USD');
    expect(new Set(m.filas.map((f: { ventas: string }) => f.ventas)).size).toBeGreaterThan(0);
    expect(Number(m.totales.ventas)).toBeCloseTo(11.6, 2);
  });

  it('antigüedad y rotación: saldos a la cotización del corte; sin saldo no exige cotización', async () => {
    const e = await preparar();
    const ars = (await e.http.get('/api/informes/antiguedad?tipo=clientes&fecha=2026-12-31')).body;
    const usd = (await e.http.get('/api/informes/antiguedad?tipo=clientes&fecha=2026-12-31&moneda=USD')).body;
    expect(usd.moneda).toBe('USD');
    expect(usd.filas.length).toBe(ars.filas.length);
    for (const f of usd.filas) {
      const a = ars.filas.find((x: { terceroId: string }) => x.terceroId === f.terceroId);
      expect(f.total).toBe((Number(a.total) / 125).toFixed(2));
    }
    expect(Number(usd.totales.total)).toBeCloseTo(Number(ars.totales.total) / 125, 1);
    // Stock inicial al 31/10 es cero: no hace falta cotización anterior al 01/11
    const r = await e.http.get(`/api/informes/rotacion?${nov}&moneda=USD`);
    expect(r.status).toBe(200);
    const rArs = (await e.http.get(`/api/informes/rotacion?${nov}`)).body;
    expect(r.body.totales.stockFinal).toBe((Number(rArs.totales.stockFinal) / 125).toFixed(2));
    expect(r.body.totales.stockInicial).toBe('0.00');
  });

  it('tablero en dólares: indicadores convertidos y sin tarjeta de presupuesto', async () => {
    const e = await preparar();
    const t = (await e.http.get(`/api/informes/tablero?${nov}&moneda=USD`)).body;
    expect(t.moneda).toBe('USD');
    // En las pruebas hoy es 06/11/2026: el tablero mide hasta hoy (la venta del 10/11 queda afuera)
    expect(t.indicadores.ventas.valor).toBe('10.60');
    expect(t.indicadores.presupuesto).toBeNull();
    expect(t.ventasPorMes.find((m: { mes: string }) => m.mes === '2026-11').ventas).toBe('10.60');
  });

  it('errores: falta cotización, moneda de hoy y dólares a la vez, moneda inválida', async () => {
    const e = await escenarioInformes(app, prisma);
    await prisma.cotizacion.deleteMany({ where: { empresaId: e.empresaId } });
    await e.cotizacionUsd('2026-11-05', 100);
    const sin = await e.http.get(`/api/informes/ventas?${nov}&moneda=USD`);
    expect(sin.status).toBe(400);
    expect(sin.body.message).toBe('No hay cotización de USD para el 03/11/2026');
    const ambas = await e.http.get(`/api/informes/ventas?${nov}&moneda=USD&reexpresar=true`);
    expect(ambas.status).toBe(400);
    expect(ambas.body.message).toBe('Elija moneda de hoy o dólares, no ambas');
    const mala = await e.http.get(`/api/informes/margenes?${nov}&moneda=EUR`);
    expect(mala.status).toBe(400);
    expect(mala.body.message).toBe('Moneda inválida: use ARS o USD');
  });

  it('la exportación en dólares lo dice en el subtítulo', async () => {
    const e = await preparar();
    const xl = await e.http.get(`/api/informes/ventas?${nov}&moneda=USD&formato=xlsx`).buffer(true).parse((res, cb) => {
      const partes: Buffer[] = [];
      res.on('data', (c: Buffer) => partes.push(c));
      res.on('end', () => cb(null, Buffer.concat(partes)));
    });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(xl.body);
    const textos: string[] = [];
    wb.worksheets[0].eachRow((row) => textos.push((row.values as unknown[]).slice(1).join(' ')));
    expect(textos.some((t) => t.includes('En dólares'))).toBe(true);
  });

  it('revisión E79: antigüedad suma los importes convertidos, a favor con signo, y el stock inicial usa la cotización del día anterior', async () => {
    const e = await preparar();
    await e.cotizacionUsd('2026-12-31', 300);
    // Cliente Y paga de más: queda a favor
    await e.cobro(5000, '2026-11-05', e.y.id);
    const usd = (await e.http.get('/api/informes/antiguedad?tipo=clientes&fecha=2026-12-31&moneda=USD')).body;
    const campos = ['aVencer', 'd1_30', 'd31_60', 'd61_90', 'mas90', 'aFavor'] as const;
    const suma = (xs: string[]) => xs.reduce((a, x) => a + Math.round(Number(x) * 100), 0);
    for (const f of usd.filas) expect(Math.round(Number(f.total) * 100)).toBe(suma(campos.map((c) => f[c])));
    for (const c of [...campos, 'total']) expect(Math.round(Number(usd.totales[c]) * 100)).toBe(suma(usd.filas.map((f: Record<string, string>) => f[c])));
    expect(Number(usd.filas.find((f: { terceroId: string }) => f.terceroId === e.y.id).aFavor)).toBeLessThan(0);
    // Stock anterior al desde: cotización del 31/10 (80), no la del 01/11
    const b = await e.articulo();
    await e.inicial(b.id, 10, 8, { fecha: '2026-10-20' });
    await e.cotizacionUsd('2026-10-31', 80);
    const r = (await e.http.get(`/api/informes/rotacion?${nov}&moneda=USD`)).body;
    expect(r.filas.find((f: { articuloId: string }) => f.articuloId === b.id).stockInicial).toBe('1.00');
    // Sin cotización para el día anterior al desde: 400 en rotación
    await prisma.cotizacion.deleteMany({ where: { empresaId: e.empresaId, fecha: { lt: new Date('2026-11-01T00:00:00Z') } } });
    const sin = await e.http.get(`/api/informes/rotacion?${nov}&moneda=USD`);
    expect(sin.body.message).toBe('No hay cotización de USD para el 31/10/2026');
  });
});
