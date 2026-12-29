import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { esperarBloqueados, pidDe } from './helpers-bloqueos';
import { crearApp, facturaPendiente, limpiarBase } from './helpers';
import { prepararTesoreria } from './helpers-tesoreria';

/** Entrega 116: pagos con tarjeta corporativa y pago del resumen. */
describe('tarjeta corporativa (116)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  const escenario = async () => {
    const t = await prepararTesoreria(app, prisma);
    const amex = await t.http.post('/api/tesoreria/tarjetas-corporativas', { nombre: 'Amex corporativa', ultimosDigitos: '1234', cuentaBancariaId: t.ars.id });
    if (amex.status !== 201) throw new Error(JSON.stringify(amex.body));
    /** OP de 18.150 (factura de 15.000 + IVA) aprobada. */
    const op = async () => {
      const fc = await facturaPendiente(t.http, prisma, { proveedorId: t.proveedorId, neto: 15000 });
      const b = await t.http.post('/api/pagos/ordenes', { terceroId: t.proveedorId, fecha: '2026-11-10', imputaciones: [{ movimientoId: fc.movimientoId, importe: 18150 }] });
      return (await t.http.post(`/api/pagos/ordenes/${b.body.id}/confirmar`, { version: b.body.version })).body as { id: string; version: number };
    };
    const pagar = (o: { id: string; version: number }, medios: object[]) => t.http.post(`/api/pagos/ordenes/${o.id}/pagar`, { version: o.version, fechaPago: '2026-11-15', medios });
    return { ...t, amex: amex.body as { id: string; cuentaContableId: string }, op, pagar };
  };

  it('maestro: valida cuenta en pesos y nombre único; usa la cuenta de tarjetas corporativas a pagar', async () => {
    const x = await escenario();
    const c = await prisma.cuentaContable.findUniqueOrThrow({ where: { id: x.amex.cuentaContableId } });
    expect([c.codigo, c.nombre]).toEqual(['2.1.01.004', 'Tarjetas corporativas a pagar']);
    const rep = await x.http.post('/api/tesoreria/tarjetas-corporativas', { nombre: 'Amex corporativa', cuentaBancariaId: x.ars.id });
    expect([rep.status, rep.body.message]).toEqual([400, 'Ya existe la tarjeta corporativa Amex corporativa']);
    const l = await x.http.get('/api/tesoreria/tarjetas-corporativas');
    expect(l.body.map((t: { nombre: string }) => t.nombre)).toEqual(['Amex corporativa']);
    expect((await x.rosario.post('/api/tesoreria/tarjetas-corporativas', { nombre: 'Otra', cuentaBancariaId: x.ars.id })).status).toBe(403);
  });

  it('pagar una OP con tarjeta corporativa: pasivo de la tarjeta, sin egreso, y consumo pendiente', async () => {
    const x = await escenario();
    const o = await x.op();
    const usd = await x.pagar(o, [{ tipo: 'TARJETA_CORPORATIVA', monedaCodigo: 'USD', importe: 18150, tarjetaCorporativaId: x.amex.id }]);
    expect([usd.status, usd.body.message]).toEqual([400, 'La tarjeta corporativa solo admite pagos en pesos']);
    const mal = await x.pagar(o, [{ tipo: 'TARJETA_CORPORATIVA', monedaCodigo: 'ARS', importe: 18150 }]);
    expect([mal.status, mal.body.message]).toEqual([400, 'Indique una tarjeta corporativa válida']);
    const movs = await prisma.movimientoTesoreria.count();
    const p = await x.pagar(o, [
      { tipo: 'TARJETA_CORPORATIVA', monedaCodigo: 'ARS', importe: 10000, tarjetaCorporativaId: x.amex.id },
      { tipo: 'TRANSFERENCIA', monedaCodigo: 'ARS', importe: 8150, cuentaBancariaId: x.ars.id },
    ]);
    expect(p.status).toBe(200);
    expect(await x.asiento(p.body.asientoId)).toEqual({ '2.1.01.001': ['18150', '0'], '2.1.01.004': ['0', '10000'], '1.1.01.002': ['0', '8150'] });
    expect(await prisma.movimientoTesoreria.count()).toBe(movs + 1);
    const cons = (await x.http.get(`/api/tesoreria/tarjetas-corporativas/${x.amex.id}/consumos`).query({ pendientes: 'true' })).body as { id: string; importe: string; descripcion: string; fecha: string }[];
    expect(cons.map((c) => [c.importe, c.fecha])).toEqual([['10000.00', '2026-11-15']]);
    expect(cons[0].descripcion).toMatch(/^OP 0001-0000000\d - /);
  });

  it('pagar el resumen: débito del banco, cargos con IVA y consumos incluidos; anular OP y resumen', async () => {
    const x = await escenario();
    const o1 = await x.op();
    const p1 = await x.pagar(o1, [{ tipo: 'TARJETA_CORPORATIVA', monedaCodigo: 'ARS', importe: 18150, tarjetaCorporativaId: x.amex.id }]);
    const o2 = await x.op();
    const p2 = await x.pagar(o2, [{ tipo: 'TARJETA_CORPORATIVA', monedaCodigo: 'ARS', importe: 18150, tarjetaCorporativaId: x.amex.id }]);
    expect([p1.status, p2.status]).toEqual([200, 200]);
    const cons = (await x.http.get(`/api/tesoreria/tarjetas-corporativas/${x.amex.id}/consumos`).query({ pendientes: 'true' })).body as { id: string }[];
    const uno = cons[0].id;
    const base = { tarjetaId: x.amex.id, fechaCierre: '2026-11-20', fechaPago: '2026-11-25', consumoIds: [uno], cargos: 1000, ivaCargos: 210 };
    expect((await x.http.post('/api/tesoreria/resumenes-tarjeta-corporativa', { ...base, consumoIds: [] })).body.message).toBe('Indique los consumos del resumen');
    expect((await x.http.post('/api/tesoreria/resumenes-tarjeta-corporativa', { ...base, fechaCierre: '2026-11-14' })).body.message).toBe('Hay consumos posteriores a la fecha de cierre');
    expect((await x.http.post('/api/tesoreria/resumenes-tarjeta-corporativa', { ...base, fechaPago: '2026-11-19' })).body.message).toBe('La fecha de pago no puede ser anterior al cierre');
    const r = await x.http.post('/api/tesoreria/resumenes-tarjeta-corporativa', base);
    expect(r.status).toBe(201);
    expect(r.body.total).toBe('19360.00');
    expect(await x.asiento(r.body.asientoId)).toEqual({ '2.1.01.004': ['18150', '0'], '5.2.02': ['1000', '0'], '1.1.03.001': ['210', '0'], '1.1.01.002': ['0', '19360'] });
    expect(await x.saldoBanco(x.ars.id)).toBe(-19360);
    expect((await x.http.post('/api/tesoreria/resumenes-tarjeta-corporativa', base)).body.message).toBe('Un consumo ya está en otro resumen o fue anulado');
    // La OP cuyo consumo está en el resumen no se anula; la otra sí, y su consumo deja de estar pendiente
    const consumoDe = async (opId: string) => prisma.consumoTarjetaCorporativa.findFirstOrThrow({ where: { origenId: opId } });
    const [conResumen, sinResumen] = (await consumoDe(o1.id)).id === uno ? [p1.body, p2.body] : [p2.body, p1.body];
    const an1 = await x.http.post(`/api/pagos/ordenes/${conResumen.id}/anular`, { version: conResumen.version, motivo: 'Error' });
    expect([an1.status, an1.body.message]).toEqual([400, 'El consumo con tarjeta corporativa de esta orden ya está en un resumen pagado']);
    const an2 = await x.http.post(`/api/pagos/ordenes/${sinResumen.id}/anular`, { version: sinResumen.version, motivo: 'Error' });
    expect(an2.status).toBe(200);
    expect((await x.http.get(`/api/tesoreria/tarjetas-corporativas/${x.amex.id}/consumos`).query({ pendientes: 'true' })).body).toEqual([]);
    // Anular el resumen libera el consumo y revierte el débito
    const lista = (await x.http.get('/api/tesoreria/resumenes-tarjeta-corporativa')).body as { id: string; estado: string; tarjeta: string }[];
    expect(lista.map((l) => [l.estado, l.tarjeta])).toEqual([['PAGADO', 'Amex corporativa']]);
    const ar = await x.http.post(`/api/tesoreria/resumenes-tarjeta-corporativa/${r.body.id}/anular`, { motivo: 'Mal cargado' });
    expect(ar.status).toBe(201);
    expect(ar.body.estado).toBe('ANULADO');
    expect(await x.saldoBanco(x.ars.id)).toBe(0);
    expect((await x.http.get(`/api/tesoreria/tarjetas-corporativas/${x.amex.id}/consumos`).query({ pendientes: 'true' })).body.map((c: { id: string }) => c.id)).toEqual([uno]);
  });

  it('revisión: no cambia la cuenta del pasivo con consumos pendientes; los usuarios de sucursal no operan tarjetas corporativas', async () => {
    const t = await prepararTesoreria(app, prisma, ['tesoreria.ver', 'tesoreria.tarjetas']);
    const amex = (await t.http.post('/api/tesoreria/tarjetas-corporativas', { nombre: 'Amex', cuentaBancariaId: t.ars.id })).body as { id: string };
    const fc = await facturaPendiente(t.http, prisma, { proveedorId: t.proveedorId, neto: 15000 });
    const b = await t.http.post('/api/pagos/ordenes', { terceroId: t.proveedorId, fecha: '2026-11-10', imputaciones: [{ movimientoId: fc.movimientoId, importe: 18150 }] });
    const o = (await t.http.post(`/api/pagos/ordenes/${b.body.id}/confirmar`, { version: b.body.version })).body;
    expect((await t.http.post(`/api/pagos/ordenes/${o.id}/pagar`, { version: o.version, fechaPago: '2026-11-15', medios: [{ tipo: 'TARJETA_CORPORATIVA', monedaCodigo: 'ARS', importe: 18150, tarjetaCorporativaId: amex.id }] })).status).toBe(200);
    const otra = await t.cuenta('2.1.04.001');
    const cambio = await t.http.put(`/api/tesoreria/tarjetas-corporativas/${amex.id}`, { nombre: 'Amex', cuentaBancariaId: t.ars.id, cuentaContableId: otra });
    expect([cambio.status, cambio.body.message]).toEqual([400, 'La tarjeta tiene consumos pendientes: pague su resumen antes de cambiar la cuenta contable']);
    expect((await t.http.put(`/api/tesoreria/tarjetas-corporativas/${amex.id}`, { nombre: 'Amex Corp', cuentaBancariaId: t.ars.id })).status).toBe(200);
    const suc = await t.rosario.post('/api/tesoreria/tarjetas-corporativas', { nombre: 'Visa', cuentaBancariaId: t.ars.id });
    expect([suc.status, suc.body.message]).toEqual([403, 'Los usuarios de sucursal no operan tarjetas corporativas']);
    const [c] = (await t.http.get(`/api/tesoreria/tarjetas-corporativas/${amex.id}/consumos`).query({ pendientes: 'true' })).body as { id: string }[];
    const r = await t.rosario.post('/api/tesoreria/resumenes-tarjeta-corporativa', { tarjetaId: amex.id, fechaCierre: '2026-11-20', fechaPago: '2026-11-25', consumoIds: [c.id] });
    expect([r.status, r.body.message]).toEqual([403, 'Los usuarios de sucursal no operan tarjetas corporativas']);
  });

  it('dos resúmenes en paralelo con el mismo consumo: solo uno lo toma', async () => {
    const x = await escenario();
    const o = await x.op();
    await x.pagar(o, [{ tipo: 'TARJETA_CORPORATIVA', monedaCodigo: 'ARS', importe: 18150, tarjetaCorporativaId: x.amex.id }]);
    const [c] = (await x.http.get(`/api/tesoreria/tarjetas-corporativas/${x.amex.id}/consumos`).query({ pendientes: 'true' })).body as { id: string }[];
    const base = { tarjetaId: x.amex.id, fechaCierre: '2026-11-20', fechaPago: '2026-11-25', consumoIds: [c.id], cargos: 0, ivaCargos: 0 };
    const rs = await Promise.all([1, 2].map(() => x.http.post('/api/tesoreria/resumenes-tarjeta-corporativa', base)));
    expect(rs.map((r) => r.status).sort()).toEqual([201, 400]);
    expect(await x.saldoBanco(x.ars.id)).toBe(-18150);
  });

  /** E166: carrera determinística: con el consumo bloqueado, el primero en quedar en cola es el que gana. */
  const carreraOpResumen = async (primero: 'anular' | 'resumen') => {
    const x = await escenario();
    const o = await x.op();
    const p = await x.pagar(o, [{ tipo: 'TARJETA_CORPORATIVA', monedaCodigo: 'ARS', importe: 18150, tarjetaCorporativaId: x.amex.id }]);
    expect(p.status).toBe(200);
    const [c] = (await x.http.get(`/api/tesoreria/tarjetas-corporativas/${x.amex.id}/consumos`).query({ pendientes: 'true' })).body as { id: string }[];
    const anular = () => Promise.resolve(x.http.post(`/api/pagos/ordenes/${p.body.id}/anular`, { version: p.body.version, motivo: 'Error' }));
    const resumen = () => Promise.resolve(x.http.post('/api/tesoreria/resumenes-tarjeta-corporativa', { tarjetaId: x.amex.id, fechaCierre: '2026-11-20', fechaPago: '2026-11-25', consumoIds: [c.id], cargos: 0, ivaCargos: 0 }));
    let an: ReturnType<typeof anular> | undefined;
    let rs: ReturnType<typeof resumen> | undefined;
    const enCola = prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "ConsumoTarjetaCorporativa" WHERE id = ${c.id}::uuid FOR UPDATE`;
      const pid = await pidDe(tx);
      if (primero === 'anular') an = anular(); else rs = resumen();
      await esperarBloqueados(prisma, pid, 1, () => `La primera operación (${primero}) nunca esperó el bloqueo del consumo`);
      if (primero === 'anular') rs = resumen(); else an = anular();
      await esperarBloqueados(prisma, pid, 2, (n) => `Solo ${n} de las 2 operaciones esperan el bloqueo del consumo`);
    }, { timeout: 15000 });
    try {
      await enCola;
    } catch (e) {
      await Promise.allSettled([an, rs]);
      throw e;
    }
    const [ra, rr] = await Promise.all([an!, rs!]);
    return { x, c, p, ra, rr };
  };

  it('E166: la anulación de la OP llega primero al consumo: el resumen lo encuentra anulado', async () => {
    const { x, c, p, ra, rr } = await carreraOpResumen('anular');
    expect(ra.status).toBe(200);
    expect([rr.status, rr.body.message]).toEqual([400, 'Un consumo ya está en otro resumen o fue anulado']);
    const consumo = await prisma.consumoTarjetaCorporativa.findUniqueOrThrow({ where: { id: c.id } });
    expect([consumo.anulado, consumo.resumenId, (await prisma.ordenPago.findUniqueOrThrow({ where: { id: p.body.id } })).estado]).toEqual([true, null, 'ANULADA']);
    expect(await x.saldoBanco(x.ars.id)).toBe(0);
  });

  it('E166: el resumen llega primero al consumo: la anulación de la OP se rechaza', async () => {
    const { x, c, p, ra, rr } = await carreraOpResumen('resumen');
    expect(rr.status).toBe(201);
    expect([ra.status, ra.body.message]).toEqual([400, 'El consumo con tarjeta corporativa de esta orden ya está en un resumen pagado']);
    const consumo = await prisma.consumoTarjetaCorporativa.findUniqueOrThrow({ where: { id: c.id } });
    expect([consumo.anulado, consumo.resumenId, (await prisma.ordenPago.findUniqueOrThrow({ where: { id: p.body.id } })).estado]).toEqual([false, rr.body.id, 'PAGADA']);
    expect(await x.saldoBanco(x.ars.id)).toBe(-18150);
  });

  it('revisión E120: el medio de tarjeta corporativa no guarda la caja ni la cuenta que mande el cliente', async () => {
    const x = await escenario();
    const o = await x.op();
    const r = await x.pagar(o, [{ tipo: 'TARJETA_CORPORATIVA', monedaCodigo: 'ARS', importe: 18150, tarjetaCorporativaId: x.amex.id, cajaId: x.cajaCen.id, cuentaBancariaId: x.ars.id, chequeNumero: '777', chequeFechaPago: '2026-12-30' }]);
    expect(r.status).toBe(200);
    const m = await prisma.ordenPagoMedio.findFirstOrThrow({ where: { ordenPagoId: o.id } });
    expect([m.cajaId, m.cuentaBancariaId, m.chequeNumero, m.chequeFechaPago]).toEqual([null, null, null, null]);
    expect(await prisma.movimientoTesoreria.count({ where: { origenId: o.id } })).toBe(0);
  });

  it('revisión E120: modificar una tarjeta sin «activa» no la reactiva', async () => {
    const x = await escenario();
    const t = await x.http.post('/api/tesoreria/tarjetas', { nombre: 'Visa', tipo: 'CREDITO', cuentaBancariaId: x.ars.id, activa: false });
    expect(t.status).toBe(201);
    expect((await x.http.put(`/api/tesoreria/tarjetas/${t.body.id}`, { nombre: 'Visa 2', tipo: 'CREDITO', cuentaBancariaId: x.ars.id })).status).toBe(200);
    expect((await prisma.tarjeta.findUniqueOrThrow({ where: { id: t.body.id } })).activa).toBe(false);
    await prisma.tarjetaCorporativa.update({ where: { id: x.amex.id }, data: { activa: false } });
    expect((await x.http.put(`/api/tesoreria/tarjetas-corporativas/${x.amex.id}`, { nombre: 'Amex 2', cuentaBancariaId: x.ars.id })).status).toBe(200);
    expect((await prisma.tarjetaCorporativa.findUniqueOrThrow({ where: { id: x.amex.id } })).activa).toBe(false);
  });
  it('E151: la referencia de conciliación de una OP mixta es la del medio que movió el banco', async () => {
    const x = await escenario();
    const o = await x.op();
    const p = await x.pagar(o, [
      { tipo: 'TARJETA_CORPORATIVA', monedaCodigo: 'ARS', importe: 10000, tarjetaCorporativaId: x.amex.id, referencia: 'TC-777' },
      { tipo: 'TRANSFERENCIA', monedaCodigo: 'ARS', importe: 8150, cuentaBancariaId: x.ars.id, referencia: 'TRF-123' },
    ]);
    expect(p.status).toBe(200);
    const c = await x.http.post('/api/conciliacion/conciliaciones', { cuentaBancariaId: x.ars.id, desde: '2026-11-01', hasta: '2026-11-30', saldoFinal: 0 });
    expect(c.status).toBe(201);
    const det = (await x.http.get(`/api/conciliacion/conciliaciones/${c.body.id}`)).body as { movimientos: { origenTipo: string; referencia: string | null }[] };
    expect(det.movimientos.filter((m) => m.origenTipo === 'OP').map((m) => m.referencia)).toEqual(['TRF-123']);
  });
  it('E162: OP con cheque diferido y transferencia del mismo importe en la misma cuenta: la OP muestra la transferencia y el débito, el cheque', async () => {
    const x = await escenario();
    const echeq = (await x.http.post('/api/tesoreria/chequeras', { cuentaBancariaId: x.ars.id, tipo: 'ECHEQ' })).body as { id: string };
    const o = await x.op();
    const p = await x.pagar(o, [
      { tipo: 'CHEQUE', monedaCodigo: 'ARS', importe: 9075, chequeraId: echeq.id, chequeNumero: 'A-1', chequeFechaPago: '2026-12-15', referencia: 'A-CHQ' },
      { tipo: 'TRANSFERENCIA', monedaCodigo: 'ARS', importe: 9075, cuentaBancariaId: x.ars.id, referencia: 'TRF-9' },
    ]);
    expect(p.status).toBe(200);
    const cheque = await prisma.chequePropio.findFirstOrThrow({ where: { ordenPagoId: o.id } });
    expect((await x.http.post('/api/tesoreria/cheques-propios/debitar', { fecha: '2026-12-15', cheques: [cheque.id] })).status).toBe(200);
    const c = await x.http.post('/api/conciliacion/conciliaciones', { cuentaBancariaId: x.ars.id, desde: '2026-11-01', hasta: '2026-12-31', saldoFinal: 0 });
    expect(c.status).toBe(201);
    const movs = ((await x.http.get(`/api/conciliacion/conciliaciones/${c.body.id}`)).body as { movimientos: { origenTipo: string; referencia: string | null }[] }).movimientos;
    expect(movs.map((m) => [m.origenTipo, m.referencia]).sort()).toEqual([['DEBITO_CHEQUE', 'A-1'], ['OP', 'TRF-9']]);
  });

  it('E151: dos transferencias del mismo importe a la misma cuenta muestran cada una su referencia', async () => {
    const x = await escenario();
    const o = await x.op();
    const p = await x.pagar(o, [
      { tipo: 'TRANSFERENCIA', monedaCodigo: 'ARS', importe: 9075, cuentaBancariaId: x.ars.id, referencia: 'TRF-A' },
      { tipo: 'TRANSFERENCIA', monedaCodigo: 'ARS', importe: 9075, cuentaBancariaId: x.ars.id, referencia: 'TRF-B' },
    ]);
    expect(p.status).toBe(200);
    const c = await x.http.post('/api/conciliacion/conciliaciones', { cuentaBancariaId: x.ars.id, desde: '2026-11-01', hasta: '2026-11-30', saldoFinal: 0 });
    const det = (await x.http.get(`/api/conciliacion/conciliaciones/${c.body.id}`)).body as { movimientos: { origenTipo: string; referencia: string | null }[] };
    expect(det.movimientos.filter((m) => m.origenTipo === 'OP').map((m) => m.referencia).sort()).toEqual(['TRF-A', 'TRF-B']);
  });
});
