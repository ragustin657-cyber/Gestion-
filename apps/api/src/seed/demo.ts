import { hash } from '@node-rs/argon2';
import { PrismaClient } from '@prisma/client';
import { hoyEn, Permiso, TODOS_LOS_PERMISOS, ZONA_ARGENTINA } from '@gestion/shared';
import { cargarConfigCuentas } from '../compras/config/conceptos';
import { cargarConfigPagos } from '../pagos/config/valores-iniciales';
import { cargarPlanModelo } from './plan-cuentas-modelo';
import { cargarReglasIniciales } from '../conciliacion/reglas-iniciales';
import { MODELOS_FORMATO } from '../conciliacion/modelos-formato';
import { crearEjercicio, rangoEjercicio } from '../contabilidad/periodos/ejercicios';

export const DEMO = {
  email: 'admin@demo.com', password: 'admin1234', empresa: 'Demo S.A.', cuit: '30712345671',
  aprobador: 'aprobador@demo.com', passwordAprobador: 'aprobador1234',
  tesorero: 'tesorero@demo.com', passwordTesorero: 'tesorero1234',
  cajero: 'cajero.rosario@demo.com', passwordCajero: 'cajero1234',
  contador: 'contador@demo.com', passwordContador: 'contador1234',
  facturacion: 'facturacion@demo.com', passwordFacturacion: 'facturacion1234',
};

const ROLES: Record<string, Permiso[]> = {
  Administrador: TODOS_LOS_PERMISOS,
  Comprador: ['tercero.ver', 'articulo.ver', 'oc.ver', 'oc.crear', 'ir.ver', 'ir.crear', 'fc.ver', 'fc.crear', 'op.ver', 'op.crear', 'stock.ver'],
  Aprobador: ['oc.ver', 'oc.aprobar', 'op.ver', 'op.aprobar'],
  Tesorero: ['tercero.ver', 'op.ver', 'pago.ejecutar', 'tesoreria.maestros.editar', 'fc.ver', 'tesoreria.ver', 'tesoreria.operar', 'tesoreria.aceptar', 'conciliacion.operar', 'tesoreria.tarjetas', 'cobranzas.gestionar'],
  'Cajero sucursal': ['tercero.ver', 'tesoreria.ver', 'tesoreria.operar'],
  Contador: ['plancuentas.ver', 'plancuentas.editar', 'auditoria.ver', 'asiento.registrar', 'contabilidad.cerrar', 'impuestos.ver', 'impuestos.presentar', 'stock.ver', 'stock.operar', 'informes.ver', 'informes.programar', 'bienes.ver', 'bienes.gestionar', 'presupuesto.ver', 'presupuesto.editar', 'presupuesto.aprobar', 'sueldos.ver', 'sueldos.liquidar', 'ganancias.configurar'],
  Facturación: ['tercero.ver', 'articulo.ver', 'venta.emitir', 'cobro.registrar', 'venta.ver', 'tesoreria.ver', 'stock.ver', 'precios.editar', 'pedido.gestionar', 'intereses.liquidar'],
};

/** Proveedores demo: razón social, CUIT y régimen de Ganancias (null: sin retención). */
export const PROVEEDORES = [
  ['Distribuidora Andina S.A.', '30700123452', '78'],
  ['Papelera del Plata S.R.L.', '30711223343', '78'],
  ['Transportes Ruta 9 S.A.', '30698765433', '94'],
  ['Servicios Informáticos Pampa S.A.', '30705556667', '94'],
  ['Juan Pérez (Electricista)', '20234567897', null],
  ['Consultora Delta S.R.L.', '30715554441', '94'],
] as const;
const CLIENTES = [
  ['Supermercados Litoral S.A.', '30719998883'],
  ['Constructora Norte S.R.L.', '30704445551'],
  ['María Gómez', '27312345671'],
  ['Distribuidora Norte SA', '30718882229'],
] as const;
const ARTICULOS = [
  ['RES-A4', 'Resma papel A4 75g', 'UN', 21, false],
  ['TON-85A', 'Tóner HP 85A', 'UN', 21, false],
  ['CAB-UTP', 'Cable UTP Cat 6 (metro)', 'MT', 21, false],
  ['LAM-LED', 'Lámpara LED 12W', 'UN', 21, false],
  ['YER-1K', 'Yerba mate 1 kg', 'UN', 10.5, false],
  ['AZU-1K', 'Azúcar 1 kg', 'UN', 10.5, false],
  ['SRV-FLETE', 'Servicio de flete', 'UN', 21, true],
  ['SRV-SOPORTE', 'Soporte técnico mensual', 'MES', 21, true],
  ['SRV-ELEC', 'Mantenimiento eléctrico', 'HS', 21, true],
  ['LIB-CONT', 'Libro contable', 'UN', 0, false],
] as const;

