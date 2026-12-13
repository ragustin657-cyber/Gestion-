import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase } from './helpers';
import { prepararBienes } from './helpers-bienes';
import { prepararVentas } from './helpers-ventas';

describe('bienes de uso: centro de costo y componentes (E83)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  it('centro de costo: sale de la factura, se puede cambiar y va al gasto de la amortización', async () => {
    const b = await prepararBienes(app, prisma);
    const cc = await prisma.centroCosto.create({ data: { empresaId: b.empresaId, codigo: 'ADM', nombre: 'Administración' } });
    const otro = await prisma.centroCosto.create({ data: { empresaId: b.empresaId, codigo: 'VEN', nombre: 'Ventas' } });
    const { bien } = await b.facturaBien({ neto: 1200000, renglon: { centroCostoId: cc.id } });
    expect(bien.centroCostoId).toBe(cc.id);
    // Otro bien del mismo rubro sin centro de costo
    await b.facturaBien({ neto: 1200000, bien: { descripcion: 'Camión' } });
    const g = await b.generar('2026-09');
    const rs = await prisma.asientoRenglon.findMany({ where: { asientoId: g.asientoId } });
    const gasto = await b.cuenta('5.2.07');
    expect(rs.filter((r) => r.cuentaContableId === gasto).map((r) => [r.centroCostoId, Number(r.debe)]).sort()).toEqual([[cc.id, 140000], [null, 140000]].sort());
    expect(rs.filter((r) => r.cuentaContableId !== gasto).every((r) => r.centroCostoId === null)).toBe(true);
    // Se cambia aunque tenga amortizaciones: rige para las próximas
    const cambio = await b.http.put(`/api/bienes-uso/${bien.id}`, { centroCostoId: otro.id });
    expect([cambio.status, cambio.body.centroCostoId]).toEqual([200, otro.id]);
    const oct = await b.generar('2026-10');
    expect((await prisma.asientoRenglon.findMany({ where: { asientoId: oct.asientoId, cuentaContableId: gasto } })).map((r) => r.centroCostoId).sort()).toEqual([otro.id, null].sort());
    // Inexistente o inactivo
    expect((await b.http.put(`/api/bienes-uso/${bien.id}`, { centroCostoId: randomUUID() })).body.message).toBe('Centro de costo inexistente o inactivo');
    await prisma.centroCosto.update({ where: { id: otro.id }, data: { activo: false } });
    expect((await b.http.put(`/api/bienes-uso/${bien.id}`, { centroCostoId: otro.id, descripcion: 'X' })).body.message).toBe('Centro de costo inexistente o inactivo');
    expect((await b.http.put(`/api/bienes-uso/${bien.id}`, { centroCostoId: null })).body.centroCostoId).toBeNull();
  });

  it('centro de costo en la baja: el residual va con el centro del bien', async () => {
    const b = await prepararBienes(app, prisma);
    const cc = await prisma.centroCosto.create({ data: { empresaId: b.empresaId, codigo: 'ADM', nombre: 'Administración' } });
    const { bien } = await b.facturaBien({ neto: 1200000, fecha: '2026-09-10', renglon: { centroCostoId: cc.id } });
    const r = await b.http.post(`/api/bienes-uso/${bien.id}/baja`, { fecha: '2026-09-20', motivo: 'SINIESTRO' });
    expect(r.status).toBe(201);
    const rs = await prisma.asientoRenglon.findMany({ where: { asientoId: r.body.asientoBajaId } });
    expect(rs.filter((x) => Number(x.debe) > 0 && x.centroCostoId === cc.id).map((x) => Number(x.debe))).toEqual([1200000]);
  });

  it('componentes: un nivel, se listan en el principal y bloquean su baja', async () => {
    const b = await prepararBienes(app, prisma);
    const { bien: camion } = await b.facturaBien({ neto: 1200000, fecha: '2026-09-10' });
    const rubro = await b.rubro('Rodados');
    const alta = (extra: object) => b.http.post('/api/bienes-uso', { origen: 'MANUAL', descripcion: 'Motor', rubroId: rubro.id, fechaAlta: '2026-09-10', valorOrigen: 300000, vidaUtilMeses: 24, cuentaContrapartidaId: b.cuentaCapital, ...extra });
    const motor = await alta({ bienPadreId: camion.id });
    expect([motor.status, motor.body.bienPadre]).toEqual([201, { id: camion.id, numero: camion.numero, descripcion: 'Camioneta' }]);
    const padre = (await b.http.get(`/api/bienes-uso/${camion.id}`)).body;
    expect(padre.componentes).toEqual([{ id: motor.body.id, numero: motor.body.numero, descripcion: 'Motor', estado: 'ACTIVO' }]);
    // Un nivel
    expect((await alta({ bienPadreId: motor.body.id })).body.message).toBe('Un componente no puede tener componentes');
    const acoplado = await alta({ descripcion: 'Acoplado' });
    expect((await b.http.put(`/api/bienes-uso/${camion.id}`, { bienPadreId: acoplado.body.id })).body.message).toBe('Un bien con componentes no puede ser componente de otro');
    expect((await b.http.put(`/api/bienes-uso/${camion.id}`, { bienPadreId: motor.body.id })).body.message).toBe('Un componente no puede tener componentes');
    expect((await b.http.put(`/api/bienes-uso/${motor.body.id}`, { bienPadreId: motor.body.id })).body.message).toBe('Un bien no puede ser componente de sí mismo');
    expect((await alta({ bienPadreId: randomUUID() })).body.message).toBe('Bien principal inexistente');
    // Baja: primero los componentes
    expect((await b.http.post(`/api/bienes-uso/${camion.id}/baja`, { fecha: '2026-09-20', motivo: 'DESUSO' })).body.message).toBe(`Dé de baja primero los componentes del bien N° ${camion.numero}`);
    expect((await b.http.post(`/api/bienes-uso/${motor.body.id}/baja`, { fecha: '2026-09-20', motivo: 'DESUSO' })).status).toBe(201);
    expect((await b.http.post(`/api/bienes-uso/${camion.id}/baja`, { fecha: '2026-09-20', motivo: 'DESUSO' })).status).toBe(201);
    // Con el principal dado de baja no se agregan componentes
    expect((await alta({ bienPadreId: camion.id })).body.message).toBe('El bien principal está dado de baja');
    // Desvincular
    expect((await b.http.put(`/api/bienes-uso/${motor.body.id}`, { bienPadreId: null, descripcion: 'Motor suelto' })).body.bienPadre).toBeNull();
    expect((await b.http.get('/api/bienes-uso')).body.find((x: { id: string }) => x.id === motor.body.id).bienPadreId).toBeNull();
  });

  it('revisión: otra empresa, ciclos simultáneos, listado, venta del principal y anular la baja de un componente', async () => {
    const v = await prepararVentas(app, prisma);
    const b = await prepararBienes(app, prisma, v);
    const { bien: camion } = await b.facturaBien({ neto: 1200000 });
    const ajeno = await prisma.centroCosto.create({ data: { empresaId: randomUUID(), codigo: 'X', nombre: 'Ajeno' } });
    expect((await b.http.put(`/api/bienes-uso/${camion.id}`, { centroCostoId: ajeno.id })).body.message).toBe('Centro de costo inexistente o inactivo');
    const rubro = await b.rubro('Rodados');
    const alta = async (descripcion: string, extra: object = {}) => (await b.http.post('/api/bienes-uso', { origen: 'MANUAL', descripcion, rubroId: rubro.id, fechaAlta: '2026-03-15', valorOrigen: 300000, vidaUtilMeses: 24, cuentaContrapartidaId: b.cuentaCapital, ...extra })).body;
    // Vincular A→B y B→A al mismo tiempo: uno solo puede quedar
    const a = await alta('A'), c = await alta('B');
    const r = await Promise.all([b.http.put(`/api/bienes-uso/${a.id}`, { bienPadreId: c.id }), b.http.put(`/api/bienes-uso/${c.id}`, { bienPadreId: a.id })]);
    expect(r.map((x) => x.status).sort()).toEqual([200, 400]);
    // El listado muestra el principal
    const motor = await alta('Motor', { bienPadreId: camion.id });
    expect((await b.http.get('/api/bienes-uso')).body.find((x: { id: string }) => x.id === motor.id).bienPadre).toEqual({ id: camion.id, numero: camion.numero, descripcion: 'Camioneta' });
    // Venta del principal con componentes activos
    await b.generar('2026-09');
    const venta = v.datos({ fecha: '2026-10-15', fechaVencimiento: '2026-11-15', renglones: [{ bienUsoId: camion.id, descripcion: 'Camioneta', cantidad: 1, precioUnitario: 1100000, alicuota: 21 }] });
    expect((await v.http.post('/api/ventas/comprobantes', venta)).body.message).toBe(`Dé de baja primero los componentes del bien N° ${camion.numero}`);
    // Con la venta del principal en emisión no se le agregan componentes
    await b.http.put(`/api/bienes-uso/${motor.id}`, { bienPadreId: null });
    const guardada = await v.http.post('/api/ventas/comprobantes', venta);
    expect(guardada.status).toBe(201);
    await prisma.comprobanteVenta.update({ where: { id: guardada.body.id }, data: { emisionEnCurso: new Date() } });
    expect((await b.http.put(`/api/bienes-uso/${motor.id}`, { bienPadreId: camion.id })).body.message).toBe(`El bien N° ${camion.numero} se está vendiendo: no se le agregan componentes`);
    await prisma.comprobanteVenta.update({ where: { id: guardada.body.id }, data: { emisionEnCurso: null } });
    // Anular la baja de un componente con el principal dado de baja
    expect((await b.http.put(`/api/bienes-uso/${motor.id}`, { bienPadreId: (await alta('P')).id })).status).toBe(200);
    const padre = (await b.http.get(`/api/bienes-uso/${motor.id}`)).body.bienPadre;
    await b.generar('2026-10');
    expect((await b.http.post(`/api/bienes-uso/${motor.id}/baja`, { fecha: '2026-11-05', motivo: 'DESUSO' })).status).toBe(201);
    expect((await b.http.post(`/api/bienes-uso/${padre.id}/baja`, { fecha: '2026-11-05', motivo: 'DESUSO' })).status).toBe(201);
    expect((await b.http.post(`/api/bienes-uso/${motor.id}/baja/anular`)).body.message).toBe('El bien principal está dado de baja: anule primero su baja');
  });
});
