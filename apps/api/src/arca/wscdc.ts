import { ErrorConexionArca } from './cliente-arca';
import { DatosConstatacion, ResultadoConstatacion, soloDigitos } from './cliente-constatacion';
import type { AuthWsfe } from './wsfe';
import { escaparXml, leerXml, lista } from './xml';

/** E69: web service de constatación de comprobantes de ARCA (WSCDC). Estructura según el manual de WSCDC (a verificar). */
export const NS_CDC = 'http://servicios1.afip.gob.ar/wscdc/';

const sobre = (op: string, cuerpo: string) =>
  `<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:ar="${NS_CDC}"><soapenv:Header/><soapenv:Body><ar:${op}>${cuerpo}</ar:${op}></soapenv:Body></soapenv:Envelope>`;
const t = (tag: string, v: string | number) => `<ar:${tag}>${typeof v === 'string' ? escaparXml(v) : v}</ar:${tag}>`;

export const xmlDummyCdc = () => sobre('ComprobanteDummy', '');

export function xmlConstatar(a: AuthWsfe, d: DatosConstatacion): string {
  const auth = `<ar:Auth>${t('Token', a.token)}${t('Sign', a.sign)}${t('Cuit', a.cuit)}</ar:Auth>`;
  const cmp = t('CbteModo', d.modo) + t('CuitEmisor', soloDigitos(d.cuitEmisor)) + t('PtoVta', d.ptoVta) + t('CbteTipo', d.cbteTipo)
    + t('CbteNro', d.numero) + t('CbteFch', d.fecha) + t('ImpTotal', d.impTotal) + t('CodAutorizacion', d.codigo)
    + t('DocTipoReceptor', d.docTipoReceptor) + t('DocNroReceptor', soloDigitos(d.docNroReceptor));
  return sobre('ComprobanteConstatar', `${auth}<ar:CmpReq>${cmp}</ar:CmpReq>`);
}

/** Errores de autenticación (como en WSFE, a verificar): el token se descarta y se reintenta el login. */
const ERRORES_TOKEN = new Set(['600', '601']);

function resultado(xml: string, op: string): Record<string, any> {
  let doc: Record<string, any>;
  try {
    doc = leerXml(xml);
  } catch {
    throw new ErrorConexionArca('No se pudo conectar con ARCA: respuesta ilegible');
  }
  const body = doc?.Envelope?.Body;
  if (body?.Fault) throw new ErrorConexionArca(`No se pudo conectar con ARCA: ${body.Fault.faultstring ?? 'error del servicio'}`);
  const r = body?.[`${op}Response`]?.[`${op}Result`];
  if (r === undefined) throw new ErrorConexionArca('No se pudo conectar con ARCA: respuesta ilegible');
  return r ?? {};
}

const textos = (xs: Record<string, unknown>[]) => xs.map((x) => `(${x.Code}) ${x.Msg}`);

/** Con `Resultado` es la respuesta de ARCA sobre el comprobante; sin él, un error de pedido o de acceso (resultado null). */
export function leerConstatar(xml: string): ResultadoConstatacion {
  const r = resultado(xml, 'ComprobanteConstatar');
  const errores = lista(r.Errors?.Err as Record<string, unknown>[]);
  const obs = lista(r.Observaciones?.Obs as Record<string, unknown>[]);
  const mensajes = [...textos(obs), ...textos(errores)];
  const res = r.Resultado ? String(r.Resultado) : '';
  if (res === 'A' || res === 'R' || res === 'O') return { resultado: res, mensajes };
  if (errores.some((e) => ERRORES_TOKEN.has(String(e.Code)))) throw new ErrorConexionArca(`ARCA respondió con error: ${mensajes.join('; ')}`, { tokenInvalido: true });
  return { resultado: null, mensajes: mensajes.length ? mensajes : ['Respuesta sin resultado'] };
}

export function leerDummyCdc(xml: string): { ok: boolean; detalle: string } {
  const r = resultado(xml, 'ComprobanteDummy');
  return { ok: r.AppServer === 'OK' && r.DbServer === 'OK' && r.AuthServer === 'OK', detalle: `AppServer ${r.AppServer}, DbServer ${r.DbServer}, AuthServer ${r.AuthServer}` };
}
