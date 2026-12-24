import { controlarPausa, ESPERA_MAXIMA_SEG } from './config-correo.service';

describe('pausa entre mails masivos (E138)', () => {
  it('sin pausa no hay límite; con pausa el total de espera no supera el máximo', () => {
    expect(ESPERA_MAXIMA_SEG).toBe(120);
    expect(() => controlarPausa(0, 5000)).not.toThrow();
    expect(() => controlarPausa(10, 13)).not.toThrow(); // 12 pausas × 10 s = 120 s
    expect(() => controlarPausa(10, 14)).toThrow('Con una pausa de 10 segundos se envían hasta 13 por vez');
    expect(() => controlarPausa(7, 18)).not.toThrow(); // 17 × 7 = 119 s
    expect(() => controlarPausa(7, 19)).toThrow('Con una pausa de 7 segundos se envían hasta 18 por vez');
  });
});
