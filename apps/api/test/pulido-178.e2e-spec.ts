import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase } from './helpers';
import { prepararTesoreria } from './helpers-tesoreria';

/** E178: menores diferidos (E146: ingreso con efectivo contra un cambio de sucursal de la caja). */
describe('pulido E178', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  afterAll(async () => app.close());

  it('E146: un ingreso con efectivo y un cambio de sucursal a la vez nunca dejan el ingreso en la sucursal vieja', async () => {
    for (let i = 0; i < 4; i++) {
      await limpiarBase(prisma);
      const t = await prepararTesoreria(app, prisma);
      const [ing, cambio] = await Promise.all([
        t.http.post('/api/tesoreria/ingresos', { fecha: '2026-11-10', cajaId: t.cajaCen.id, origen: 'CLIENTE', terceroId: t.clienteId, concepto: 'Cobranza', efectivo: { importe: 100 }, cheques: [], transferencias: [] }),
        t.http.patch(`/api/tesoreria/cajas/${t.cajaCen.id}`, { sucursalId: t.ros.id }),
      ]);
      const caja = await prisma.caja.findUniqueOrThrow({ where: { id: t.cajaCen.id } });
      if (ing.status === 201) {
        const ingreso = await prisma.ingresoValores.findUniqueOrThrow({ where: { id: ing.body.id } });
        expect(ingreso.sucursalId).toBe(caja.sucursalId);
      }
      expect([ing.status === 201, cambio.status === 200]).not.toEqual([false, false]);
    }
  });
});
