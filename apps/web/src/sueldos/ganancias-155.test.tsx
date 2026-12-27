import { act, renderHook } from '@testing-library/react';
import { useVerGanancias } from './LiquidacionPage';

/** Entrega 155: el cálculo de Ganancias abierto se cierra al pasar a otra liquidación, aunque el empleado sea el mismo. */
describe('cálculo de Ganancias abierto (E155)', () => {
  it('se cierra al cambiar de liquidación con el mismo empleado y al cambiar de empleado', () => {
    const { result, rerender } = renderHook(({ id, e }: { id: string; e: string | null }) => useVerGanancias(id, e), { initialProps: { id: 'l1', e: 'emp1' } });
    expect(result.current[0]).toBe(false);
    act(() => result.current[1](true));
    expect(result.current[0]).toBe(true);
    rerender({ id: 'l2', e: 'emp1' });
    expect(result.current[0]).toBe(false);
    act(() => result.current[1](true));
    rerender({ id: 'l2', e: 'emp2' });
    expect(result.current[0]).toBe(false);
  });
});
