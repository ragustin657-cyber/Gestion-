import { conVersion } from './pagos/OrdenPagoPage';

describe('pulido (129)', () => {
  it('la edición de una orden de pago manda la versión leída; el alta no', () => {
    expect(conVersion({ terceroId: 't' }, { version: 3 })).toEqual({ terceroId: 't', version: 3 });
    expect(conVersion({ terceroId: 't' }, null)).toEqual({ terceroId: 't' });
  });
});

describe('pulido (129): confirmar con el guardado aplicado', () => {
  it('si la confirmación falla, la orden queda con la versión del guardado (el próximo guardado no da 409)', async () => {
    const { guardarYConfirmar } = await import('./pagos/OrdenPagoPage');
    const aplicadas: number[] = [];
    const guardado = { id: 'op', version: 4 };
    await expect(guardarYConfirmar(async () => guardado, async () => { throw new Error('Falla al confirmar'); }, (o) => aplicadas.push(o.version))).rejects.toThrow('Falla al confirmar');
    expect(aplicadas).toEqual([4]);
    await guardarYConfirmar(async () => guardado, async (b) => ({ ...b, version: b.version + 1 }), (o) => aplicadas.push(o.version));
    expect(aplicadas).toEqual([4, 4, 5]);
  });
});
