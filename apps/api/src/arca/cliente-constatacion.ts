/** E69: constatación de comprobantes de ARCA (WSCDC): verifica que un comprobante recibido exista con ese código de autorización. */
export interface DatosConstatacion {
  modo: 'CAE' | 'CAEA' | 'CAI';
  cuitEmisor: string;
  ptoVta: number;
  cbteTipo: number;
  numero: number;
  /** YYYYMMDD */
  fecha: string;
  /** Total en la moneda del comprobante, con dos decimales. */
  impTotal: string;
  codigo: string;
  docTipoReceptor: number;
  docNroReceptor: string;
}

/**
 * `A` aprobado, `R` rechazado, `O` observado. `null`: ARCA no dio un resultado (error de pedido o de acceso, o ambiente simulado);
 * los mensajes tienen la forma "(código) mensaje".
 */
export type ResultadoConstatacion = { resultado: 'A' | 'R' | 'O' | null; mensajes: string[] };

export interface ClienteConstatacion {
  constatar(d: DatosConstatacion): Promise<ResultadoConstatacion>;
  probar(): Promise<{ ok: boolean; detalle: string }>;
}

export const soloDigitos = (s: string) => s.replace(/\D/g, '');
