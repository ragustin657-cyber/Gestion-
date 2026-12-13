import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase } from './helpers';
import { prepararPresupuestos } from './helpers-presupuestos';

// Hoy fijo a mitad del ejercicio
jest.mock('@gestion/shared', () => ({ ...jest.requireActual('@gestion/shared'), hoyEn: () => '2026-06-15' }));

describe('revisión E78: rango por defecto de la comparación de ventas', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  it('sin hasta, compara hasta el mes actual como la comparación de resultados', async () => {
    const e = await prepararPresupuestos(app, prisma);
    const p = await e.crear('Plan');
    const v = (await e.http.get(`/api/presupuestos/${p.id}/ventas`)).body;
    const c = (await e.http.get(`/api/presupuestos/${p.id}/comparacion`)).body;
    expect(c.hasta).toBe('2026-06');
    expect(v).toMatchObject({ desde: '2026-01', hasta: '2026-06' });
  });
});
