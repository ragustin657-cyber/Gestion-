import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase } from './helpers';
import { prepararBienes } from './helpers-bienes';

describe('bienes de uso en moneda extranjera (E86)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  it('factura en dólares: el bien guarda el importe en dólares y la cotización', async () => {
    const b = await prepararBienes(app, prisma);
    const { bien } = await b.facturaBien({ neto: 1000, moneda: 'USD', cotizacion: 1200 });
    const f = (await b.http.get(`/api/bienes-uso/${bien.id}`)).body;
    expect(f).toMatchObject({ valorOrigen: '1200000.00', monedaCodigo: 'USD', valorMonedaOrigen: '1000.00', cotizacionOrigen: '1200.000000' });
    expect((await b.http.get('/api/bienes-uso')).body[0]).toMatchObject({ monedaCodigo: 'USD', valorMonedaOrigen: '1000.00' });
  });

  it('factura en pesos: sin moneda extranjera', async () => {
    const b = await prepararBienes(app, prisma);
    const { bien } = await b.facturaBien({ neto: 1000 });
    expect((await b.http.get(`/api/bienes-uso/${bien.id}`)).body).toMatchObject({ monedaCodigo: null, valorMonedaOrigen: null, cotizacionOrigen: null });
  });

  it('alta manual en moneda extranjera: validaciones', async () => {
    const b = await prepararBienes(app, prisma);
    const rubro = await b.rubro('Rodados');
    const alta = (o: object) => b.http.post('/api/bienes-uso', { origen: 'MANUAL', descripcion: 'Torno', rubroId: rubro.id, fechaAlta: '2026-03-15', valorOrigen: 1234567.89, vidaUtilMeses: 24, cuentaContrapartidaId: b.cuentaCapital, ...o });
    expect((await alta({ monedaCodigo: 'USD' })).body.message).toBe('Indique el importe en moneda extranjera y la cotización');
    expect((await alta({ monedaCodigo: 'XXX', valorMonedaOrigen: 1000, cotizacionOrigen: 1234.56789 })).body.message).toBe('Moneda inexistente');
    expect((await alta({ monedaCodigo: 'ARS', valorMonedaOrigen: 1000, cotizacionOrigen: 1 })).body.message).toBe('Moneda inexistente');
    expect((await alta({ monedaCodigo: 'USD', valorMonedaOrigen: 1000, cotizacionOrigen: 1200 })).body.message).toBe('El valor de origen no coincide con el importe en moneda extranjera por la cotización');
    // 1.000 × 1.234,56789 = 1.234.567,89
    const r = await alta({ monedaCodigo: 'USD', valorMonedaOrigen: 1000, cotizacionOrigen: 1234.56789 });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ monedaCodigo: 'USD', valorMonedaOrigen: '1000.00', cotizacionOrigen: '1234.567890' });
    // Se corrige mientras no tenga amortizaciones; sin moneda se borran los tres datos
    const e = await b.http.put(`/api/bienes-uso/${r.body.id}`, { monedaCodigo: null });
    expect(e.body).toMatchObject({ monedaCodigo: null, valorMonedaOrigen: null, cotizacionOrigen: null });
  });
});
