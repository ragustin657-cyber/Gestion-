import { readFileSync } from 'node:fs';
import { ArcaRealCdc, Token } from './arca-real';
import { certificadoDePrueba } from './certificado-prueba';
import { join } from 'node:path';
import { ArcaSimuladoCdc } from './arca-simulado-cdc';
import { ErrorConexionArca } from './cliente-arca';
import { DatosConstatacion } from './cliente-constatacion';
import { leerConstatar, leerDummyCdc, xmlConstatar } from './wscdc';

const fx = (n: string) => readFileSync(join(__dirname, 'fixtures', n), 'utf8');
const auth = { token: 'T', sign: 'S', cuit: '30712345671' };
const datos: DatosConstatacion = {
  modo: 'CAE', cuitEmisor: '30-71234567-8', ptoVta: 1, cbteTipo: 1, numero: 5001, fecha: '20261107', impTotal: '4840.00',
  codigo: '74123456789012', docTipoReceptor: 80, docNroReceptor: '30712345671',
};

describe('WSCDC (E69)', () => {
  it('E69: arma ComprobanteConstatar con Auth y CmpReq (CUIT del emisor solo dígitos, fecha YYYYMMDD)', () => {
    const xml = xmlConstatar(auth, datos);
    expect(xml).toContain('<ar:ComprobanteConstatar>');
    expect(xml).toContain('<ar:Token>T</ar:Token>');
    expect(xml).toContain('<ar:CbteModo>CAE</ar:CbteModo>');
    expect(xml).toContain('<ar:CuitEmisor>30712345678</ar:CuitEmisor>');
    expect(xml).toContain('<ar:CbteFch>20261107</ar:CbteFch>');
    expect(xml).toContain('<ar:ImpTotal>4840.00</ar:ImpTotal>');
    expect(xml).toContain('<ar:CodAutorizacion>74123456789012</ar:CodAutorizacion>');
    expect(xml).toContain('<ar:DocTipoReceptor>80</ar:DocTipoReceptor>');
    expect(xml).toContain('<ar:DocNroReceptor>30712345671</ar:DocNroReceptor>');
  });

  it('E69: lee Resultado A', () => {
    expect(leerConstatar(fx('cdc-aprobado.xml'))).toEqual({ resultado: 'A', mensajes: [] });
  });

  it('E69: lee Resultado R con observaciones "(código) mensaje"', () => {
    expect(leerConstatar(fx('cdc-rechazado.xml'))).toEqual({
      resultado: 'R', mensajes: ['(102) El CAE informado no corresponde al comprobante', '(103) El importe total no coincide'],
    });
  });

  it('E69: respuesta sin Resultado → resultado null con los errores', () => {
    expect(leerConstatar(fx('cdc-errores.xml'))).toEqual({ resultado: null, mensajes: ['(502) CUIT no autorizada a utilizar el servicio'] });
  });

  it('E69: error de token → ErrorConexionArca con tokenInvalido (para renovar el ticket)', () => {
    let e: unknown;
    try { leerConstatar(fx('cdc-token.xml')); } catch (x) { e = x; }
    expect(e).toBeInstanceOf(ErrorConexionArca);
    expect((e as ErrorConexionArca).tokenInvalido).toBe(true);
  });

  it('E69: lee el dummy', () => {
    expect(leerDummyCdc(fx('cdc-dummy.xml')).ok).toBe(true);
  });
});

describe('ArcaSimuladoCdc (E69)', () => {
  const E = 'empresa-1';
  beforeEach(() => ArcaSimuladoCdc.limpiar());

  it('E69: simulado sin respuesta cargada → resultado null "Ambiente simulado: no se consultó a ARCA"', async () => {
    expect(await new ArcaSimuladoCdc(E).constatar(datos)).toEqual({ resultado: null, mensajes: ['Ambiente simulado: no se consultó a ARCA'] });
  });

  it('E69: con respuesta cargada la devuelve y registra la consulta', async () => {
    ArcaSimuladoCdc.responder(E, '30712345678-1-1-5001', { resultado: 'R', mensajes: ['(102) No corresponde'] });
    expect(await new ArcaSimuladoCdc(E).constatar(datos)).toEqual({ resultado: 'R', mensajes: ['(102) No corresponde'] });
    expect(ArcaSimuladoCdc.consultas(E)).toEqual([{ ...datos, cuitEmisor: '30712345678' }]);
  });

  it('E69 fix: fuera de pruebas no guarda las consultas (sin crecer en memoria)', async () => {
    const antes = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      await new ArcaSimuladoCdc(E).constatar(datos);
    } finally {
      process.env.NODE_ENV = antes;
    }
    expect(ArcaSimuladoCdc.consultas(E)).toEqual([]);
  });

  it('E69: sin conexión → ErrorConexionArca', async () => {
    ArcaSimuladoCdc.forzarSinConexion(E, true);
    await expect(new ArcaSimuladoCdc(E).constatar(datos)).rejects.toBeInstanceOf(ErrorConexionArca);
  });
});

describe('ArcaRealCdc (E69)', () => {
  it('E69: consulta WSCDC en homologación y ante el error 600 renueva el ticket y reintenta', async () => {
    const llamadas: { url: string; accion: string }[] = [];
    const respuestas = [fx('cdc-token.xml'), fx('login-cms.xml'), fx('cdc-aprobado.xml')];
    let guardado: Token | null = { token: 'T', sign: 'S', vence: new Date(Date.now() + 3600000) };
    const fetchFalso = (async (url: string, init: { headers: Record<string, string> }) => {
      llamadas.push({ url, accion: init.headers.SOAPAction });
      return { text: async () => respuestas.shift()! } as Response;
    }) as unknown as typeof fetch;
    const { crt, key } = certificadoDePrueba('30712345671');
    const cdc = new ArcaRealCdc({
      ambiente: 'HOMOLOGACION', cuit: '30712345671', crt, key, fetch: fetchFalso,
      tokens: { leer: async () => guardado, guardar: async (t) => { guardado = t; }, borrar: async () => { guardado = null; } },
    });
    expect(await cdc.constatar(datos)).toEqual({ resultado: 'A', mensajes: [] });
    expect(llamadas.map((l) => l.url)).toEqual([
      'https://wswhomo.afip.gov.ar/WSCDC/service.asmx', expect.stringContaining('wsaahomo'), 'https://wswhomo.afip.gov.ar/WSCDC/service.asmx',
    ]);
    expect(llamadas[0].accion).toBe('http://servicios1.afip.gob.ar/wscdc/ComprobanteConstatar');
  });
});
