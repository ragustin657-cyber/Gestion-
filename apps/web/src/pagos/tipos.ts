import { JURISDICCIONES_CM } from '@gestion/shared';
import { NivelFirma } from '../aprobaciones/Firmas';
export interface RetencionOP {
  id: string; impuesto: 'GANANCIAS' | 'IIBB' | 'IVA' | 'SUSS' | 'GANANCIAS_EXTERIOR'; jurisdiccion: string | null; regimen: string | null; base: string; alicuota: string;
  importe: string; detalle: Record<string, string>; certificadoNumero: number | null; anulada: boolean;
}
export interface OrdenPago {
  id: string; numero: number | null; estado: string; version: number; terceroId: string; fecha: string; cotizacion: string; monedaCotizacion?: string | null; observaciones: string | null;
  totalCancelarPesos: string; totalRetenciones: string; netoPagar: string; fechaPago: string | null; creadoPor: string; aprobadoPor: string | null;
  motivoRechazo: string | null; motivoAnulacion: string | null; asientoId: string | null;
  tercero: { id: string; razonSocial: string; cuit: string };
  imputaciones: { id: string; movimientoId: string; importe: string; importePesos: string; comprobante: string; monedaCodigo: string; fechaVencimiento: string }[];
  anticipo: { monedaCodigo: string; importe: string } | null;
  retenciones: RetencionOP[];
  /** E65: lote de pago que la incluye (pendiente o confirmado). */
  lote?: { id: string; numero: number; estado: string } | null;
  /** E68: circuito de firmas y si el usuario puede firmar el nivel actual. */
  circuito?: NivelFirma[] | null; nivelActual?: number; puedoFirmar?: boolean;
  medios: { id: string; tipo: string; monedaCodigo: string; importe: string; importePesos: string; chequeNumero: string | null; chequeFechaPago: string | null; referencia: string | null }[];
}

export const ESTADOS_OP: Record<string, { etiqueta: string; color: string }> = {
  BORRADOR: { etiqueta: 'Borrador', color: 'gray' },
  PENDIENTE_APROBACION: { etiqueta: 'Pendiente de aprobación', color: 'yellow' },
  APROBADA: { etiqueta: 'Aprobada', color: 'blue' },
  ENVIADA_BANCO: { etiqueta: 'Enviada al banco', color: 'grape' },
  PAGADA: { etiqueta: 'Pagada', color: 'green' },
  ANULADA: { etiqueta: 'Anulada', color: 'red' },
};

export const numeroOP = (n: number | null) => (n ? `0001-${String(n).padStart(8, '0')}` : '—');
/** E48: todas las jurisdicciones del Convenio (CABA abreviada). */
const JUR: Record<string, string> = { ...JURISDICCIONES_CM, '901': 'CABA' };
/** IVA y SUSS se retienen por factura (E35): la descripción lleva la factura retenida. */
export const descripcionRetencion = (r: Pick<RetencionOP, 'impuesto' | 'jurisdiccion' | 'regimen'> & { detalle?: Record<string, string> }) =>
  r.impuesto === 'GANANCIAS' ? `Ganancias (régimen ${r.regimen})`
    : r.impuesto === 'GANANCIAS_EXTERIOR' ? `Ganancias exterior (régimen ${r.detalle?.codigoSire ?? ''})`
    : r.impuesto === 'IVA' || r.impuesto === 'SUSS' ? `${r.impuesto} factura ${r.detalle?.letra ?? ''} ${String(r.detalle?.puntoVenta ?? '').padStart(5, '0')}-${String(r.detalle?.numero ?? '').padStart(8, '0')}`.replace(/\s+/g, ' ')
      : `IIBB ${JUR[r.jurisdiccion ?? ''] ?? r.jurisdiccion}`;
const PREFIJO: Record<string, string> = { GANANCIAS: 'RET-GAN', IVA: 'RET-IVA', SUSS: 'RET-SUSS', GANANCIAS_EXTERIOR: 'RET-GAN-EXT' };
export const numeroCertificado = (r: Pick<RetencionOP, 'impuesto' | 'jurisdiccion' | 'certificadoNumero'>) =>
  r.certificadoNumero ? `${PREFIJO[r.impuesto] ?? `RET-IIBB-${r.jurisdiccion}`} ${String(r.certificadoNumero).padStart(8, '0')}` : '';
