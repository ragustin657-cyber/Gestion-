import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase } from './helpers';
import { prepararConciliacion } from './helpers-conciliacion';

describe('concurrencia en conciliación (E143)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  it('dos altas simultáneas de conciliación en la misma cuenta: una entra y la otra 409', async () => {
    const t = await prepararConciliacion(app, prisma);
    for (let i = 0; i < 3; i++) {
      await prisma.conciliacion.deleteMany({});
      const body = { cuentaBancariaId: t.ars.id, desde: '2026-10-01', hasta: '2026-10-31', saldoFinal: 0 };
      const rs = await Promise.all([t.http.post('/api/conciliacion/conciliaciones', body), t.http.post('/api/conciliacion/conciliaciones', { ...body, desde: '2026-10-15', hasta: '2026-11-15' })]);
      expect(rs.map((r) => r.status).sort()).toEqual([201, 409]);
      expect(await prisma.conciliacion.count()).toBe(1);
    }
  });

  it('dos importaciones simultáneas del mismo archivo no duplican las líneas', async () => {
    const t = await prepararConciliacion(app, prisma);
    for (let i = 0; i < 3; i++) {
      await prisma.lineaExtracto.deleteMany({});
      const buf = t.csv(['11/10/2026;DEPOSITO;0045;53.000,00', '15/10/2026;IMP LEY 25413;;-318,00']);
      const rs = await Promise.all([t.importar(buf), t.importar(buf)]);
      expect(rs.map((r) => r.status)).toEqual([201, 201]);
      expect(rs.map((r) => r.body.lineas).sort()).toEqual([0, 2]);
      expect(await prisma.lineaExtracto.count()).toBe(2);
    }
  });

  it('deshacer una importación mientras se vincula una de sus líneas: nunca quedan los dos', async () => {
    const t = await prepararConciliacion(app, prisma);
    const c = (await t.http.post('/api/conciliacion/conciliaciones', { cuentaBancariaId: t.ars.id, desde: '2026-10-01', hasta: '2026-10-31', saldoFinal: 53000 })).body;
    for (let i = 0; i < 3; i++) {
      await prisma.vinculoConciliacion.deleteMany({});
      const dep = await prisma.movimientoTesoreria.create({
        data: { empresaId: t.empresaId, fecha: new Date('2026-10-11T00:00:00Z'), tipo: 'INGRESO', cuentaBancariaId: t.ars.id, monedaCodigo: 'ARS', importe: 53000, origenTipo: 'DEPOSITO', origenId: randomUUID() },
      });
      const imp = await t.importar(t.csv([`11/10/2026;DEPOSITO;${i};53.000,00`]));
      const linea = await prisma.lineaExtracto.findFirstOrThrow({ where: { importacionId: imp.body.id } });
      const [d, v] = await Promise.all([
        t.http.post(`/api/conciliacion/importaciones/${imp.body.id}/deshacer`, {}),
        t.http.post(`/api/conciliacion/conciliaciones/${c.id}/vinculos`, { lineas: [linea.id], movimientos: [dep.id] }),
      ]);
      expect([d.status < 300, v.status < 300].filter(Boolean)).toHaveLength(1);
      const vinculos = await prisma.vinculoConciliacion.count();
      const lineas = await prisma.lineaExtracto.count({ where: { importacionId: imp.body.id } });
      expect([vinculos, lineas]).toEqual(d.status < 300 ? [0, 0] : [1, 1]);
    }
  });

  it('dos «deshacer» simultáneos de la misma importación: 200 y 400 (E144)', async () => {
    const t = await prepararConciliacion(app, prisma);
    const imp = await t.importar(t.csv(['11/10/2026;DEPOSITO;1;53.000,00']));
    const rs = await Promise.all([1, 2].map(() => t.http.post(`/api/conciliacion/importaciones/${imp.body.id}/deshacer`, {})));
    expect(rs.map((r) => r.status).sort()).toEqual([200, 400]);
    expect(rs.find((r) => r.status === 400)!.body.message).toBe('La importación ya fue deshecha');
  });

  it('reabrir la última conciliación mientras se crea la siguiente: no quedan dos abiertas (E144)', async () => {
    const t = await prepararConciliacion(app, prisma);
    for (let i = 0; i < 3; i++) {
      await prisma.conciliacion.deleteMany({});
      const oct = (await t.http.post('/api/conciliacion/conciliaciones', { cuentaBancariaId: t.ars.id, desde: '2026-10-01', hasta: '2026-10-31', saldoFinal: 0 })).body;
      const cerrar = await t.http.post(`/api/conciliacion/conciliaciones/${oct.id}/cerrar`, { version: oct.version });
      if (cerrar.status !== 200) throw new Error(JSON.stringify(cerrar.body));
      await Promise.all([
        t.http.post(`/api/conciliacion/conciliaciones/${oct.id}/reabrir`, { motivo: 'Corrección' }),
        t.http.post('/api/conciliacion/conciliaciones', { cuentaBancariaId: t.ars.id, desde: '2026-11-01', hasta: '2026-11-30', saldoFinal: 0 }),
      ]);
      expect(await prisma.conciliacion.count({ where: { estado: 'ABIERTA' } })).toBe(1);
    }
  });

  it('cerrar una conciliación mientras se importa una línea de su período: no queda cerrada con líneas pendientes (E144)', async () => {
    const t = await prepararConciliacion(app, prisma);
    for (let i = 0; i < 3; i++) {
      await prisma.conciliacion.deleteMany({});
      await prisma.lineaExtracto.deleteMany({});
      const oct = (await t.http.post('/api/conciliacion/conciliaciones', { cuentaBancariaId: t.ars.id, desde: '2026-10-01', hasta: '2026-10-31', saldoFinal: 0 })).body;
      const [c] = await Promise.all([
        t.http.post(`/api/conciliacion/conciliaciones/${oct.id}/cerrar`, { version: oct.version }),
        t.importar(t.csv([`20/10/2026;GASTO;${i};-100,00`])),
      ]);
      const pendientesEnPeriodo = await prisma.lineaExtracto.count({ where: { estado: 'PENDIENTE', fecha: { lte: new Date('2026-10-31T00:00:00Z') } } });
      if (c.status === 200) expect(pendientesEnPeriodo).toBe(0);
      else expect(c.body.message).toBe('Hay 1 líneas del extracto sin conciliar');
    }
  });
});
