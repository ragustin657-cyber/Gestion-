import { tiposCorreoVisibles } from './correo/CorreosEnviadosPage';

describe('pulido (124)', () => {
  it('el filtro de correos enviados no ofrece Prueba ni Informe a quien no configura el correo', () => {
    expect(tiposCorreoVisibles(false).map((t) => t.value)).toEqual(['COMPROBANTE', 'RECIBO', 'RESUMEN_CUENTA']);
    expect(tiposCorreoVisibles(true).map((t) => t.value)).toContain('PRUEBA');
  });
});
