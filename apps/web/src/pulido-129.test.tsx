import { conVersion } from './pagos/OrdenPagoPage';

describe('pulido (129)', () => {
  it('la edición de una orden de pago manda la versión leída; el alta no', () => {
    expect(conVersion({ terceroId: 't' }, { version: 3 })).toEqual({ terceroId: 't', version: 3 });
    expect(conVersion({ terceroId: 't' }, null)).toEqual({ terceroId: 't' });
  });
});
