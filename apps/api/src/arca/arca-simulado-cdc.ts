import { ErrorConexionArca } from './cliente-arca';
import { ClienteConstatacion, DatosConstatacion, ResultadoConstatacion, soloDigitos } from './cliente-constatacion';

/** Estado simulado por empresa (en memoria; solo las pruebas lo cargan). */
interface Registro { respuestas: Map<string, ResultadoConstatacion>; sinConexion: boolean; consultas: DatosConstatacion[]; antes?: () => Promise<void> }
const registros = new Map<string, Registro>();
const reg = (empresaId: string): Registro => {
  let r = registros.get(empresaId);
  if (!r) registros.set(empresaId, (r = { respuestas: new Map(), sinConexion: false, consultas: [] }));
  return r;
};
const soloPruebas = () => { if (process.env.NODE_ENV !== 'test') throw new Error('Solo disponible en pruebas'); };
/** Clave del comprobante: CUIT del emisor (dígitos), código de comprobante, punto de venta y número. */
export const claveCdc = (d: Pick<DatosConstatacion, 'cuitEmisor' | 'cbteTipo' | 'ptoVta' | 'numero'>) => `${soloDigitos(d.cuitEmisor)}-${d.cbteTipo}-${d.ptoVta}-${d.numero}`;

/**
 * Constatación simulada (E69). Sin una respuesta cargada no afirma nada: el ambiente SIMULADO es el de toda empresa sin certificado,
 * y dar por verificado lo que nunca se consultó iría contra el propósito.
 */
export class ArcaSimuladoCdc implements ClienteConstatacion {
  constructor(private readonly empresaId: string) {}

  static responder(empresaId: string, clave: string, r: ResultadoConstatacion) { soloPruebas(); reg(empresaId).respuestas.set(clave, r); }
  static forzarSinConexion(empresaId: string, si: boolean) { soloPruebas(); reg(empresaId).sinConexion = si; }
  static consultas(empresaId: string) { soloPruebas(); return reg(empresaId).consultas; }
  /** Corre mientras "ARCA" responde (para probar escrituras concurrentes). */
  static antesDeResponder(empresaId: string, fn: () => Promise<void>) { soloPruebas(); reg(empresaId).antes = fn; }
  static limpiar(empresaId?: string) { if (empresaId) registros.delete(empresaId); else registros.clear(); }

  async constatar(d: DatosConstatacion): Promise<ResultadoConstatacion> {
    const sinRespuesta: ResultadoConstatacion = { resultado: null, mensajes: ['Ambiente simulado: no se consultó a ARCA'] };
    // Fuera de pruebas no se carga nada: no se guarda estado (el ambiente simulado es el de toda empresa sin certificado)
    if (process.env.NODE_ENV !== 'test') return sinRespuesta;
    const r = reg(this.empresaId);
    if (r.sinConexion) throw new ErrorConexionArca('No se pudo conectar con ARCA: sin conexión (simulado)');
    r.consultas.push({ ...d, cuitEmisor: soloDigitos(d.cuitEmisor) });
    if (r.antes) { const fn = r.antes; r.antes = undefined; await fn(); }
    return r.respuestas.get(claveCdc(d)) ?? sinRespuesta;
  }

  async probar() {
    return { ok: true, detalle: 'Ambiente simulado' };
  }
}
