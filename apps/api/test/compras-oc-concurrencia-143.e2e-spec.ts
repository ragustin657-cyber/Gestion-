import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, datosCompras, limpiarBase, ocAprobada, sesion } from './helpers';

const PERMISOS = ['oc.ver', 'oc.crear', 'oc.aprobar', 'oc.anular', 'ir.ver', 'ir.crear', 'ir.anular'] as const;

describe('anular o cerrar una OC mientras se recibe (E143)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  async function carrera(accion: 'anular' | 'cerrar') {
    const s = await sesion(app, prisma, { permisos: [...PERMISOS] });
    const d = await datosCompras(prisma, s.empresa.id);
    for (let i = 0; i < 4; i++) {
      const oc = await ocAprobada(s.http, prisma, s.empresa.id, d);
      const [a, r] = await Promise.all([
        s.http.post(`/api/compras/ordenes/${oc.id}/${accion}`, { version: oc.version, motivo: 'Error' }),
        s.http.post('/api/compras/recepciones', { terceroId: d.proveedorId, fecha: '2026-11-06', remitoNumero: `1-${1000 + i}`, renglones: [{ ordenCompraRenglonId: oc.renglones[0].id, cantidad: 4 }] }),
      ]);
      const final = await prisma.ordenCompra.findUniqueOrThrow({ where: { id: oc.id }, include: { renglones: true } });
      expect([a.status < 300, r.status < 300].filter(Boolean)).toHaveLength(1);
      expect(final.estado).toBe(a.status < 300 ? (accion === 'anular' ? 'ANULADA' : 'CUMPLIDA') : 'PARCIALMENTE_RECIBIDA');
      expect(final.renglones[0].cantidadRecibida.toString()).toBe(r.status < 300 ? '4' : '0');
    }
  }

  it('anular una OC y recibirla al mismo tiempo: entra solo una de las dos', () => carrera('anular'));
  it('cerrar una OC y recibirla al mismo tiempo: entra solo una de las dos', () => carrera('cerrar'));
});
