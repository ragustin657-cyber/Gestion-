import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase, sesion, sesionConPlan } from './helpers';

describe('configuración de compras', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  it('una empresa nueva tiene los 63 conceptos y modo AVISAR', async () => {
    const { http } = await sesionConPlan(app, prisma);
    const r = await http.get('/api/compras/config');
    expect(r.status).toBe(200);
    expect(r.body.modoTresVias).toBe('AVISAR');
    expect(r.body.cuentas.map((c: { concepto: string }) => c.concepto).sort()).toEqual(
      ['ANTICIPOS_PROVEEDORES', 'BAJAS_BIENES_USO', 'CAPITAL_SOCIAL', 'CHEQUES_DIFERIDOS', 'CHEQUES_RECHAZADOS', 'COMISIONES_A_PAGAR', 'COMISIONES_TARJETA', 'COMISIONES_VENDEDORES', 'COSTO_IMPORTACION', 'COSTO_MERCADERIAS_VENDIDAS', 'DEUDORES_POR_VENTAS', 'DIFERENCIAS_DE_CAJA', 'DIFERENCIA_CAMBIO_NEGATIVA',
        'DIFERENCIA_CAMBIO_POSITIVA', 'DIVIDENDOS_A_PAGAR', 'FALTANTES_INVENTARIO', 'GANANCIAS_ASUMIDO', 'GASTOS_BANCARIOS', 'GASTO_POR_DEFECTO', 'HONORARIOS_DIRECTORES', 'IIBB_A_PAGAR', 'IIBB_IMPUESTO', 'IIBB_SALDO_A_FAVOR', 'IMPUESTOS_INTERNOS', 'INTERESES_GANADOS', 'IVA_A_PAGAR', 'IVA_CREDITO_FISCAL', 'IVA_DEBITO_FISCAL', 'IVA_LIBRE_DISPONIBILIDAD', 'IVA_NO_COMPUTABLE', 'IVA_SALDO_TECNICO', 'MERCADERIAS', 'MERCADERIA_A_ACREDITAR', 'MERCADERIA_A_FACTURAR', 'PERCEPCION_GANANCIAS', 'PERCEPCION_IIBB', 'PERCEPCION_IIBB_PRACTICADA', 'PERCEPCION_IVA', 'PERCEPCION_IVA_PRACTICADA',
        'PROVEEDORES', 'RECAUDACION_BANCARIA_IIBB', 'RECPAM', 'RESERVAS_FACULTATIVAS', 'RESERVA_LEGAL', 'RESULTADOS_NO_ASIGNADOS', 'RESULTADO_DEL_EJERCICIO', 'RESULTADO_VENTA_BIENES_USO', 'RETENCION_GANANCIAS', 'RETENCION_IIBB', 'RETENCION_IVA', 'RETENCION_SUFRIDA_GANANCIAS', 'RETENCION_SUFRIDA_IIBB', 'RETENCION_SUFRIDA_IVA', 'RETENCION_SUFRIDA_SUSS', 'RETENCION_SUSS',
        'SOBRANTES_INVENTARIO', 'TARJETAS_A_COBRAR', 'TARJETAS_CORPORATIVAS_A_PAGAR', 'TRANSFERENCIAS_A_ACREDITAR', 'VALORES_A_DEPOSITAR', 'VALORES_EN_TRANSITO', 'VENTAS', 'VENTAS_EXPORTACION'],
    );
  });

  it('PATCH persiste las tolerancias', async () => {
    const { http } = await sesionConPlan(app, prisma);
    const r = await http.patch('/api/compras/config', { toleranciaPrecioPct: 3, modoTresVias: 'BLOQUEAR' });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ toleranciaPrecioPct: '3', modoTresVias: 'BLOQUEAR' });
    expect((await http.patch('/api/compras/config', { toleranciaPrecioPct: -1 })).status).toBe(400);
  });

  it('PUT cuentas con cuenta no imputable → 400; imputable → 200', async () => {
    const { http, cuenta } = await sesionConPlan(app, prisma);
    const mala = await http.put('/api/compras/config/cuentas', [{ concepto: 'PROVEEDORES', cuentaContableId: await cuenta('2.1.01') }]);
    expect(mala.status).toBe(400);
    const ok = await http.put('/api/compras/config/cuentas', [{ concepto: 'PROVEEDORES', cuentaContableId: await cuenta('2.1.01.002') }]);
    expect(ok.status).toBe(200);
    const c = (await http.get('/api/compras/config')).body.cuentas.find((x: { concepto: string }) => x.concepto === 'PROVEEDORES');
    expect(c.cuentaContableId).toBe(await cuenta('2.1.01.002'));
  });

  it('sin compras.config → 403', async () => {
    const { http } = await sesion(app, prisma, { permisos: ['oc.crear'] });
    expect((await http.get('/api/compras/config')).status).toBe(403);
  });

  it('el rol Administrador de una empresa nueva incluye oc.anular', async () => {
    const { empresaId } = await sesionConPlan(app, prisma);
    const rol = await prisma.rol.findFirstOrThrow({ where: { empresaId, nombre: 'Administrador' } });
    expect(rol.permisos).toContain('oc.anular');
  });
});
