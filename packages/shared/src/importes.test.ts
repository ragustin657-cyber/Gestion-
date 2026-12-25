import { describe, expect, it } from 'vitest';
import { centavos } from './importes';

describe('centavos (E138: un solo redondeo para la API y la web)', () => {
  it('medio centavo se aleja del cero, sin -0, null es 0, NaN sigue NaN', () => {
    expect([centavos(1.005), centavos(2.675), centavos(-1.235), centavos('-0.004'), centavos(null), centavos(undefined)]).toEqual([1.01, 2.68, -1.24, 0, 0, 0]);
    expect(Object.is(centavos(-0.001), 0)).toBe(true);
    expect(centavos('abc')).toBeNaN();
  });
});
