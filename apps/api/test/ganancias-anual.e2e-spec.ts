import { INestApplication } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { crearEjercicio } from '../src/contabilidad/periodos/ejercicios';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase } from './helpers';
import { TABLA_PRUEBA } from './helpers-ganancias';
import { prepararSueldos } from './helpers-sueldos';
import { enEspera, esperarBloqueados, pidDe } from './helpers-bloqueos';

const D = (x: Prisma.Decimal.Value) => new Prisma.Decimal(x);
interface Fila { empleadoId: string; impuesto: string; retenido: string; pagosACuenta: string; saldo: string }

describe('ganancias: liquidación anual', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterEach(() => jest.setSystemTime(new Date('2026-11-06T15:00:00Z')));
  afterAll(async () => app.close());

  /** Empresa agente con tablas 2025 y un empleado con mensuales de noviembre y diciembre de 2025 cerradas. */
  const escenario = async (extra = 0) => {
    const s = await prepararSueldos(app, prisma);
    await prisma.empresa.update({ where: { id: s.empresaId }, data: { agenteRetencionGanancias: true } });
    // Ejercicio contable 2025 abierto (los asientos de sueldos de 2025 lo necesitan)
    await prisma.$transaction((tx) => crearEjercicio(tx, s.empresaId, new Date('2025-01-01T00:00:00Z'), 0));
    await s.escala('Vendedor B', '2025-11', 30000000);
    for (const sem of [1, 2]) for (const anio of [2025, 2026]) expect((await s.http.put(`/api/sueldos/ganancias/tablas/${anio}/${sem}`, TABLA_PRUEBA)).status).toBe(200);
    const e = await s.empleado();
    const otros = [];
    for (let i = 0; i < extra; i++) otros.push(await s.empleado());
    const crear = async (tipo: string, anio: number, mes: number) => {
      const r = await s.http.post('/api/sueldos/liquidaciones', { tipo, anio, mes, fechaPago: `${anio}-${String(mes).padStart(2, '0')}-28` });
      if (r.status !== 201) throw new Error(JSON.stringify(r.body));
      return r.body as { id: string };
    };
    const cerrar = async (id: string) => { const r = await s.http.post(`/api/sueldos/liquidaciones/${id}/cerrar`); if (r.status !== 201) throw new Error(JSON.stringify(r.body)); };
    for (const mes of [11, 12]) await cerrar((await crear('MENSUAL', 2025, mes)).id);
    const calcular = () => s.http.post('/api/sueldos/ganancias/anual/2025/calcular');
    return { ...s, e, otros, crear, cerrar, calcular };
  };

  it('año no terminado', async () => {
    const s = await prepararSueldos(app, prisma);
    const r = await s.http.post('/api/sueldos/ganancias/anual/2026/calcular');
    expect([r.status, r.body.message]).toEqual([400, 'Solo se liquida un año terminado']);
  });

  it('calcula la anual del año anterior', async () => {
    const x = await escenario();
    const r = await x.calcular();
    expect(r.status).toBe(201);
    const filas = r.body.empleados as Fila[];
    expect(filas.map((f) => f.empleadoId)).toEqual([x.e.id]);
    const ret = await prisma.reciboSueldoRenglon.findMany({ where: { codigo: '560', recibo: { empleadoId: x.e.id } } });
    const retenido = ret.reduce((t, y) => t.plus(y.importe), D(0));
    expect(retenido.gt(0)).toBe(true);
    const [f] = filas;
    expect(f.retenido).toBe(retenido.toFixed(2));
    expect(f.saldo).toBe(D(f.impuesto).minus(f.retenido).minus(f.pagosACuenta).toFixed(2));
    expect(r.body.estado).toBe('BORRADOR');
  });

  it('quedan afuera los egresados del año y los de enero a marzo siguientes', async () => {
    const x = await escenario();
    const otro = await x.empleado();
    const tercero = await x.empleado();
    await x.cerrar((await x.crear('MENSUAL', 2025, 10)).id).catch(() => undefined);
    const f1 = (await x.http.post('/api/sueldos/egresos', { empleadoId: otro.id, causa: 'RENUNCIA', fechaEgreso: '2025-12-30', preavisoOtorgado: true, fechaPago: '2025-12-30' })).body as { id: string };
    await x.cerrar(f1.id);
    await x.http.post('/api/sueldos/egresos', { empleadoId: tercero.id, causa: 'RENUNCIA', fechaEgreso: '2026-02-15', preavisoOtorgado: true, fechaPago: '2026-02-20' });
    const filas = (await x.calcular()).body.empleados as Fila[];
    expect(filas.map((f) => f.empleadoId)).toEqual([x.e.id]);
  });

  it('egreso de marzo con la final en abril entra en la anual', async () => {
    const x = await escenario(2);
    const [conDistracto, abril] = x.otros;
    jest.setSystemTime(new Date('2026-02-20T15:00:00Z'));
    const f1 = (await x.http.post('/api/sueldos/egresos', { empleadoId: conDistracto.id, causa: 'RENUNCIA', fechaEgreso: '2026-02-15', preavisoOtorgado: true, fechaPago: '2026-02-20' })).body as { id: string };
    await x.cerrar(f1.id);
    jest.setSystemTime(new Date('2026-04-05T15:00:00Z'));
    expect((await x.http.post('/api/sueldos/egresos', { empleadoId: abril.id, causa: 'RENUNCIA', fechaEgreso: '2026-03-20', preavisoOtorgado: true, fechaPago: '2026-04-05' })).status).toBe(201);
    jest.setSystemTime(new Date('2026-11-06T15:00:00Z'));
    const filas = (await x.calcular()).body.empleados as (Fila & { distracto: boolean })[];
    expect(filas.filter((f) => !f.distracto).map((f) => f.empleadoId).sort()).toEqual([x.e.id, abril.id].sort());
    expect(filas.filter((f) => f.distracto).map((f) => f.empleadoId)).toEqual([conDistracto.id]);
  });

  it('final de abril cerrada: aviso en la anual', async () => {
    const x = await escenario(1);
    const [abril] = x.otros;
    // Saldo distinto de cero (sin saldo no hay nada que avisar)
    await x.http.put(`/api/sueldos/ganancias/acumulado/${abril.id}/2025`, { bruta: 0, aportes: 0, retenido: 500000 });
    jest.setSystemTime(new Date('2026-04-05T15:00:00Z'));
    const f = (await x.http.post('/api/sueldos/egresos', { empleadoId: abril.id, causa: 'RENUNCIA', fechaEgreso: '2026-03-20', preavisoOtorgado: true, fechaPago: '2026-04-05' })).body as { id: string };
    await x.cerrar(f.id);
    jest.setSystemTime(new Date('2026-11-06T15:00:00Z'));
    const filas = (await x.calcular()).body.empleados as (Fila & { aviso: string | null })[];
    expect(filas.find((y) => y.empleadoId === abril.id)!.aviso).toBe('Su final ya está cerrada: el saldo se retiene o devuelve fuera del sistema');
    expect(filas.find((y) => y.empleadoId === x.e.id)!.aviso).toBeNull();
  });

  it('final cerrada antes que la anual con pago posterior: aviso', async () => {
    const x = await escenario(1);
    const [otro] = x.otros;
    await x.http.put(`/api/sueldos/ganancias/acumulado/${otro.id}/2025`, { bruta: 0, aportes: 0, retenido: 500000 });
    await x.calcular();
    // La final se cierra hoy (6/11) con pago el 20/11; la anual se cierra después, pero antes del pago
    const f = (await x.http.post('/api/sueldos/egresos', { empleadoId: otro.id, causa: 'RENUNCIA', fechaEgreso: '2026-11-05', preavisoOtorgado: true, fechaPago: '2026-11-20' })).body as { id: string };
    await x.cerrar(f.id);
    const r = await x.http.post('/api/sueldos/ganancias/anual/2025/cerrar');
    expect(r.status).toBe(201);
    const fila = (r.body.empleados as (Fila & { aviso: string | null })[]).find((y) => y.empleadoId === otro.id)!;
    expect(fila.aviso).toBe('Su final ya está cerrada: el saldo se retiene o devuelve fuera del sistema');
  });

  it('E172: el ajuste ya aplicado en una mensual no avisa por la final cerrada después', async () => {
    const x = await escenario(1);
    const [otro] = x.otros;
    await x.http.put(`/api/sueldos/ganancias/acumulado/${otro.id}/2025`, { bruta: 0, aportes: 0, retenido: 500000 });
    await x.calcular();
    expect((await x.http.post('/api/sueldos/ganancias/anual/2025/cerrar')).status).toBe(201);
    await x.cerrar((await x.crear('MENSUAL', 2026, 11)).id);
    expect(await prisma.reciboSueldoRenglon.count({ where: { anioAjusteGanancias: 2025, recibo: { empleadoId: otro.id } } })).toBe(1);
    const f = (await x.http.post('/api/sueldos/egresos', { empleadoId: otro.id, causa: 'RENUNCIA', fechaEgreso: '2026-12-05', preavisoOtorgado: true, fechaPago: '2026-12-10' })).body as { id: string };
    await x.cerrar(f.id);
    const fila = ((await x.http.get('/api/sueldos/ganancias/anual/2025')).body.empleados as (Fila & { aviso: string | null })[]).find((y) => y.empleadoId === otro.id)!;
    expect(fila.aviso).toBeNull();
    // Revisión E172: aplicado solo en parte (p. ej. por el tope de la retención), la final cerrada sin el resto sí avisa
    const r = await prisma.reciboSueldoRenglon.findFirstOrThrow({ where: { anioAjusteGanancias: 2025, recibo: { empleadoId: otro.id } } });
    await prisma.reciboSueldoRenglon.update({ where: { id: r.id }, data: { importe: D(r.importe).div(2).toDecimalPlaces(2) } });
    const parcial = ((await x.http.get('/api/sueldos/ganancias/anual/2025')).body.empleados as (Fila & { aviso: string | null })[]).find((y) => y.empleadoId === otro.id)!;
    expect(parcial.aviso).toBe('Su final ya está cerrada: el saldo se retiene o devuelve fuera del sistema');
  });

  it('E172: una final cerrada dos años después, sin el ajuste, también avisa', async () => {
    const x = await escenario(1);
    const [otro] = x.otros;
    await x.http.put(`/api/sueldos/ganancias/acumulado/${otro.id}/2025`, { bruta: 0, aportes: 0, retenido: 500000 });
    await x.calcular();
    expect((await x.http.post('/api/sueldos/ganancias/anual/2025/cerrar')).status).toBe(201);
    expect((await x.http.put('/api/sueldos/ganancias/tablas/2027/1', TABLA_PRUEBA)).status).toBe(200);
    await prisma.$transaction((tx) => crearEjercicio(tx, x.empresaId, new Date('2027-01-01T00:00:00Z'), 2));
    const f = (await x.http.post('/api/sueldos/egresos', { empleadoId: otro.id, causa: 'RENUNCIA', fechaEgreso: '2027-01-05', preavisoOtorgado: true, fechaPago: '2027-01-10' })).body as { id: string };
    await x.cerrar(f.id);
    await prisma.reciboSueldoRenglon.deleteMany({ where: { anioAjusteGanancias: 2025, recibo: { liquidacionId: f.id } } });
    const fila = ((await x.http.get('/api/sueldos/ganancias/anual/2025')).body.empleados as (Fila & { aviso: string | null })[]).find((y) => y.empleadoId === otro.id)!;
    expect(fila.aviso).toBe('Su final ya está cerrada: el saldo se retiene o devuelve fuera del sistema');
  });

  it('E160: el distracto con saldo y final cerrada no lleva aviso', async () => {
    const x = await escenario(1);
    const [conDistracto] = x.otros;
    await x.http.put(`/api/sueldos/ganancias/acumulado/${conDistracto.id}/2025`, { bruta: 0, aportes: 0, retenido: 500000 });
    jest.setSystemTime(new Date('2026-02-20T15:00:00Z'));
    const f = (await x.http.post('/api/sueldos/egresos', { empleadoId: conDistracto.id, causa: 'RENUNCIA', fechaEgreso: '2026-02-15', preavisoOtorgado: true, fechaPago: '2026-02-20' })).body as { id: string };
    await x.cerrar(f.id);
    // Aunque su final no lleve el renglón del ajuste de 2025 (la anual del distracto se liquidó en la final)
    await prisma.reciboSueldoRenglon.deleteMany({ where: { anioAjusteGanancias: 2025, recibo: { liquidacionId: f.id } } });
    jest.setSystemTime(new Date('2026-11-06T15:00:00Z'));
    const filas = (await x.calcular()).body.empleados as (Fila & { aviso: string | null; distracto: boolean })[];
    const fila = filas.find((y) => y.empleadoId === conDistracto.id)!;
    expect(fila.distracto).toBe(true);
    expect(fila.saldo).not.toBe('0.00');
    expect(fila.aviso).toBeNull();
  });

  it('E160: reabrir y volver a cerrar la anual con la final de abril cerrada', async () => {
    const x = await escenario(1);
    const [abril] = x.otros;
    await x.http.put(`/api/sueldos/ganancias/acumulado/${abril.id}/2025`, { bruta: 0, aportes: 0, retenido: 500000 });
    jest.setSystemTime(new Date('2026-04-05T15:00:00Z'));
    const f = (await x.http.post('/api/sueldos/egresos', { empleadoId: abril.id, causa: 'RENUNCIA', fechaEgreso: '2026-03-20', preavisoOtorgado: true, fechaPago: '2026-04-05' })).body as { id: string };
    await x.cerrar(f.id);
    jest.setSystemTime(new Date('2026-11-06T15:00:00Z'));
    await x.calcular();
    const aviso = 'Su final ya está cerrada: el saldo se retiene o devuelve fuera del sistema';
    const primera = await x.http.post('/api/sueldos/ganancias/anual/2025/cerrar');
    expect(primera.status).toBe(201);
    const filaDe = (b: { empleados: (Fila & { aviso: string | null })[] }) => b.empleados.find((y) => y.empleadoId === abril.id)!;
    const antes = filaDe(primera.body);
    expect(antes.aviso).toBe(aviso);
    const reabierta = await x.http.post('/api/sueldos/ganancias/anual/2025/reabrir');
    expect([reabierta.status, reabierta.body.estado]).toEqual([201, 'BORRADOR']);
    const segunda = await x.http.post('/api/sueldos/ganancias/anual/2025/cerrar');
    expect([segunda.status, segunda.body.estado]).toEqual([201, 'CERRADA']);
    const despues = filaDe(segunda.body);
    expect([despues.aviso, despues.saldo, despues.impuesto]).toEqual([aviso, antes.saldo, antes.impuesto]);
    // La final de abril no recibió renglones del ajuste de 2025
    expect(await prisma.reciboSueldoRenglon.count({ where: { anioAjusteGanancias: 2025, recibo: { liquidacionId: f.id } } })).toBe(0);
  });

  it('cerrar desde el 1/4', async () => {
    const x = await escenario();
    await x.calcular();
    jest.setSystemTime(new Date('2026-02-10T15:00:00Z'));
    const antes = await x.http.post('/api/sueldos/ganancias/anual/2025/cerrar');
    expect([antes.status, antes.body.message]).toEqual([400, 'La liquidación anual se cierra desde el 1/4/2026, cuando ya se conocen los egresos de enero a marzo (que van en el distracto)']);
    jest.setSystemTime(new Date('2026-11-06T15:00:00Z'));
    const r = await x.http.post('/api/sueldos/ganancias/anual/2025/cerrar');
    expect([r.status, r.body.estado]).toEqual([201, 'CERRADA']);
    expect((await x.calcular()).status).toBe(400);
  });

  it('cerrar recalcula la anual con los datos al día', async () => {
    const x = await escenario();
    const calculada = ((await x.calcular()).body.empleados as Fila[])[0];
    // Datos que cambian después de la vista previa: el cierre no congela lo viejo
    await prisma.liquidacionAnualGananciasEmpleado.updateMany({ where: { empleadoId: x.e.id }, data: { saldo: 12345 } });
    const r = await x.http.post('/api/sueldos/ganancias/anual/2025/cerrar');
    expect((r.body.empleados as Fila[])[0].saldo).toBe(calculada.saldo);
  });

  /** E165: con el bloqueo tomado, los dos «Calcular» quedan esperando y corren uno detrás del otro, sin depender del intercalado. */
  const dosCalcularEnCola = async (x: Awaited<ReturnType<typeof escenario>>, bloqueo: (tx: Prisma.TransactionClient) => Promise<unknown>) => {
    let rs: Promise<{ status: number }[]> | undefined;
    try {
      await prisma.$transaction(async (tx) => {
        await bloqueo(tx);
        rs = enEspera(Promise.all([enEspera(x.calcular()), enEspera(x.calcular())]));
        await esperarBloqueados(prisma, await pidDe(tx), 2, (n) => `Solo ${n} de los 2 «Calcular» esperan el bloqueo de la anual`);
      }, { timeout: 15000 });
    } catch (e) {
      // E166: si la espera falla, los pedidos terminan antes de seguir con la próxima prueba
      await Promise.allSettled([rs]);
      throw e;
    }
    return rs!;
  };

  it('calcular simultáneo no da error', async () => {
    const x = await escenario();
    const rs = await dosCalcularEnCola(x, (tx) => tx.$queryRaw`SELECT id FROM "ConfiguracionSueldos" WHERE "empresaId" = ${x.empresaId}::uuid FOR UPDATE`);
    expect(rs.map((r) => r.status)).toEqual([201, 201]);
    expect(await prisma.liquidacionAnualGanancias.count({ where: { empresaId: x.empresaId, anio: 2025 } })).toBe(1);
  });

  it('calcular simultáneo sin configuración de sueldos', async () => {
    const x = await escenario();
    await prisma.configuracionSueldos.deleteMany({ where: { empresaId: x.empresaId } });
    const rs = await dosCalcularEnCola(x, (tx) => tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${`ganancias-anual:${x.empresaId}`}))::text`);
    expect(rs.map((r) => r.status)).toEqual([201, 201]);
    expect(await prisma.liquidacionAnualGanancias.count({ where: { empresaId: x.empresaId, anio: 2025 } })).toBe(1);
  });

  it('pasar a descuento por API lo desmarca exento', async () => {
    const s = await prepararSueldos(app, prisma);
    const base = { codigo: '900', nombre: 'Viático', clase: 'NO_REMUNERATIVO', tipo: 'FIJO', parametros: { importe: 100 }, orden: 900 };
    const c = await s.http.post('/api/sueldos/conceptos', { ...base, exentoGanancias: true, rubroExentoGanancias: 'CURSOS_SEMINARIOS' });
    const r = await s.http.put(`/api/sueldos/conceptos/${c.body.id}`, { ...base, clase: 'DESCUENTO', destino: 'OTRO', rubroExentoGanancias: 'CURSOS_SEMINARIOS' });
    expect([r.status, r.body.exentoGanancias, r.body.rubroExentoGanancias]).toEqual([200, false, null]);
  });

  it('reabrir', async () => {
    const x = await escenario();
    await x.calcular();
    await x.http.post('/api/sueldos/ganancias/anual/2025/cerrar');
    const r = await x.http.post('/api/sueldos/ganancias/anual/2025/reabrir');
    expect([r.status, r.body.estado]).toEqual([201, 'BORRADOR']);
  });

  it('rubro exento obligatorio', async () => {
    const s = await prepararSueldos(app, prisma);
    const base = { codigo: '900', nombre: 'Viático', clase: 'NO_REMUNERATIVO', tipo: 'FIJO', parametros: { importe: 100 }, orden: 900, exentoGanancias: true };
    const sin = await s.http.post('/api/sueldos/conceptos', base);
    expect([sin.status, sin.body.message]).toEqual([400, 'Elija el rubro exento de Ganancias']);
    const con = await s.http.post('/api/sueldos/conceptos', { ...base, rubroExentoGanancias: 'CURSOS_SEMINARIOS' });
    expect([con.status, con.body.rubroExentoGanancias]).toEqual([201, 'CURSOS_SEMINARIOS']);
  });

  it('editar sin exentoGanancias conserva el rubro', async () => {
    const s = await prepararSueldos(app, prisma);
    const base = { codigo: '900', nombre: 'Viático', clase: 'NO_REMUNERATIVO', tipo: 'FIJO', parametros: { importe: 100 }, orden: 900 };
    const c = await s.http.post('/api/sueldos/conceptos', { ...base, exentoGanancias: true, rubroExentoGanancias: 'CURSOS_SEMINARIOS' });
    const r = await s.http.put(`/api/sueldos/conceptos/${c.body.id}`, { ...base, nombre: 'Viático 2' });
    expect([r.status, r.body.exentoGanancias, r.body.rubroExentoGanancias]).toEqual([200, true, 'CURSOS_SEMINARIOS']);
  });

  it('concepto 561 en la precarga', async () => {
    const s = await prepararSueldos(app, prisma);
    const c = await prisma.concepto.findFirstOrThrow({ where: { empresaId: s.empresaId, codigo: '561' } });
    const cuenta = await prisma.cuentaContable.findUniqueOrThrow({ where: { id: c.cuentaContableId! } });
    expect([c.tipo, c.clase, c.codigoArca, cuenta.codigo]).toEqual(['GANANCIAS_AJUSTE', 'DESCUENTO', '810008', '2.1.02.002']);
  });
});
