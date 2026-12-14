import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase } from './helpers';
import { prepararSueldos } from './helpers-sueldos';

type Recibo = { empleadoId: string; diasTrabajados: number; renglones: { codigo: string; nombre: string; importe: string; cantidad: string | null }[] };
type Liq = { id: string; aviso?: string; recibos: Recibo[] };

describe('sueldos: jornalizados por día u hora (E97)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  const escenario = async () => {
    const s = await prepararSueldos(app, prisma);
    const cat = async (nombre: string, remuneracion: string, basico: number) => {
      const r = await s.http.post('/api/sueldos/categorias', { convenioId: s.convenio.id, nombre, orden: 50, remuneracion });
      expect(r.status).toBe(201);
      await s.escala(nombre, '2026-01', basico);
      return r.body as { id: string };
    };
    const liq = async (id: string) => (await s.http.get(`/api/sueldos/liquidaciones/${id}`)).body as Liq;
    const imp = (r: Recibo | undefined, codigo: string) => r?.renglones.find((x) => x.codigo === codigo)?.importe;
    return { ...s, cat, liq, imp };
  };

  it('categorías con remuneración por día u hora', async () => {
    const x = await escenario();
    const c = await x.cat('Ayudante jornal', 'DIARIA', 40000);
    const convenios = (await x.http.get('/api/sueldos/convenios')).body as { categorias: { id: string; remuneracion: string }[] }[];
    const todas = convenios.flatMap((v) => v.categorias);
    expect(todas.find((y) => y.id === c.id)!.remuneracion).toBe('DIARIA');
    expect(todas.filter((y) => y.id !== c.id).every((y) => y.remuneracion === 'MENSUAL')).toBe(true);
    // Con escalas cargadas no se cambia la remuneración: el valor se leería con otra unidad
    const cambio = await x.http.put(`/api/sueldos/categorias/${c.id}`, { convenioId: x.convenio.id, nombre: 'Ayudante jornal', orden: 50, remuneracion: 'HORARIA' });
    expect([cambio.status, cambio.body.message]).toEqual([400, 'La categoría tiene escalas cargadas: no se puede cambiar la remuneración']);
    expect((await x.http.put(`/api/sueldos/categorias/${c.id}`, { convenioId: x.convenio.id, nombre: 'Ayudante por jornal', orden: 50, remuneracion: 'DIARIA' })).status).toBe(200);
    const sin = (await x.http.post('/api/sueldos/categorias', { convenioId: x.convenio.id, nombre: 'Nueva', orden: 51 })).body as { id: string };
    expect((await x.http.put(`/api/sueldos/categorias/${sin.id}`, { convenioId: x.convenio.id, nombre: 'Nueva', orden: 51, remuneracion: 'HORARIA' })).status).toBe(200);
    expect((await prisma.categoria.findUniqueOrThrow({ where: { id: sin.id } })).remuneracion).toBe('HORARIA');
    expect((await x.http.post('/api/sueldos/categorias', { convenioId: x.convenio.id, nombre: 'Otra', orden: 1, remuneracion: 'SEMANAL' })).status).toBe(400);
  });

  it('mensual con jornalizados: básico por días u horas cargados, validaciones y aviso', async () => {
    const x = await escenario();
    await x.escala('Vendedor B', '2026-01', 900000);
    await x.cat('Ayudante jornal', 'DIARIA', 40000);
    await x.cat('Ayudante hora', 'HORARIA', 5000);
    const m = await x.empleado();
    const d = await x.empleado({ categoria: 'Ayudante jornal' });
    const h = await x.empleado({ categoria: 'Ayudante hora' });
    const l = (await x.http.post('/api/sueldos/liquidaciones', { tipo: 'MENSUAL', anio: 2026, mes: 11, fechaPago: '2026-11-30' })).body as { id: string };
    const nov = (empleadoId: string, novedades: unknown[]) => x.http.put(`/api/sueldos/liquidaciones/${l.id}/novedades`, { empleadoId, novedades });
    const err = async (empleadoId: string, novedades: unknown[]) => { const r = await nov(empleadoId, novedades); return [r.status, r.body.message]; };
    // Sin cargar: básico cero y aviso
    let liq = await x.liq(l.id);
    expect(x.imp(liq.recibos.find((r) => r.empleadoId === d.id), '100')).toBeUndefined();
    expect(liq.aviso).toContain(`Sin días u horas trabajados cargados: legajo ${d.legajo}, ${h.legajo}`);
    // Validaciones
    expect(await err(m.id, [{ tipo: 'DIAS_TRABAJADOS', cantidad: 20 }])).toEqual([400, 'Los días trabajados solo se cargan a empleados jornalizados por día']);
    expect(await err(d.id, [{ tipo: 'HORAS_TRABAJADAS', cantidad: 20 }])).toEqual([400, 'Las horas trabajadas solo se cargan a empleados jornalizados por hora']);
    expect(await err(d.id, [{ tipo: 'DIAS_TRABAJADOS', cantidad: 31 }])).toEqual([400, 'Los días trabajados (31) superan los días del mes (30)']);
    expect(await err(h.id, [{ tipo: 'HORAS_TRABAJADAS', cantidad: 721 }])).toEqual([400, 'Las horas trabajadas (721) superan las 24 por día del mes (720)']);
    // Cargados
    expect((await nov(d.id, [{ tipo: 'DIAS_TRABAJADOS', cantidad: 20 }])).status).toBe(200);
    expect((await nov(h.id, [{ tipo: 'HORAS_TRABAJADAS', cantidad: 160 }])).status).toBe(200);
    liq = await x.liq(l.id);
    const rd = liq.recibos.find((r) => r.empleadoId === d.id), rh = liq.recibos.find((r) => r.empleadoId === h.id);
    // Antigüedad 5 años × 1 %
    expect([x.imp(rd, '100'), x.imp(rd, '110')]).toEqual(['800000.00', '40000.00']);
    expect(rd!.renglones.find((y) => y.codigo === '100')!.cantidad).toBe('20');
    expect([x.imp(rh, '100'), x.imp(rh, '110')]).toEqual(['800000.00', '40000.00']);
    expect(x.imp(liq.recibos.find((r) => r.empleadoId === m.id), '100')).toBe('900000.00');
    expect(liq.aviso ?? '').not.toContain('Sin días u horas');
  });

  it('final de un jornalizado: indemnización con el mensual equivalente', async () => {
    const x = await escenario();
    await x.escala('Vendedor B', '2026-01', 1000000);
    await x.cat('Ayudante jornal', 'DIARIA', 40000); // 25 jornales = 1.000.000
    const m = await x.empleado();
    const d = await x.empleado({ categoria: 'Ayudante jornal' });
    const indemn = async (empleadoId: string) => {
      const r = await x.http.post('/api/sueldos/egresos', { empleadoId, causa: 'DESPIDO_SIN_CAUSA', fechaEgreso: '2026-11-13', preavisoOtorgado: false, fechaPago: '2026-11-20' });
      expect(r.status).toBe(201);
      const liq = await x.liq(r.body.liquidacionId ?? r.body.id);
      return liq.recibos[0].renglones.filter((y) => /indemnizaci/i.test(y.nombre)).map((y) => [y.codigo, y.importe]);
    };
    const im = await indemn(m.id), id = await indemn(d.id);
    expect(im.length).toBeGreaterThan(0);
    expect(id).toEqual(im);
  });

  it('final de un jornalizado con meses cerrados: la base es lo que cobró, no el mensual equivalente', async () => {
    const x = await escenario();
    await x.cat('Ayudante jornal', 'DIARIA', 40000);
    const d = await x.empleado({ categoria: 'Ayudante jornal' });
    const oct = (await x.http.post('/api/sueldos/liquidaciones', { tipo: 'MENSUAL', anio: 2026, mes: 10, fechaPago: '2026-10-30' })).body as { id: string };
    expect((await x.http.put(`/api/sueldos/liquidaciones/${oct.id}/novedades`, { empleadoId: d.id, novedades: [{ tipo: 'DIAS_TRABAJADOS', cantidad: 10 }] })).status).toBe(200);
    const remu = (await prisma.reciboSueldo.findFirstOrThrow({ where: { liquidacionId: oct.id } })).totalRemunerativo.toFixed(2);
    expect((await x.http.post(`/api/sueldos/liquidaciones/${oct.id}/cerrar`)).status).toBe(201);
    const r = await x.http.post('/api/sueldos/egresos', { empleadoId: d.id, causa: 'DESPIDO_SIN_CAUSA', fechaEgreso: '2026-11-13', preavisoOtorgado: false, fechaPago: '2026-11-20' });
    const eg = (await x.http.get(`/api/sueldos/liquidaciones/${r.body.liquidacionId ?? r.body.id}`)).body as { recibos: Recibo[] };
    const base = eg.recibos[0].renglones.find((y) => /indemnizaci/i.test(y.nombre));
    // 5 años de antigüedad + 1 = 6 años (art. 245) sobre la remuneración cobrada en octubre
    expect(base?.importe).toBe((Number(remu) * 6).toFixed(2));
  });
});
