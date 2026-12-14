import { INestApplication } from '@nestjs/common';
import { crearEjercicio } from '../src/contabilidad/periodos/ejercicios';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase } from './helpers';
import { TABLA_PRUEBA } from './helpers-ganancias';
import { prepararSueldos } from './helpers-sueldos';

/** Entrega 101: F.1359 informativa (tipo 3) y rectificativas (secuencia). */
describe('ganancias: F.1359 informativa y rectificativas (101)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterEach(() => jest.setSystemTime(new Date('2026-11-06T15:00:00Z')));
  afterAll(async () => app.close());

  const escenario = async () => {
    const s = await prepararSueldos(app, prisma);
    await prisma.empresa.update({ where: { id: s.empresaId }, data: { agenteRetencionGanancias: true } });
    await prisma.$transaction((tx) => crearEjercicio(tx, s.empresaId, new Date('2025-01-01T00:00:00Z'), 0));
    await s.escala('Vendedor B', '2025-06', 30000000);
    for (const sem of [1, 2]) for (const anio of [2025, 2026]) await s.http.put(`/api/sueldos/ganancias/tablas/${anio}/${sem}`, TABLA_PRUEBA);
    const e = await s.empleado();
    const crear = async (tipo: string, anio: number, mes: number) => {
      const r = await s.http.post('/api/sueldos/liquidaciones', { tipo, anio, mes, fechaPago: `${anio}-${String(mes).padStart(2, '0')}-28` });
      if (r.status !== 201) throw new Error(JSON.stringify(r.body));
      return r.body as { id: string };
    };
    const cerrar = async (id: string) => { const r = await s.http.post(`/api/sueldos/liquidaciones/${id}/cerrar`); if (r.status !== 201) throw new Error(JSON.stringify(r.body)); };
    const bin = (url: string) => s.http.get(url).buffer(true).parse((res, cb) => { const p: Buffer[] = []; res.on('data', (b: Buffer) => p.push(b)); res.on('end', () => cb(null, Buffer.concat(p))); });
    const lineas = (b: Buffer) => b.toString('latin1').split('\r\n').filter((x) => x);
    const err = async (url: string) => { const r = await bin(url); return [r.status, JSON.parse((r.body as Buffer).toString()).message]; };
    return { ...s, e, crear, cerrar, bin, lineas, err };
  };

  it('informativa de un empleado activo, con secuencia y certificados', async () => {
    const x = await escenario();
    await x.cerrar((await x.crear('MENSUAL', 2026, 9)).id);
    await x.cerrar((await x.crear('MENSUAL', 2026, 10)).id);
    const r = await x.bin(`/api/sueldos/ganancias/f1359/informativa/2026/9?empleados=${x.e.id}&secuencia=1`);
    expect(r.status).toBe(200);
    expect(r.headers['content-disposition']).toContain('F1359.30712345671.20260900.0001.txt');
    const ls = x.lineas(r.body as Buffer);
    expect(ls[0]).toBe('01307123456712026090101035931359300200');
    expect(ls.map((l) => l.slice(0, 2))).toEqual(['01', '02', '03', '04', '05', '06', '07', '08']);
    // Hasta el fin del mes informado; la remuneración de octubre no entra
    expect(ls[1].slice(13, 31)).toBe('202601012026093009');
    const bruta = (l: string) => Number(l.slice(13, 28)) / 100;
    const r10 = x.lineas((await x.bin(`/api/sueldos/ganancias/f1359/informativa/2026/10?empleados=${x.e.id}`)).body as Buffer);
    expect(r10[0].slice(19, 21)).toBe('00');
    expect(bruta(r10[2])).toBeCloseTo(bruta(ls[2]) * 2, 0);
    const pdf = await x.bin(`/api/sueldos/ganancias/f1359/informativa/2026/9/certificados.pdf?empleados=${x.e.id}`);
    expect([pdf.status, (pdf.body as Buffer).subarray(0, 4).toString()]).toEqual([200, '%PDF']);
  });

  it('informativa de un empleado con egreso: hasta el egreso', async () => {
    const x = await escenario();
    await x.escala('Vendedor B', '2026-11', 30000000);
    const f = (await x.http.post('/api/sueldos/egresos', { empleadoId: x.e.id, causa: 'DESPIDO_SIN_CAUSA', fechaEgreso: '2026-11-03', preavisoOtorgado: false, fechaPago: '2026-11-05' })).body as { id: string };
    await x.cerrar(f.id);
    const ls = x.lineas((await x.bin(`/api/sueldos/ganancias/f1359/informativa/2026/11?empleados=${x.e.id}`)).body as Buffer);
    expect([ls[0].slice(13, 19), ls[0].slice(32, 33), ls[1].slice(21, 29)]).toEqual(['202611', '3', '20261103']);
    // La final también admite rectificativa
    const fin = await x.bin('/api/sueldos/ganancias/f1359/final/2026/11?secuencia=3');
    expect(fin.headers['content-disposition']).toContain('.20261100.0003.txt');
    expect(x.lineas(fin.body as Buffer)[0].slice(19, 21)).toBe('03');
  });

  it('rectificativa de la anual', async () => {
    const x = await escenario();
    await x.cerrar((await x.crear('MENSUAL', 2025, 11)).id);
    expect((await x.http.post('/api/sueldos/ganancias/anual/2025/calcular')).status).toBe(201);
    expect((await x.http.post('/api/sueldos/ganancias/anual/2025/cerrar')).status).toBe(201);
    const o = await x.bin('/api/sueldos/ganancias/f1359/anual/2025');
    expect([o.headers['content-disposition'].includes('.20250000.0000.txt'), x.lineas(o.body as Buffer)[0].slice(19, 21)]).toEqual([true, '00']);
    const r = await x.bin('/api/sueldos/ganancias/f1359/anual/2025?secuencia=2');
    expect(r.headers['content-disposition']).toContain('F1359.30712345671.20250000.0002.txt');
    expect(x.lineas(r.body as Buffer)[0]).toBe('01307123456712025000201035931359100200');
    for (const s of ['abc', '-1', '100', '1.5']) expect(await x.err(`/api/sueldos/ganancias/f1359/anual/2025?secuencia=${s}`)).toEqual([400, 'La secuencia va de 0 a 99']);
  });

  it('revisión: importes acumulados al mes (Tabla 5) y campos que la informativa no admite en cero', async () => {
    const x = await escenario();
    await x.cerrar((await x.crear('MENSUAL', 2026, 9)).id);
    const datos = {
      cargas: [{ parentesco: 'CONYUGE', documento: '20111111', nombre: 'Ana', mesDesde: 1, mesHasta: 12, porcentaje: 100 }], otrosEmpleadores: [],
      deducciones: [{ tipo: 'SEGURO_MUERTE', codigo: '', prestador: 'Aseg', meses: [{ mes: 1, importe: '50000.00' }] }, { tipo: 'GASTOS_MEDICOS', codigo: '', prestador: 'Dr', meses: [{ mes: 2, importe: '100000.00' }] }],
      pagosACuenta: [{ tipo: 'ADUANERAS', codigo: '1', meses: [{ mes: 3, importe: '5000.00' }] }],
    };
    expect((await x.http.put(`/api/sueldos/ganancias/f572/${x.e.id}/2026`, { datos })).status).toBe(200);
    const ls = x.lineas((await x.bin(`/api/sueldos/ganancias/f1359/informativa/2026/9?empleados=${x.e.id}`)).body as Buffer);
    const [, , , , r05, r06, r07, r08] = ls;
    const imp = (l: string, d: number, h: number) => l.slice(d - 1, h);
    // GNI y cónyuge acumulados a septiembre: 9/12 del anual (no el tope de la final)
    expect([imp(r06, 14, 28), imp(r06, 29, 43)]).toEqual(['000000090000000', '000000090000000']);
    // Seguro de muerte (campo 12) y honorarios médicos (campo 20) en cero; pagos a cuenta en cero
    expect([imp(r05, 149, 163), imp(r05, 269, 283), imp(r07, 164, 178)]).toEqual(['000000000000000', '000000000000000', '000000000000000']);
    expect(imp(r08, 91, 105)).toBe(imp(r08, 61, 75));
  });

  it('errores de la informativa', async () => {
    const x = await escenario();
    await x.cerrar((await x.crear('MENSUAL', 2026, 10)).id);
    const otro = await x.empleado();
    const u = (q: string, mes = '10') => `/api/sueldos/ganancias/f1359/informativa/2026/${mes}?empleados=${q}`;
    expect(await x.err(u(x.e.id, '13'))).toEqual([400, 'Mes inválido']);
    expect(await x.err(u(''))).toEqual([400, 'Elija al menos un empleado']);
    expect(await x.err(u('abc'))).toEqual([400, 'Empleado inválido']);
    expect(await x.err(u('00000000-0000-4000-8000-000000000000'))).toEqual([400, 'Empleado inválido']);
    expect(await x.err(u(x.e.id, '12'))).toEqual([400, 'La informativa no puede ser de un mes posterior al actual']);
    expect(await x.err(u(`${x.e.id},${otro.id}`))).toEqual([400, 'Sin recibos cerrados de 2026 hasta 10/2026: Pérez, Juan 2']);
    expect(await x.err(`${u(x.e.id)}&secuencia=x`)).toEqual([400, 'La secuencia va de 0 a 99']);
    // Recibos de un mes posterior no cuentan
    expect(await x.err(u(x.e.id, '9'))).toEqual([400, 'Sin recibos cerrados de 2026 hasta 09/2026: Pérez, Juan 1']);
  });
});
