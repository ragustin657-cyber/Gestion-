import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, facturaPendiente, limpiarBase } from './helpers';
import { prepararConciliacion } from './helpers-conciliacion';

describe('anular resúmenes y liquidaciones de tarjeta mientras se concilia (E145)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  it('anular el resumen y vincular su débito al mismo tiempo: entra solo una de las dos', async () => {
    const t = await prepararConciliacion(app, prisma);
    const amex = (await t.http.post('/api/tesoreria/tarjetas-corporativas', { nombre: 'Amex', ultimosDigitos: '1234', cuentaBancariaId: t.ars.id })).body as { id: string };
    const c = (await t.http.post('/api/conciliacion/conciliaciones', { cuentaBancariaId: t.ars.id, desde: '2026-11-01', hasta: '2026-11-30', saldoFinal: 0 })).body as { id: string };
    for (let i = 0; i < 3; i++) {
      const fc = await facturaPendiente(t.http, prisma, { proveedorId: t.proveedorId, neto: 15000 });
      const b = await t.http.post('/api/pagos/ordenes', { terceroId: t.proveedorId, fecha: '2026-11-10', imputaciones: [{ movimientoId: fc.movimientoId, importe: 18150 }] });
      const op = (await t.http.post(`/api/pagos/ordenes/${b.body.id}/confirmar`, { version: b.body.version })).body;
      const pago = await t.http.post(`/api/pagos/ordenes/${op.id}/pagar`, { version: op.version, fechaPago: '2026-11-15', medios: [{ tipo: 'TARJETA_CORPORATIVA', monedaCodigo: 'ARS', importe: 18150, tarjetaCorporativaId: amex.id }] });
      if (pago.status !== 200) throw new Error(JSON.stringify(pago.body));
      const consumo = await prisma.consumoTarjetaCorporativa.findFirstOrThrow({ where: { origenId: op.id } });
      const r = await t.http.post('/api/tesoreria/resumenes-tarjeta-corporativa', { tarjetaId: amex.id, fechaCierre: '2026-11-20', fechaPago: '2026-11-25', consumoIds: [consumo.id], cargos: 0, ivaCargos: 0 });
      if (r.status !== 201) throw new Error(JSON.stringify(r.body));
      const imp = await t.importar(t.csv([`25/11/2026;PAGO AMEX;${i};-18.150,00`]));
      const linea = await prisma.lineaExtracto.findFirstOrThrow({ where: { importacionId: imp.body.id } });
      const mov = await prisma.movimientoTesoreria.findFirstOrThrow({ where: { origenId: r.body.id, anulado: false } });
      const [a, v] = await Promise.all([
        t.http.post(`/api/tesoreria/resumenes-tarjeta-corporativa/${r.body.id}/anular`, { motivo: 'Mal cargado' }),
        t.http.post(`/api/conciliacion/conciliaciones/${c.id}/vinculos`, { lineas: [linea.id], movimientos: [mov.id] }),
      ]);
      expect([a.status < 300, v.status < 300].filter(Boolean)).toHaveLength(1);
      const final = await prisma.movimientoTesoreria.findUniqueOrThrow({ where: { id: mov.id } });
      expect(final.anulado && final.vinculoId !== null).toBe(false);
    }
  });

  it('anular la liquidación de tarjeta y vincular su crédito al mismo tiempo: entra solo una de las dos', async () => {
    const t = await prepararConciliacion(app, prisma);
    const visa = (await t.http.post('/api/tesoreria/tarjetas', { nombre: 'Visa crédito', tipo: 'CREDITO', cuentaBancariaId: t.ars.id })).body as { id: string };
    const c = (await t.http.post('/api/conciliacion/conciliaciones', { cuentaBancariaId: t.ars.id, desde: '2026-11-01', hasta: '2026-11-30', saldoFinal: 0 })).body as { id: string };
    for (let i = 0; i < 3; i++) {
      const ing = await t.http.post('/api/tesoreria/ingresos', { fecha: '2026-11-05', cajaId: t.cajaCen.id, origen: 'CLIENTE', terceroId: t.clienteId, concepto: 'Cobranza', cupones: [{ tarjetaId: visa.id, numero: `10${i}`, importe: 1000 }] });
      if (ing.status !== 201) throw new Error(JSON.stringify(ing.body));
      const cupones = await prisma.cuponTarjeta.findMany({ where: { ingresoId: ing.body.id } });
      const l = await t.http.post('/api/tesoreria/liquidaciones-tarjeta', { tarjetaId: visa.id, fecha: '2026-11-06', cuponIds: cupones.map((x) => x.id), arancel: 0, ivaArancel: 0, impuestos: [], neto: 1000 });
      if (l.status !== 201) throw new Error(JSON.stringify(l.body));
      const imp = await t.importar(t.csv([`06/11/2026;LIQ VISA;${i};1.000,00`]));
      const linea = await prisma.lineaExtracto.findFirstOrThrow({ where: { importacionId: imp.body.id } });
      const mov = await prisma.movimientoTesoreria.findFirstOrThrow({ where: { origenId: l.body.id, anulado: false } });
      const [a, v] = await Promise.all([
        t.http.post(`/api/tesoreria/liquidaciones-tarjeta/${l.body.id}/anular`, { motivo: 'Mal cargada' }),
        t.http.post(`/api/conciliacion/conciliaciones/${c.id}/vinculos`, { lineas: [linea.id], movimientos: [mov.id] }),
      ]);
      expect([a.status < 300, v.status < 300].filter(Boolean)).toHaveLength(1);
      const final = await prisma.movimientoTesoreria.findUniqueOrThrow({ where: { id: mov.id } });
      expect(final.anulado && final.vinculoId !== null).toBe(false);
    }
  });
});