/** Precios de la lista Minorista (la Mayorista es un 15 % menor). */
const PRECIOS_MINORISTA: Record<string, number> = {
  'RES-A4': 9500, 'TON-85A': 68000, 'CAB-UTP': 1200, 'LAM-LED': 2500, 'YER-1K': 4800, 'AZU-1K': 1500,
  'SRV-FLETE': 25000, 'SRV-SOPORTE': 350000, 'SRV-ELEC': 18000, 'LIB-CONT': 12000,
};

/** E157: mensaje final del seed según lo que hizo. */
export function mensajeSeed(r: 'creada' | 'existente', rolesActualizados: number): string {
  if (r === 'creada') return `Empresa demo creada. Ingresá con ${DEMO.email} / ${DEMO.password} (aprobador: ${DEMO.aprobador} / ${DEMO.passwordAprobador})`;
  if (!rolesActualizados) return 'La empresa demo ya existía; no se modificó nada.';
  return `La empresa demo ya existía; se agregaron permisos nuevos a ${rolesActualizados} ${rolesActualizados === 1 ? 'rol' : 'roles'}.`;
}

/** Carga una empresa demo completa. Idempotente: si ya existe, solo agrega a sus roles los permisos nuevos (contados en `informe`). */
export async function sembrarDemo(prisma: PrismaClient, informe?: { rolesActualizados: number }): Promise<'creada' | 'existente'> {
  // Revisión E153: la demo se reconoce por nombre y CUIT, para no tocar una empresa real con el mismo nombre
  const existente = await prisma.empresa.findFirst({ where: { razonSocial: DEMO.empresa, cuit: DEMO.cuit } });
  if (existente) {
    // E153: una demo creada antes de un permiso nuevo lo recibe en sus roles (solo agrega, nunca quita)
    for (const [nombre, permisos] of Object.entries(ROLES)) {
      const rol = await prisma.rol.findUnique({ where: { empresaId_nombre: { empresaId: existente.id, nombre } } });
      const faltan = rol ? permisos.filter((x) => !rol.permisos.includes(x)) : [];
      if (rol && faltan.length) {
        await prisma.rol.update({ where: { id: rol.id }, data: { permisos: [...rol.permisos, ...faltan] } });
        if (informe) informe.rolesActualizados++;
      }
    }
    return 'existente';
  }

  await prisma.$transaction(async (tx) => {
    const admin =
      (await tx.usuario.findUnique({ where: { email: DEMO.email } })) ??
      (await tx.usuario.create({
        data: { email: DEMO.email, nombre: 'Administrador', passwordHash: await hash(DEMO.password), superadmin: true },
      }));
    const empresa = await tx.empresa.create({
      data: {
        razonSocial: DEMO.empresa, cuit: DEMO.cuit, condicionIva: 'RESPONSABLE_INSCRIPTO',
        domicilio: 'Av. Corrientes 1234, CABA', agenteRetencionGanancias: true, jurisdiccionesIibb: ['901', '902'],
      },
    });
    const e = empresa.id;
    // E68: órdenes de compra y de pago hasta 1.000.000 se aprueban solas; arriba, una firma
    for (const tipo of ['OC', 'OP'] as const) {
      await tx.tramoAprobacion.create({ data: { empresaId: e, tipo, desde: 1000000, niveles: [{ nombre: 'Aprobación', rolIds: [] }] } });
    }
    // Ganancias de cuarta (E31/E32): tablas del año en curso y del siguiente con los importes oficiales de 2025 (manual del F.1359 v2.0:
    // Tabla 6 por semestre y Tabla 4 para los topes); la escala es ilustrativa. En producción se cargan las que publica ARCA cada semestre.
    const OFICIAL_2025 = {
      1: { gni: 3916268.37, deduccionEspecial: 18798088.2, conyuge: 3688339.32, hijo: 1860042.98, hijoIncapacitado: 3720085.95 },
      2: { gni: 4507505.52, deduccionEspecial: 21636026.5, conyuge: 4245166.13, hijo: 2140852.77, hijoIncapacitado: 4281705.53 },
    } as const;
    for (const [anio, semestre] of [0, 1].flatMap((d) => [1, 2].map((sem) => [new Date().getUTCFullYear() + d, sem]))) {
      const t = await tx.tablaGanancias.create({ data: {
        empresaId: e, anio, semestre, ...OFICIAL_2025[semestre as 1 | 2],
        topeHipotecario: 20000, topeSeguroMuerte: 573817.13, topeSeguroMixto: 573817.13, topeSeguroRetiro: 573817.13, topeSepelio: 996.23,
      } });
      const tramos: [number, number | null, number, number][] = [[0, 2e6, 0, 5], [2e6, 4e6, 1e5, 9], [4e6, 6e6, 28e4, 12], [6e6, 9e6, 52e4, 15], [9e6, 18e6, 97e4, 19], [18e6, 27e6, 268e4, 23], [27e6, 40e6, 475e4, 27], [40e6, 60e6, 826e4, 31], [60e6, null, 1446e4, 35]];
      await tx.tramoGanancias.createMany({ data: tramos.map(([desde, hasta, fijo, porcentaje]) => ({ empresaId: e, tablaId: t.id, desde, hasta, fijo, porcentaje })) });
    }
    const central = await tx.sucursal.create({ data: { empresaId: e, codigo: 'CEN', nombre: 'Casa central', domicilio: 'Av. Corrientes 1234, CABA', esCentral: true } });
    await tx.puntoVenta.create({ data: { empresaId: e, numero: 1, descripcion: 'Casa central (manual)', electronico: false } });
    await tx.puntoVenta.create({ data: { empresaId: e, numero: 2, descripcion: 'Factura electrónica', electronico: true, sucursalId: central.id } });
    await tx.configArca.create({ data: { empresaId: e, ambiente: 'SIMULADO' } });
    const rosario = await tx.sucursal.create({ data: { empresaId: e, codigo: 'ROS', nombre: 'Sucursal Rosario', domicilio: 'Córdoba 1450, Rosario' } });

    const roles: Record<string, string> = {};
    for (const [nombre, permisos] of Object.entries(ROLES)) roles[nombre] = (await tx.rol.create({ data: { empresaId: e, nombre, permisos } })).id;
    await tx.usuarioEmpresa.create({ data: { usuarioId: admin.id, empresaId: e, rolId: roles.Administrador } });
    const aprobador =
      (await tx.usuario.findUnique({ where: { email: DEMO.aprobador } })) ??
      (await tx.usuario.create({ data: { email: DEMO.aprobador, nombre: 'Gerente (aprobador)', passwordHash: await hash(DEMO.passwordAprobador) } }));
    await tx.usuarioEmpresa.create({ data: { usuarioId: aprobador.id, empresaId: e, rolId: roles.Aprobador } });
    const tesorero =
      (await tx.usuario.findUnique({ where: { email: DEMO.tesorero } })) ??
      (await tx.usuario.create({ data: { email: DEMO.tesorero, nombre: 'Tesorero', passwordHash: await hash(DEMO.passwordTesorero) } }));
    await tx.usuarioEmpresa.create({ data: { usuarioId: tesorero.id, empresaId: e, rolId: roles.Tesorero } });
    const cajero =
      (await tx.usuario.findUnique({ where: { email: DEMO.cajero } })) ??
      (await tx.usuario.create({ data: { email: DEMO.cajero, nombre: 'Cajero Rosario', passwordHash: await hash(DEMO.passwordCajero) } }));
    await tx.usuarioEmpresa.create({ data: { usuarioId: cajero.id, empresaId: e, rolId: roles['Cajero sucursal'], sucursalId: rosario.id } });
    const contador =
      (await tx.usuario.findUnique({ where: { email: DEMO.contador } })) ??
      (await tx.usuario.create({ data: { email: DEMO.contador, nombre: 'Contador', passwordHash: await hash(DEMO.passwordContador) } }));
    await tx.usuarioEmpresa.create({ data: { usuarioId: contador.id, empresaId: e, rolId: roles.Contador } });
    const facturacion =
      (await tx.usuario.findUnique({ where: { email: DEMO.facturacion } })) ??
      (await tx.usuario.create({ data: { email: DEMO.facturacion, nombre: 'Facturación', passwordHash: await hash(DEMO.passwordFacturacion) } }));
    await tx.usuarioEmpresa.create({ data: { usuarioId: facturacion.id, empresaId: e, rolId: roles['Facturación'] } });

    await cargarPlanModelo(tx, e);
    await cargarConfigCuentas(tx, e);
    await cargarConfigPagos(tx, e);
    await cargarReglasIniciales(tx, e);
    await crearEjercicio(tx, e, rangoEjercicio(1, new Date(`${hoyEn(ZONA_ARGENTINA)}T00:00:00Z`)).desde, 1);
    const cuenta = async (codigo: string) =>
      (await tx.cuentaContable.findFirstOrThrow({ where: { empresaId: e, codigo } })).id;

    let codigo = 0;
    for (const [razonSocial, cuit, regimenGanancias] of PROVEEDORES) {
      const ri = !cuit.startsWith('20');
      // Los RI con Convenio Multilateral: número de inscripción de 10 dígitos (para AGIP)
      await tx.tercero.create({
        data: {
          empresaId: e, codigo: ++codigo, razonSocial, cuit, condicionIva: ri ? 'RESPONSABLE_INSCRIPTO' : 'MONOTRIBUTO', esProveedor: true, diasPago: 30, regimenGanancias,
          situacionIibb: ri ? 'CONVENIO' : 'NO_INSCRIPTO', numeroIibb: ri ? `901${cuit.slice(2, 9)}` : null,
        },
      });
    }
    for (const [razonSocial, cuit] of CLIENTES)
      await tx.tercero.create({ data: { empresaId: e, codigo: ++codigo, razonSocial, cuit, condicionIva: cuit.startsWith('27') ? 'CONSUMIDOR_FINAL' : 'RESPONSABLE_INSCRIPTO', esCliente: true, diasPago: 15 } });
    await tx.tercero.create({ data: { empresaId: e, codigo: ++codigo, razonSocial: 'Consumidor Final', cuit: 'Consumidor final', tipoDocumento: 'OTRO', condicionIva: 'CONSUMIDOR_FINAL', esCliente: true } });
    // Intereses por mora de la demo (E27): 5 % mensual
    await tx.configIntereses.create({ data: { empresaId: e, tasaMensual: 5 } });
    // Vendedor externo de la demo (E24): una consultora que factura su comisión, vendedora habitual de Supermercados Litoral
    const consultora = await tx.tercero.findFirstOrThrow({ where: { empresaId: e, razonSocial: 'Consultora Delta S.R.L.' } });
    const vendedor = await tx.vendedor.create({ data: { empresaId: e, nombre: 'Consultora Delta', tipo: 'EXTERNO', porcentaje: 5, proveedorId: consultora.id } });
    await tx.tercero.updateMany({ where: { empresaId: e, razonSocial: 'Supermercados Litoral S.A.' }, data: { vendedorId: vendedor.id } });
    await tx.talonario.create({ data: { empresaId: e, tipoComprobante: 'TERCERO', puntoVenta: 0, ultimoNumero: codigo } });

    const gastos = await cuenta('5.2.01');
    const ventas = await cuenta('4.1.01');
    const minorista = await tx.listaPrecios.create({ data: { empresaId: e, nombre: 'Minorista', monedaCodigo: 'ARS', porDefecto: true } });
    const mayorista = await tx.listaPrecios.create({ data: { empresaId: e, nombre: 'Mayorista', monedaCodigo: 'ARS' } });
    for (const [cod, descripcion, unidad, alicuotaIva, esServicio] of ARTICULOS) {
      const a = await tx.articulo.create({ data: { empresaId: e, codigo: cod, descripcion, unidad, alicuotaIva, esServicio, cuentaCompraId: gastos, cuentaVentaId: ventas, controlaStock: cod === 'LAM-LED' } });
      const precio = PRECIOS_MINORISTA[cod];
      await tx.precioLista.createMany({ data: [
        { empresaId: e, listaId: minorista.id, articuloId: a.id, precio },
        { empresaId: e, listaId: mayorista.id, articuloId: a.id, precio: Math.round(precio * 0.85) },
      ] });
    }

    const hoy = new Date(`${hoyEn(ZONA_ARGENTINA)}T00:00:00Z`);
    await tx.cotizacion.create({ data: { empresaId: e, monedaCodigo: 'USD', fecha: hoy, valor: 1450 } });

    const banco = await tx.banco.create({ data: { empresaId: e, nombre: 'Banco de la Nación Argentina', codigoBcra: '011' } });
    const cb = await tx.cuentaBancaria.create({
      data: { empresaId: e, bancoId: banco.id, numero: '1234567/8', cbu: '0110599500000001234565', alias: 'DEMO.SA.NACION', monedaCodigo: 'ARS', cuentaContableId: await cuenta('1.1.01.002') },
    });
    await tx.chequera.create({ data: { empresaId: e, cuentaBancariaId: cb.id, tipo: 'ECHEQ' } });
    // Tarjetas de la demo (acreditan en la cuenta del Nación)
    for (const [nombre, tipo] of [['Visa crédito', 'CREDITO'], ['Mastercard crédito', 'CREDITO'], ['Mercado Pago', 'QR']] as const)
      await tx.tarjeta.create({ data: { empresaId: e, nombre, tipo, cuentaBancariaId: cb.id, cuentaContableId: await cuenta('1.1.02.003') } });
    const { nombre: _modelo, ...nacion } = MODELOS_FORMATO.NACION;
    await tx.formatoExtracto.create({ data: { ...nacion, empresaId: e, cuentaBancariaId: cb.id } });
    await tx.caja.create({ data: { empresaId: e, sucursalId: central.id, nombre: 'Caja principal', monedaCodigo: 'ARS', cuentaContableId: await cuenta('1.1.01.001') } });
    await tx.caja.create({ data: { empresaId: e, sucursalId: rosario.id, nombre: 'Caja Rosario', monedaCodigo: 'ARS', cuentaContableId: await cuenta('1.1.01.001') } });

    await tx.centroCosto.createMany({ data: [{ empresaId: e, codigo: 'ADM', nombre: 'Administración' }, { empresaId: e, codigo: 'COM', nombre: 'Comercial' }] });
    const deposito = await tx.deposito.create({ data: { empresaId: e, codigo: 'CEN', nombre: 'Depósito central', direccion: 'Av. Corrientes 1234, CABA' } });
    await tx.puntoVenta.updateMany({ where: { empresaId: e }, data: { depositoId: deposito.id } });
  }, { timeout: 30000 });
  return 'creada';
}
