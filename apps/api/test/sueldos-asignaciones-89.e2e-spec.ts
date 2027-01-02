import { readFileSync } from 'fs';
import { join } from 'path';
import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { CAMPOS_F931 } from '../src/sueldos/f931-diseno';
import { crearApp, limpiarBase } from './helpers';
import { prepararSueldos } from './helpers-sueldos';

type Vep = { lineas: { impuesto: string; importe: string }[]; total: string; pagado: string; pendiente: string; saldoAFavor: string };
type Renglon = { codigo: string; importe: string; embargoId: string | null };
type Liq = { recibos: { neto: string; totalNoRemunerativo: string; renglones: Renglon[] }[] };

function campo(linea: string, nombre: string): string {
  let pos = 0;
  for (const c of CAMPOS_F931) { if (c.nombre === nombre) return linea.slice(pos, pos + c.largo); pos += c.largo; }
  throw new Error(`campo ${nombre}`);
}

// Sin asignaciones (E87): 301 163655.10, 351 209153.03, 302 35068.95, 352 70137.90, 312 30724.13, 028 1000.00
describe('sueldos: asignaciones familiares pagadas por el empleador (E89)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  const escenario = async (asignacion: number) => {
    const s = await prepararSueldos(app, prisma);
    await s.escala('Vendedor B', '2026-11', 1000000);
    const e = await s.empleado();
    const c = await s.http.post('/api/sueldos/conceptos', { codigo: '700', nombre: 'Asignación por hijo', clase: 'NO_REMUNERATIVO', tipo: 'FIJO', parametros: { importe: asignacion }, orden: 700, exentoGanancias: true, rubroExentoGanancias: 'ASIGNACIONES_FAMILIARES' });
    if (c.status !== 201) throw new Error(JSON.stringify(c.body));
    const l = (await s.http.post('/api/sueldos/liquidaciones', { tipo: 'MENSUAL', anio: 2026, mes: 11, fechaPago: '2026-11-30' })).body as { id: string };
    await s.http.put(`/api/sueldos/liquidaciones/${l.id}/novedades`, { empleadoId: e.id, novedades: [{ tipo: 'HORAS_EXTRA_50', cantidad: 4 }] });
    const ver = async () => (await s.http.get(`/api/sueldos/liquidaciones/${l.id}`)).body as Liq;
    const cerrar = async () => { const r = await s.http.post(`/api/sueldos/liquidaciones/${l.id}/cerrar`); if (r.status !== 201) throw new Error(JSON.stringify(r.body)); };
    const vep = async () => (await s.http.get('/api/sueldos/vep-f931?anio=2026&mes=11')).body as Vep;
    return { ...s, e, l, ver, cerrar, vep, conceptoId: c.body.id as string };
  };

  it('no son base de aportes; compensan contribuciones SS en el VEP, el asiento y las cargas sociales', async () => {
    const x = await escenario(50000);
    const v = await x.ver();
    // La obra social (base remunerativo + no remunerativo) no toma la asignación: mismos aportes que sin ella
    expect(v.recibos[0].renglones.find((r) => r.codigo === '520')!.importe).toBe('35068.95');
    await x.cerrar();
    const vep = await x.vep();
    expect(vep.lineas.map((l) => [l.impuesto, l.importe])).toEqual([['301', '163655.10'], ['351', '159153.03'], ['302', '35068.95'], ['352', '70137.90'], ['312', '30724.13'], ['028', '1000.00']]);
    expect(vep).toMatchObject({ total: '459739.11', pendiente: '459739.11', saldoAFavor: '0.00' });
    const cs = ((await x.http.get('/api/sueldos/cargas-sociales?anio=2026&mes=11')).body as { codigo: string; pendiente: string; detalle?: Record<string, string> }[]).find((f) => f.codigo === '2.1.03.002')!;
    expect(cs.detalle!.asignaciones).toBe('50000.00');
    // El asiento debita Cargas sociales a pagar por la asignación, no la manda a gasto
    const liq = await prisma.liquidacion.findFirstOrThrow({ where: { id: x.l.id } });
    const cuentaCs = await prisma.cuentaContable.findFirstOrThrow({ where: { codigo: '2.1.03.002' } });
    const neto = await prisma.asientoRenglon.aggregate({ where: { asientoId: liq.asientoId!, cuentaContableId: cuentaCs.id }, _sum: { debe: true, haber: true } });
    expect(neto._sum.haber!.minus(neto._sum.debe!).toFixed(2)).toBe('459739.11');
    expect(cs.pendiente).toBe('459739.11');
  });

  it('si superan las contribuciones SS compensan aportes SS, y lo que sobra es saldo a favor', async () => {
    const x = await escenario(250000);
    await x.cerrar();
    expect((await x.vep()).lineas.map((l) => [l.impuesto, l.importe])).toEqual([['301', '122808.13'], ['302', '35068.95'], ['352', '70137.90'], ['312', '30724.13'], ['028', '1000.00']]);
    expect(await x.vep()).toMatchObject({ saldoAFavor: '0.00' });
    await limpiarBase(prisma);
    const y = await escenario(500000);
    await y.cerrar();
    const v = await y.vep();
    expect(v.lineas.map((l) => l.impuesto)).toEqual(['302', '352', '312', '028']);
    expect(v).toMatchObject({ total: '136930.98', pendiente: '136930.98', saldoAFavor: '127191.87' });
    // Las cargas sociales a pagar muestran lo que se debe a ARCA (el saldo a favor se reclama aparte)
    const cs = ((await y.http.get('/api/sueldos/cargas-sociales?anio=2026&mes=11')).body as { codigo: string; pendiente: string; detalle?: Record<string, string> }[]).find((f) => f.codigo === '2.1.03.002')!;
    expect([cs.pendiente, cs.detalle!.saldoAFavor]).toEqual(['136930.98', '127191.87']);
  });

  it('F.931: campo de asignaciones pagadas, fuera del no remunerativo y de la remuneración total', async () => {
    const x = await escenario(50000);
    await x.cerrar();
    const r = await x.http.get('/api/sueldos/f931?anio=2026&mes=11').buffer(true).parse((res, cb) => { const p: Buffer[] = []; res.on('data', (c: Buffer) => p.push(c)); res.on('end', () => cb(null, Buffer.concat(p))); });
    const linea = (r.body as Buffer).toString('latin1').split('\r\n')[0];
    expect(campo(linea, 'Asignaciones familiares pagadas')).toBe(' 50000,00');
    expect(campo(linea, 'Remuneración total')).toBe('  1168965,00');
    expect(campo(linea, 'Conceptos no remunerativos')).toBe('        0,00');
  });

  it('E173: cambiar el rubro del concepto después del cierre no cambia las asignaciones del mes cerrado', async () => {
    const x = await escenario(50000);
    await x.cerrar();
    const r = await x.http.put(`/api/sueldos/conceptos/${x.conceptoId}`, { codigo: '700', nombre: 'Asignación por hijo', clase: 'NO_REMUNERATIVO', tipo: 'FIJO', activo: true, parametros: { importe: 50000 }, orden: 700, exentoGanancias: true, rubroExentoGanancias: 'INDUMENTARIA' });
    expect(r.status).toBe(200);
    const f931 = await x.http.get('/api/sueldos/f931?anio=2026&mes=11').buffer(true).parse((res, cb) => { const p: Buffer[] = []; res.on('data', (c: Buffer) => p.push(c)); res.on('end', () => cb(null, Buffer.concat(p))); });
    const linea = (f931.body as Buffer).toString('latin1').split('\r\n')[0];
    expect([campo(linea, 'Asignaciones familiares pagadas'), campo(linea, 'Conceptos no remunerativos')]).toEqual([' 50000,00', '        0,00']);
    const cs = ((await x.http.get('/api/sueldos/cargas-sociales?anio=2026&mes=11')).body as { codigo: string; detalle?: Record<string, string> }[]).find((f) => f.codigo === '2.1.03.002')!;
    expect(cs.detalle!.asignaciones).toBe('50000.00');
  });

  it('E173: la migración copia las marcas de Ganancias en los recibos cerrados antes de la E172', async () => {
    const x = await escenario(50000);
    await x.cerrar();
    await prisma.reciboSueldoRenglon.updateMany({ where: { recibo: { liquidacionId: x.l.id } }, data: { exentoGanancias: null, rubroExentoGanancias: null, noHabitualGanancias: null } });
    const sql = readFileSync(join(__dirname, '../prisma/migrations/20270318090000_recibo_renglon_marcas_cerrados/migration.sql'), 'utf8');
    await prisma.$executeRawUnsafe(sql);
    const rs = await prisma.reciboSueldoRenglon.findMany({ where: { recibo: { liquidacionId: x.l.id } } });
    const asig = rs.find((y) => y.conceptoId === x.conceptoId)!;
    expect([asig.exentoGanancias, asig.rubroExentoGanancias, asig.noHabitualGanancias]).toEqual([true, 'ASIGNACIONES_FAMILIARES', false]);
    // Los renglones sin concepto (SAC, final, anticipo) no se tocan
    expect(rs.filter((y) => !y.conceptoId).every((y) => y.exentoGanancias === null)).toBe(true);
    // E174: una liquidación en borrador queda sin marcas
    expect((await x.http.post(`/api/sueldos/liquidaciones/${x.l.id}/reabrir`)).status).toBe(201);
    await prisma.reciboSueldoRenglon.updateMany({ where: { recibo: { liquidacionId: x.l.id } }, data: { exentoGanancias: null, rubroExentoGanancias: null, noHabitualGanancias: null } });
    await prisma.$executeRawUnsafe(sql);
    expect(await prisma.reciboSueldoRenglon.count({ where: { recibo: { liquidacionId: x.l.id }, exentoGanancias: { not: null } } })).toBe(0);
  });

  it('E174: reabrir la liquidación borra las marcas de Ganancias copiadas al cerrar', async () => {
    const x = await escenario(50000);
    await x.cerrar();
    expect(await prisma.reciboSueldoRenglon.count({ where: { recibo: { liquidacionId: x.l.id }, exentoGanancias: { not: null } } })).toBeGreaterThan(0);
    expect((await x.http.post(`/api/sueldos/liquidaciones/${x.l.id}/reabrir`)).status).toBe(201);
    const rs = await prisma.reciboSueldoRenglon.findMany({ where: { recibo: { liquidacionId: x.l.id } } });
    expect(rs.filter((y) => y.exentoGanancias !== null || y.rubroExentoGanancias !== null || y.noHabitualGanancias !== null)).toEqual([]);
  });

  it('no se embargan', async () => {
    const x = await escenario(300000);
    const cuenta = (await x.http.post('/api/plan-cuentas', { codigo: '2.1.03.090', nombre: 'Embargos', padreId: await x.cuenta('2.1.03'), imputable: true })).body.id as string;
    await x.http.post('/api/sueldos/conceptos', { codigo: '830', nombre: 'Embargo', clase: 'DESCUENTO', tipo: 'EMBARGO', parametros: {}, orden: 830, cuentaContableId: cuenta });
    await x.http.post(`/api/sueldos/empleados/${x.e.id}/embargos`, { tipo: 'ALIMENTOS', juzgado: 'J', expediente: '1/2026', fechaOficio: '2026-10-01', desde: '2026-11', porcentaje: 10 });
    const v = (await x.ver()).recibos[0];
    const emb = v.renglones.find((r) => r.embargoId)!;
    const neto = Number(v.neto) + Number(emb.importe);
    expect(emb.importe).toBe((Math.round((neto - 300000) * 10) / 100).toFixed(2));
  });

  it('si la asignación supera todo lo acreditado a cargas sociales, el devengado sigue siendo lo que se debe a ARCA', async () => {
    const x = await escenario(1000000);
    await x.cerrar();
    const cs = ((await x.http.get('/api/sueldos/cargas-sociales?anio=2026&mes=11')).body as { codigo: string; devengado: string; pendiente: string }[]).find((f) => f.codigo === '2.1.03.002')!;
    expect([cs.devengado, cs.pendiente]).toEqual(['136930.98', '136930.98']);
  });

  it('un embargo de cuota fija no toma la asignación aunque otros descuentos achiquen el neto', async () => {
    const x = await escenario(300000);
    const cuenta = (await x.http.post('/api/plan-cuentas', { codigo: '2.1.03.090', nombre: 'Embargos', padreId: await x.cuenta('2.1.03'), imputable: true })).body.id as string;
    await x.http.post('/api/sueldos/conceptos', { codigo: '830', nombre: 'Embargo', clase: 'DESCUENTO', tipo: 'EMBARGO', parametros: {}, orden: 830, cuentaContableId: cuenta });
    const d = await x.http.post('/api/sueldos/conceptos', { codigo: '840', nombre: 'Anticipo', clase: 'DESCUENTO', tipo: 'FIJO', parametros: { importe: 900000 }, orden: 840 });
    if (d.status !== 201) throw new Error(JSON.stringify(d.body));
    await x.http.post(`/api/sueldos/empleados/${x.e.id}/embargos`, { tipo: 'ALIMENTOS', juzgado: 'J', expediente: '1/2026', fechaOficio: '2026-10-01', desde: '2026-11', importeMensual: 5000000 });
    const v = (await x.ver()).recibos[0];
    expect(v.renglones.some((r) => r.embargoId)).toBe(true);
    expect(v.neto).toBe('300000.00');
  });

  it('el rubro asignaciones exige un concepto no remunerativo', async () => {
    const s = await prepararSueldos(app, prisma);
    const r = await s.http.post('/api/sueldos/conceptos', { codigo: '701', nombre: 'Asig', clase: 'REMUNERATIVO', tipo: 'FIJO', parametros: { importe: 1 }, orden: 701, exentoGanancias: true, rubroExentoGanancias: 'ASIGNACIONES_FAMILIARES' });
    expect(r.body.message).toBe('Las asignaciones familiares deben ser un concepto no remunerativo');
  });
});
