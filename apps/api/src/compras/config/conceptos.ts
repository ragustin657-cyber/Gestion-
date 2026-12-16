import type { Prisma } from '@prisma/client';

/** Conceptos contables de compras y su cuenta en el plan de cuentas modelo. */
export const CONCEPTOS_CUENTA = {
  PROVEEDORES: '2.1.01.001',
  RESULTADO_VENTA_BIENES_USO: '4.2.05',
  INTERESES_GANADOS: '4.2.02',
  BAJAS_BIENES_USO: '5.2.08',
  IVA_CREDITO_FISCAL: '1.1.03.001',
  PERCEPCION_IVA: '1.1.03.002',
  PERCEPCION_IIBB: '1.1.03.003',
  PERCEPCION_GANANCIAS: '1.1.03.012',
  COSTO_IMPORTACION: '5.1.02',
  IMPUESTOS_INTERNOS: '5.2.01',
  GASTO_POR_DEFECTO: '5.2.01',
  RETENCION_GANANCIAS: '2.1.02.002',
  RETENCION_IIBB: '2.1.02.004',
  RETENCION_IVA: '2.1.02.003',
  RETENCION_SUSS: '2.1.02.005',
  IVA_SALDO_TECNICO: '1.1.03.009',
  IVA_LIBRE_DISPONIBILIDAD: '1.1.03.010',
  IVA_A_PAGAR: '2.1.02.006',
  IVA_NO_COMPUTABLE: '5.2.14',
  IIBB_IMPUESTO: '5.2.13',
  IIBB_SALDO_A_FAVOR: '1.1.03.011',
  IIBB_A_PAGAR: '2.1.02.007',
  GANANCIAS_ASUMIDO: '5.2.15',
  PERCEPCION_IIBB_PRACTICADA: '2.1.02.008',
  PERCEPCION_IVA_PRACTICADA: '2.1.02.009',
  ANTICIPOS_PROVEEDORES: '1.1.04.001',
  CHEQUES_DIFERIDOS: '2.1.01.002',
  DIFERENCIA_CAMBIO_POSITIVA: '4.2.01',
  DIFERENCIA_CAMBIO_NEGATIVA: '5.2.03',
  VALORES_A_DEPOSITAR: '1.1.01.003',
  TRANSFERENCIAS_A_ACREDITAR: '1.1.01.004',
  VALORES_EN_TRANSITO: '1.1.01.005',
  DEUDORES_POR_VENTAS: '1.1.02.001',
  CHEQUES_RECHAZADOS: '1.1.02.002',
  GASTOS_BANCARIOS: '5.2.02',
  DIFERENCIAS_DE_CAJA: '5.2.04',
  RESULTADO_DEL_EJERCICIO: '3.2.02',
  VENTAS: '4.1.01',
  // E58: ventas al exterior (factura E); por defecto la misma cuenta de ventas
  VENTAS_EXPORTACION: '4.1.01',
  IVA_DEBITO_FISCAL: '2.1.02.001',
  RETENCION_SUFRIDA_IVA: '1.1.03.005',
  RETENCION_SUFRIDA_GANANCIAS: '1.1.03.006',
  RETENCION_SUFRIDA_IIBB: '1.1.03.007',
  // E48: recaudaciones bancarias de IIBB (SIRCREB): donde la conciliación lleva los débitos
  RECAUDACION_BANCARIA_IIBB: '1.1.03.003',
  RETENCION_SUFRIDA_SUSS: '1.1.03.008',
  RECPAM: '4.2.03',
  RESULTADOS_NO_ASIGNADOS: '3.2.01',
  MERCADERIAS: '1.1.05.001',
  MERCADERIA_A_FACTURAR: '2.1.01.003',
  // E60: mercadería devuelta al proveedor pendiente de nota de crédito
  MERCADERIA_A_ACREDITAR: '1.1.04.002',
  SOBRANTES_INVENTARIO: '4.2.04',
  FALTANTES_INVENTARIO: '5.2.06',
  COSTO_MERCADERIAS_VENDIDAS: '5.1.01',
  TARJETAS_A_COBRAR: '1.1.02.003',
  COMISIONES_TARJETA: '5.2.12',
  // E76: distribución de resultados
  CAPITAL_SOCIAL: '3.1.01',
  RESERVA_LEGAL: '3.3.01',
  RESERVAS_FACULTATIVAS: '3.3.02',
  DIVIDENDOS_A_PAGAR: '2.1.04.001',
  HONORARIOS_DIRECTORES: '2.1.04.002',
  // E111: devengamiento de las comisiones de vendedores externos
  COMISIONES_VENDEDORES: '5.2.16',
  COMISIONES_A_PAGAR: '2.1.04.003',
  // E116: pasivo de las tarjetas corporativas
  TARJETAS_CORPORATIVAS_A_PAGAR: '2.1.01.004',
} as const;

export type ConceptoCuenta = keyof typeof CONCEPTOS_CUENTA;
export const CONCEPTOS = Object.keys(CONCEPTOS_CUENTA) as ConceptoCuenta[];

/** Precarga las cuentas por concepto de una empresa (omite las que no existan en su plan). */
export async function cargarConfigCuentas(tx: Prisma.TransactionClient, empresaId: string): Promise<void> {
  for (const concepto of CONCEPTOS) {
    const cuenta = await tx.cuentaContable.findFirst({ where: { empresaId, codigo: CONCEPTOS_CUENTA[concepto] } });
    if (cuenta)
      await tx.configCuenta.upsert({
        where: { empresaId_concepto: { empresaId, concepto } },
        create: { empresaId, concepto, cuentaContableId: cuenta.id },
        update: {},
      });
  }
}
