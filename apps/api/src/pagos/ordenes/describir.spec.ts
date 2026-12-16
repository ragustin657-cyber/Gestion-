import { descripcionMedio } from './describir';

describe('descripcionMedio (PDF de la OP)', () => {
  it('nombra cada medio de pago', () => {
    const m = (tipo: string, extra: object = {}) => descripcionMedio({ tipo, monedaCodigo: 'ARS', importe: '100', chequeNumero: null, ...extra });
    expect(m('TRANSFERENCIA')).toBe('Transferencia ARS');
    expect(m('CHEQUE', { chequeNumero: '12' })).toBe('Cheque 12 ARS');
    expect(m('EFECTIVO', { monedaCodigo: 'USD', importe: '50' })).toBe('Efectivo USD 50');
    expect(m('CHEQUE_TERCERO')).toBe('Cheque de terceros ARS');
    expect(m('TARJETA_CORPORATIVA')).toBe('Tarjeta corporativa ARS');
  });
});
