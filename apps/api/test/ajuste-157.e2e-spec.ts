import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase } from './helpers';
import { escenarioEjemplo } from './helpers-ajuste';

/** Entrega 157: la anulación de un ajuste por inflación se numera en el Diario después del ajuste que anula. */
describe('ajuste por inflación: numeración de la anulación (E157)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  it('al cerrar el período, el contraasiento lleva un número mayor que el ajuste', async () => {
    const e = await escenarioEjemplo(app, prisma);
    const mar = await e.s.http.post('/api/contabilidad/ajuste-inflacion', { fecha: '2026-03-31' });
    expect(mar.status).toBe(201);
    expect((await e.s.http.post(`/api/contabilidad/ajuste-inflacion/${mar.body.id}/anular`, { motivo: 'Corrección' })).status).toBe(201);
    const ej = await prisma.ejercicio.findFirstOrThrow({ where: { id: e.ej.id }, include: { periodos: { orderBy: [{ anio: 'asc' }, { mes: 'asc' }] } } });
    for (let i = 0; i < 3; i++) expect((await e.s.http.post(`/api/contabilidad/periodos/${ej.periodos[i].id}/cerrar`, {})).status).toBe(200);
    const ajuste = await prisma.asiento.findUniqueOrThrow({ where: { id: mar.body.id } });
    const contra = await prisma.asiento.findFirstOrThrow({ where: { anulaAId: mar.body.id } });
    expect(ajuste.numeroDefinitivo).not.toBeNull();
    expect(contra.numeroDefinitivo!).toBe(ajuste.numeroDefinitivo! + 1);
  });
});
