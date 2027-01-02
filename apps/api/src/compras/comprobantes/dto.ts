import { z } from 'zod';
import { esquemaBienRenglon } from '../../bienes-uso/dto';
import { a4, zFecha, zMotivo, zRenglonBase } from '../comun';
import { zSeries } from '../../stock/documentos/dto';
import { zMonedaCodigo } from '../../monedas/habilitadas';

const zImporte = z.number().min(0, 'No puede ser negativo').default(0);

export const esquemaComprobante = z
  .object({
    terceroId: z.string().uuid(),
    tipo: z.enum(['FACTURA', 'NOTA_DEBITO', 'NOTA_CREDITO', 'TICKET']),
    letra: z.enum(['A', 'B', 'C', 'M']).nullish(),
    // E50: factura de crédito electrónica MiPyME (solo factura, nota de débito o de crédito A, B o C)
    fce: z.boolean().optional(),
    puntoVenta: z.number().int().min(1).max(99999),
    numero: z.number().int().min(1).max(99999999),
    fechaEmision: zFecha,
    fechaContable: zFecha,
    fechaVencimiento: zFecha.nullish(),
    monedaCodigo: zMonedaCodigo,
    cotizacion: z.number().positive().nullish(),
    totalDeclarado: z.number({ required_error: 'Ingrese el total del comprobante' }).min(0),
    comprobanteAsociadoId: z.string().uuid().nullish(),
    depositoId: z.string().uuid('Valor inválido').nullish(),
    percepcionIva: zImporte,
    // Destino del crédito de IVA (E40)
    destinoCreditoIva: z.enum(['GRAVADO', 'EXENTO', 'COMUN']).optional(),
    impuestosInternos: zImporte,
    noGravado: zImporte,
    exento: zImporte,
    percepcionesIibb: z.array(z.object({ jurisdiccion: z.string().regex(/^9\d\d$/, 'Jurisdicción inválida'), importe: z.number().gt(0) })).default([]),
    aceptoDiferencias: z.boolean().default(false),
    // E60: la nota de crédito saca del depósito la mercadería devuelta
    devuelveMercaderia: z.boolean().optional(),
    // E69: código de autorización del comprobante (CAE por defecto)
    codigoAutorizacion: z.string().trim().regex(/^\d{14}$/, 'El código de autorización tiene 14 dígitos').nullish(),
    modoAutorizacion: z.enum(['CAE', 'CAEA', 'CAI']).nullish(),
    renglones: z
      .array(
        zRenglonBase.extend({
          origen: z.enum(['RECEPCION', 'ORDEN_COMPRA', 'DIRECTO', 'DEVOLUCION']),
          informeRecepcionRenglonId: z.string().uuid().nullish(),
          // E60: renglón de la devolución al proveedor que acredita
          remitoRenglonId: z.string().uuid().nullish(),
          ordenCompraRenglonId: z.string().uuid().nullish(),
          cuentaContableId: z.string().uuid().nullish(),
          bien: esquemaBienRenglon.nullish(),
          // E61: lotes o números de serie de la compra directa
          // E61b: en la NC con la casilla, lotes existentes por id (salida)
          lotes: z.array(z.object({ codigo: z.string().trim().min(1, 'Indique el lote').max(60).nullish(), loteId: z.string().uuid('Valor inválido').nullish(), vencimiento: zFecha.nullish(), cantidad: z.number().finite('Número inválido').transform(a4).pipe(z.number().positive('La cantidad debe ser mayor que cero')) })).nullish(), // E174: 4 decimales, como el renglón
          series: zSeries,
        }),
      )
      .min(1, 'El comprobante debe tener al menos un renglón'),
  })
  .superRefine((c, ctx) => {
    if (c.tipo !== 'TICKET' && !c.letra) ctx.addIssue({ code: 'custom', path: ['letra'], message: 'Indique la letra del comprobante' });
    if (c.tipo === 'TICKET' && c.codigoAutorizacion) ctx.addIssue({ code: 'custom', path: ['codigoAutorizacion'], message: 'El ticket no lleva código de autorización' });
    c.renglones.forEach((r, i) => {
      if (r.origen === 'RECEPCION' && !r.informeRecepcionRenglonId)
        ctx.addIssue({ code: 'custom', path: ['renglones', i, 'informeRecepcionRenglonId'], message: 'Falta el renglón de recepción' });
      if (r.origen === 'ORDEN_COMPRA' && !r.ordenCompraRenglonId)
        ctx.addIssue({ code: 'custom', path: ['renglones', i, 'ordenCompraRenglonId'], message: 'Falta el renglón de la orden de compra' });
      if (r.origen === 'DEVOLUCION' && !r.remitoRenglonId)
        ctx.addIssue({ code: 'custom', path: ['renglones', i, 'remitoRenglonId'], message: 'Falta el renglón de la devolución' });
    });
  });
export type DatosComprobante = z.infer<typeof esquemaComprobante>;
/** E69: corrección del código de autorización. */
export const esquemaAutorizacion = z.object({
  codigoAutorizacion: z.string().trim().regex(/^\d{14}$/, 'El código de autorización tiene 14 dígitos'),
  modoAutorizacion: z.enum(['CAE', 'CAEA', 'CAI']).default('CAE'),
});
export type DatosAutorizacion = z.infer<typeof esquemaAutorizacion>;
export const esquemaAnular = z.object({ motivo: zMotivo });

/** Despacho de importación (E41): en pesos, sin letra ni número de comprobante. */
export const esquemaDespacho = z.object({
  numeroDespacho: z.string().trim().toUpperCase().regex(/^\d{5}[A-Z]{2}\d{2}\d{6}[A-Z]$/, 'El número de despacho tiene 16 caracteres (por ejemplo 26001IC04012345K)'),
  fechaEmision: zFecha, fechaContable: zFecha.nullish(), fechaVencimiento: zFecha.nullish(),
  renglones: z.array(z.object({ base: z.number().gt(0, 'La base imponible debe ser mayor que cero'), alicuotaIva: z.number().refine((a) => a === 21 || a === 10.5, 'El despacho admite alícuotas de 21 % y 10,5 %') })).min(1, 'Cargue al menos una base imponible'),
  percepcionIva: z.number().min(0).default(0), percepcionGanancias: z.number().min(0).default(0),
  percepcionesIibb: z.array(z.object({ jurisdiccion: z.string().regex(/^9\d\d$/, 'Jurisdicción inválida'), importe: z.number().gt(0) })).default([]),
  derechosImportacion: z.number().min(0).default(0), tasaEstadistica: z.number().min(0).default(0),
  totalDeclarado: z.number({ required_error: 'Ingrese el total liquidado del despacho' }).min(0),
  destinoCreditoIva: z.enum(['GRAVADO', 'EXENTO', 'COMUN']).optional(),
  // No lleva letra ni número de comprobante: si vienen, se rechaza
  letra: z.unknown().optional(), puntoVenta: z.unknown().optional(), numero: z.unknown().optional(),
});
export type DatosDespacho = z.infer<typeof esquemaDespacho>;
