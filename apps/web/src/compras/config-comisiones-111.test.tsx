import { CONCEPTOS } from './ConfigComprasPage';

describe('cuentas de comisiones en la configuración (revisión E111)', () => {
  it('se pueden configurar desde la pantalla', () => {
    expect([CONCEPTOS.COMISIONES_VENDEDORES, CONCEPTOS.COMISIONES_A_PAGAR]).toEqual(['Comisiones de vendedores (gasto)', 'Comisiones a pagar']);
  });
});
