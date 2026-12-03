import { ErrorFormato } from '../../impuestos/formato/escritor';
import { armarArchivo, DATOS_EJEMPLO, esquemaFormatoPago, FORMATO_EJEMPLO, FormatoPago } from './formato-pago';

const lineas = (b: Buffer) => b.toString('latin1').split('\r\n');

describe('archivo de pagos (E65)', () => {
  it('el ejemplo genérico arma cabecera, detalle y pie con CRLF', () => {
    const { contenido, advertencias } = armarArchivo(FORMATO_EJEMPLO, DATOS_EJEMPLO);
    const l = lineas(contenido);
    expect(l).toHaveLength(5); // 4 líneas y el CRLF final
    expect(l[4]).toBe('');
    expect(l[0].startsWith('H')).toBe(true);
    expect(l[0]).toContain(DATOS_EJEMPLO.cuenta.cbu);
    expect(l[1]).toHaveLength(98);
    expect(l[2]).toHaveLength(98);
    expect(l[1]).toContain(DATOS_EJEMPLO.renglones[0].cbu);
    expect(l[1]).toContain('0001-00000120');
    const total = DATOS_EJEMPLO.renglones.reduce((s, r) => s + Number(r.importe), 0);
    expect(l[3]).toBe(`T000002${String(Math.round(total * 100)).padStart(17, '0')}`);
    expect(advertencias).toEqual([]);
  });

  it('un importe que no entra lanza ErrorFormato con el registro', () => {
    const datos = { ...DATOS_EJEMPLO, renglones: [{ ...DATOS_EJEMPLO.renglones[0], importe: '99999999999999.99' }] };
    expect(() => armarArchivo(FORMATO_EJEMPLO, datos)).toThrow(ErrorFormato);
    expect(() => armarArchivo(FORMATO_EJEMPLO, datos)).toThrow(/del registro 1/);
  });

  it('formato separado sin cabecera ni pie', () => {
    const f: FormatoPago = {
      tipo: 'SEPARADO', separador: ';', extension: 'csv', cabecera: [], pie: [],
      detalle: [{ dato: 'CBU_PROVEEDOR', tipo: 'NUM' }, { dato: 'IMPORTE', tipo: 'IMPORTE', decimales: 2, separadorDecimal: '.' }, { dato: 'REFERENCIA', tipo: 'TXT' }],
    };
    const l = lineas(armarArchivo(f, DATOS_EJEMPLO).contenido);
    expect(l[0]).toBe(`${DATOS_EJEMPLO.renglones[0].cbu};${Number(DATOS_EJEMPLO.renglones[0].importe).toFixed(2)};0001-00000120`);
    expect(l).toHaveLength(3);
  });

  it('el esquema valida datos por sección, largos y separadores', () => {
    expect(esquemaFormatoPago.safeParse(FORMATO_EJEMPLO).success).toBe(true);
    const enCabecera = esquemaFormatoPago.safeParse({ ...FORMATO_EJEMPLO, cabecera: [{ dato: 'CBU_PROVEEDOR', tipo: 'NUM', largo: 22 }] });
    expect(enCabecera.success).toBe(false);
    const sinLargo = esquemaFormatoPago.safeParse({ ...FORMATO_EJEMPLO, detalle: [{ dato: 'CBU_PROVEEDOR', tipo: 'NUM' }] });
    expect(sinLargo.success).toBe(false);
    const sinDetalle = esquemaFormatoPago.safeParse({ ...FORMATO_EJEMPLO, detalle: [] });
    expect(sinDetalle.success).toBe(false);
    const sinSeparador = esquemaFormatoPago.safeParse({ tipo: 'SEPARADO', separador: null, extension: 'csv', cabecera: [], pie: [], detalle: [{ dato: 'IMPORTE', tipo: 'IMPORTE' }] });
    expect(sinSeparador.success).toBe(false);
    const choque = esquemaFormatoPago.safeParse({ tipo: 'SEPARADO', separador: ',', extension: 'csv', cabecera: [], pie: [], detalle: [{ dato: 'IMPORTE', tipo: 'IMPORTE', separadorDecimal: ',' }] });
    expect(choque.success).toBe(false);
    expect(JSON.stringify(choque.error?.issues)).toContain('El separador decimal no puede ser el separador del archivo');
    const fijoSinValor = esquemaFormatoPago.safeParse({ ...FORMATO_EJEMPLO, pie: [{ dato: 'FIJO', tipo: 'FIJO', largo: 1 }] });
    expect(fijoSinValor.success).toBe(false);
  });
});
