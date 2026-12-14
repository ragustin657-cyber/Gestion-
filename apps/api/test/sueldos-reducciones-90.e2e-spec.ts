import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { CAMPOS_F931 } from '../src/sueldos/f931-diseno';
import { crearApp, limpiarBase } from './helpers';
import { prepararSueldos } from './helpers-sueldos';

type Red = { id: string; regimen: string; porcentaje: string; desde: string; hasta: string | null };

function campo(linea: string, nombre: string): string {
  let pos = 0;
  for (const c of CAMPOS_F931) { if (c.nombre === nombre) return linea.slice(pos, pos + c.largo); pos += c.largo; }
  throw new Error(`campo ${nombre}`);
}

describe('sueldos: reducciones de contribuciones (E90)', () => {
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
    await s.escala('Vendedor B', '2026-10', 1000000);
    const e = await s.empleado({ cbu: '2850590940090418135201' });
    const reduccion = (d: Record<string, unknown>) => s.http.post(`/api/sueldos/empleados/${e.id}/reducciones`, { regimen: 'Ley 26.940 art. 24', porcentaje: 50, desde: '2026-11', hasta: '2026-11', ...d });
    const listar = async () => (await s.http.get(`/api/sueldos/empleados/${e.id}/reducciones`)).body as Red[];
    const liquidar = async (mes: number) => {
      const l = (await s.http.post('/api/sueldos/liquidaciones', { tipo: 'MENSUAL', anio: 2026, mes, fechaPago: `2026-${mes}-28` })).body as { id: string };
      const r = await s.http.post(`/api/sueldos/liquidaciones/${l.id}/cerrar`);
      if (r.status !== 201) throw new Error(JSON.stringify(r.body));
      return (await prisma.reciboSueldoContribucion.findMany({ where: { recibo: { liquidacionId: l.id } }, orderBy: { codigo: 'asc' } })).map((c) => ({ codigo: c.codigo, destino: c.destino, base: c.base.toFixed(2), alicuota: c.alicuota.toString(), importe: c.importe.toFixed(2) }));
    };
    const f931 = async (mes: number) => {
      const r = await s.http.get(`/api/sueldos/f931?anio=2026&mes=${mes}`).buffer(true).parse((res, cb) => { const p: Buffer[] = []; res.on('data', (c: Buffer) => p.push(c)); res.on('end', () => cb(null, Buffer.concat(p))); });
      return (r.body as Buffer).toString('latin1').split('\r\n')[0];
    };
    return { ...s, e, reduccion, listar, liquidar, f931 };
  };

  it('reduce solo las contribuciones de seguridad social en la vigencia y marca el F.931 y el Libro', async () => {
    const x = await escenario();
    const r = await x.reduccion({});
    expect(r.status).toBe(201);
    expect(await x.listar()).toEqual([expect.objectContaining({ regimen: 'Ley 26.940 art. 24', porcentaje: '50', desde: '2026-11', hasta: '2026-11' })]);
    const oct = await x.liquidar(10);
    const nov = await x.liquidar(11);
    const dic = await x.liquidar(12);
    for (const c of nov) {
      const o = oct.find((y) => y.codigo === c.codigo)!;
      if (c.destino === 'SEGURIDAD_SOCIAL') {
        expect(Number(c.alicuota)).toBeCloseTo(Number(o.alicuota) / 2, 4);
        expect(c.importe).toBe((Math.round(Number(c.base) * Number(c.alicuota)) / 100).toFixed(2));
      } else expect([c.alicuota, c.importe]).toEqual([o.alicuota, o.importe]);
    }
    expect(nov.some((c) => c.destino === 'SEGURIDAD_SOCIAL')).toBe(true);
    expect(dic).toEqual(oct);
    expect(campo(await x.f931(11), 'Marca de corresponde reducción')).toBe('1');
    expect(campo(await x.f931(12), 'Marca de corresponde reducción')).toBe('0');
    const l11 = await prisma.liquidacion.findFirstOrThrow({ where: { mes: 11 } });
    const lsd = await x.http.get(`/api/sueldos/liquidaciones/${l11.id}/lsd`).buffer(true).parse((res, cb) => { const p: Buffer[] = []; res.on('data', (c: Buffer) => p.push(c)); res.on('end', () => cb(null, Buffer.concat(p))); });
    const r04 = (lsd.body as Buffer).toString('latin1').split('\r\n').find((l) => l.startsWith('04'))!;
    expect(r04.slice(18, 19)).toBe('1');
  });

  it('100 % no genera contribuciones de seguridad social; una reducción abierta sigue vigente', async () => {
    const x = await escenario();
    expect((await x.reduccion({ porcentaje: 100, hasta: null })).status).toBe(201);
    const nov = await x.liquidar(11);
    expect(nov.filter((c) => c.destino === 'SEGURIDAD_SOCIAL')).toEqual([]);
    expect(nov.length).toBeGreaterThan(0);
    expect((await x.liquidar(12)).filter((c) => c.destino === 'SEGURIDAD_SOCIAL')).toEqual([]);
  });

  it('no se cambia una reducción que cubre liquidaciones cerradas del empleado', async () => {
    const x = await escenario();
    const a = await x.reduccion({});
    await x.liquidar(11);
    const msg = 'Hay liquidaciones cerradas del empleado en ese período: reábralas antes de cambiar la reducción';
    expect((await x.http.delete(`/api/sueldos/reducciones/${a.body.id}`)).body.message).toBe(msg);
    await x.liquidar(12);
    expect((await x.reduccion({ desde: '2026-12', hasta: null })).body.message).toBe(msg);
    expect((await x.reduccion({ desde: '2027-01', hasta: null })).status).toBe(201);
  });

  it('validaciones y eliminar', async () => {
    const x = await escenario();
    expect((await x.reduccion({ porcentaje: 0 })).body.message).toBe('El porcentaje va de 0 a 100');
    expect((await x.reduccion({ porcentaje: 101 })).body.message).toBe('El porcentaje va de 0 a 100');
    expect((await x.reduccion({ desde: '2026-12', hasta: '2026-11' })).body.message).toBe('El mes hasta no puede ser anterior al desde');
    const a = await x.reduccion({ desde: '2026-11', hasta: null });
    expect(a.status).toBe(201);
    expect((await x.reduccion({ desde: '2027-05', hasta: '2027-06' })).body.message).toBe('El empleado ya tiene una reducción en ese período');
    expect((await x.reduccion({ desde: '2026-01', hasta: '2026-11' })).body.message).toBe('El empleado ya tiene una reducción en ese período');
    expect((await x.reduccion({ desde: '2026-01', hasta: '2026-10' })).status).toBe(201);
    expect((await x.http.delete(`/api/sueldos/reducciones/${a.body.id}`)).status).toBe(200);
    expect((await x.listar()).map((y) => y.desde)).toEqual(['2026-01']);
    expect((await x.http.delete('/api/sueldos/reducciones/11111111-1111-4111-8111-111111111111')).body.message).toBe('Reducción inexistente');
    expect((await x.http.post('/api/sueldos/empleados/11111111-1111-4111-8111-111111111111/reducciones', { regimen: 'X', porcentaje: 10, desde: '2026-11' })).body.message).toBe('Empleado inexistente');
  });
});
