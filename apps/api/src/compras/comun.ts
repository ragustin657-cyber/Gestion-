import { Prisma } from '@prisma/client';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { z } from 'zod';
import { esAlicuotaIva } from '@gestion/shared';

export { zFecha } from '../comun/esquemas';

/** Redondeo HALF_UP a 4 decimales en decimal exacto (no en coma flotante). */
export const a4 = (n: number) => new Prisma.Decimal(n).toDecimalPlaces(4, Prisma.Decimal.ROUND_HALF_UP).toNumber();

export const zRenglonBase = z.object({
  articuloId: z.string().uuid().nullish(),
  descripcion: z.string().trim().min(1),
  // E174: cantidad y precio se redondean a la escala de la columna (4 decimales) antes de calcular el importe y el control de 3 vías
  cantidad: z.number().finite('Número inválido').transform(a4).pipe(z.number().gt(0, 'Debe ser mayor a cero')),
  precioUnitario: z.number().finite('Número inválido').min(0, 'No puede ser negativo').transform(a4),
  bonificacionPct: z.number().min(0).max(100).default(0),
  alicuotaIva: z.number().refine(esAlicuotaIva, 'Alícuota de IVA inválida'),
  centroCostoId: z.string().uuid().nullish(),
});

export const zVersion = z.object({ version: z.number().int().min(0) });
export const zMotivo = z.string().trim().min(1, 'Debe indicar el motivo');

export const MODIFICADO = 'El comprobante fue modificado por otro usuario';

/** Interpreta un updateMany con bloqueo optimista que no afectó filas. */
export function errorTransicion(actual: { version: number } | null, version: number, mensajeEstado: string): never {
  if (!actual) throw new NotFoundException('Registro no encontrado');
  if (actual.version !== version) throw new ConflictException(MODIFICADO);
  throw new BadRequestException(mensajeEstado);
}

const fechaAR = (d: Date) =>
  `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${d.getUTCFullYear()}`;
export { fechaAR };

import type { TxEmpresa } from '../prisma/tenant-prisma.service';

/** Bloquea filas (SELECT … FOR UPDATE) de la empresa hasta el fin de la transacción. */
export async function bloquear(
  tx: TxEmpresa, tabla: 'OrdenCompraRenglon' | 'InformeRecepcionRenglon' | 'OrdenPago' | 'Tercero' | 'MovimientoCuentaCorriente' | 'Chequera' | 'Caja' | 'ChequeTercero' | 'TransferenciaRecibida' | 'ChequePropio' | 'Conciliacion' | 'MovimientoTesoreria' | 'LineaExtracto' | 'PeriodoContable' | 'Ejercicio' | 'Asiento' | 'ComprobanteVenta' | 'Talonario' | 'Recibo' | 'ConfigAjusteInflacion' | 'Articulo' | 'SaldoStock' | 'DocumentoStock' | 'PedidoVenta' | 'PedidoVentaRenglon' | 'Remito' | 'RemitoRenglon' | 'ListaPrecios' | 'CuponTarjeta' | 'SaldoLote' | 'OrdenProduccion' | 'LotePago' | 'RendicionFondo' | 'TarjetaCorporativa' | 'ConsumoTarjetaCorporativa' | 'ResumenTarjetaCorporativa' | 'CuentaBancaria' | 'RubroArticulo', empresaId: string, ids: string[],
): Promise<void> {
  if (!ids.length) return;
  await tx.$queryRawUnsafe(
    `SELECT id FROM "${tabla}" WHERE id = ANY($1::uuid[]) AND "empresaId" = $2::uuid ORDER BY id FOR UPDATE`,
    ids, empresaId,
  );
}

/** Orígenes de movimientos de cuenta corriente del lado cliente (Ventas y cobros de Tesorería); el resto es del lado proveedor. */
export const ORIGENES_CLIENTE = ['VENTA', 'RECIBO', 'COBRO', 'CHEQUE_RECHAZADO_CLIENTE', 'CONTRACARGO_TARJETA_CLIENTE'];
