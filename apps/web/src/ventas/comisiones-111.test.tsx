import { mensajeConfirmacion } from './ComisionesPages';

describe('asiento de comisiones (E111)', () => {
  it('el mensaje de confirmación incluye los avisos', () => {
    expect(mensajeConfirmacion({ numero: 3, avisos: [] })).toBe('Liquidación de comisiones N° 3 confirmada');
    expect(mensajeConfirmacion({ numero: 3, avisos: ['Sin asiento contable: configure las cuentas'] })).toBe('Liquidación de comisiones N° 3 confirmada. Sin asiento contable: configure las cuentas');
  });
});
