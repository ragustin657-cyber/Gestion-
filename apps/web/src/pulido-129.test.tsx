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

describe('pulido (132)', () => {
  it('tras «solo borrador» la orden se recarga (deja de ser editable); otros errores no', async () => {
    const { recargarTrasError } = await import('./pagos/OrdenPagoPage');
    const { ErrorApi } = await import('./api/cliente');
    expect(recargarTrasError(new ErrorApi(400, 'Solo se pueden modificar órdenes en borrador'))).toBe(true);
    expect(recargarTrasError(new ErrorApi(400, 'La orden está en el lote de pago 1'))).toBe(true);
    expect(recargarTrasError(new ErrorApi(400, 'Supera el saldo disponible'))).toBe(false);
    // Revisión E132: también al eliminar o confirmar; un 409 no recarga
    expect(recargarTrasError(new ErrorApi(400, 'Solo se pueden eliminar órdenes en borrador'))).toBe(true);
    expect(recargarTrasError(new ErrorApi(400, 'Solo se pueden confirmar órdenes en borrador'))).toBe(true);
    expect(recargarTrasError(new ErrorApi(409, 'El comprobante fue modificado por otro usuario'))).toBe(false);
  });
});
